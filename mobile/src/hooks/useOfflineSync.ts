import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SQLite from 'expo-sqlite';
import { supabase } from '../lib/supabaseClient';

// /Fase4: Persistencia local de SOS; AsyncStorage queda solo para migrar la cola antigua.
const OFFLINE_QUEUE_KEY = '@sos_offline_queue';
const DATABASE_NAME = 'comunidad.db';
const DATABASE_TABLE = 'offline_reports';

export type OfflineReport = Record<string, unknown> & {
  id: string;
  timestamp: number;
};

type QueueListener = (reports: OfflineReport[]) => void;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
const queueListeners = new Set<QueueListener>();

// /Fase4: Migra los reportes previos sin descartarlos al actualizar la app.
const migrateLegacyQueue = async (database: SQLite.SQLiteDatabase) => {
  try {
    const storedQueue = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!storedQueue) return;

    const legacyReports: unknown = JSON.parse(storedQueue);
    if (!Array.isArray(legacyReports)) return;

    await database.withTransactionAsync(async () => {
      for (const [index, legacyReport] of legacyReports.entries()) {
        if (!legacyReport || typeof legacyReport !== 'object') continue;

        const report = legacyReport as Record<string, unknown>;
        const timestamp = typeof report.timestamp === 'number' ? report.timestamp : Date.now();
        const id = typeof report.id === 'string'
          ? report.id
          : `legacy-${timestamp}-${index}`;
        const migratedReport = { ...report, id, timestamp };

        await database.runAsync(
          `INSERT OR IGNORE INTO ${DATABASE_TABLE} (id, payload, created_at)
           VALUES (?, ?, ?)`,
          id,
          JSON.stringify(migratedReport),
          timestamp
        );
      }
    });

    await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch (error) {
    console.error('Error migrando la cola SOS a SQLite', error);
  }
};

const getDatabase = () => {
  if (!databasePromise) {
    databasePromise = (async () => {
      const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await database.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS ${DATABASE_TABLE} (
          id TEXT PRIMARY KEY NOT NULL,
          payload TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          sync_status TEXT NOT NULL DEFAULT 'pending'
        );
      `);
      await migrateLegacyQueue(database);
      return database;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
};

const readOfflineQueue = async () => {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{ payload: string }>(
    `SELECT payload FROM ${DATABASE_TABLE} ORDER BY created_at ASC`
  );
  return rows.map(({ payload }) => JSON.parse(payload) as OfflineReport);
};

const publishOfflineQueue = async () => {
  try {
    const reports = await readOfflineQueue();
    queueListeners.forEach((listener) => listener(reports));
  } catch (error) {
    console.error('Error actualizando la cola SOS', error);
  }
};

export const useOfflineSync = () => {
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineReport[]>([]);

  useEffect(() => {
    let isMounted = true;
    const updateQueue: QueueListener = (reports) => {
      if (isMounted) setOfflineQueue(reports);
    };

    queueListeners.add(updateQueue);
    readOfflineQueue().then(updateQueue).catch((error) => {
      console.error('Error leyendo cola SOS desde SQLite', error);
    });

    return () => {
      isMounted = false;
      queueListeners.delete(updateQueue);
    };
  }, []);

  const saveToOfflineQueue = async (reportData: Record<string, unknown>) => {
    try {
      const database = await getDatabase();
      const timestamp = Date.now();
      const id = typeof reportData.id === 'string'
        ? reportData.id
        : `report-${timestamp}-${Math.random().toString(36).slice(2, 8)}`;
      const report = { ...reportData, id, timestamp };
      const result = await database.runAsync(
        `INSERT OR IGNORE INTO ${DATABASE_TABLE} (id, payload, created_at)
         VALUES (?, ?, ?)`,
        id,
        JSON.stringify(report),
        timestamp
      );

      if (result.changes === 0) return false;

      await publishOfflineQueue();
      return true;
    } catch (error) {
      console.error('Error guardando SOS en SQLite', error);
      return false;
    }
  };

  const removeFromOfflineQueue = async (reportId: string) => {
    try {
      const database = await getDatabase();
      const result = await database.runAsync(
        `DELETE FROM ${DATABASE_TABLE} WHERE id = ?`,
        reportId
      );
      if (result.changes === 0) return false;

      await publishOfflineQueue();
      return true;
    } catch (error) {
      console.error('Error cancelando reporte offline', error);
      return false;
    }
  };

  const syncOfflineData = useCallback(async (onlineOverride?: boolean): Promise<number> => {
    const canSync = typeof onlineOverride === 'boolean' ? onlineOverride : isOnline;
    if (!canSync || !supabase) return 0;

    let syncedCount = 0;
    try {
      const database = await getDatabase();
      const rows = await database.getAllAsync<{ id: string; payload: string }>(
        `SELECT id, payload FROM ${DATABASE_TABLE}`
      );

      for (const row of rows) {
        let report: Record<string, unknown>;
        try {
          report = JSON.parse(row.payload);
        } catch {
          continue;
        }

        // Solo reportes de emergencia / seguridad se sincronizan con alertas_emergencia
        const reportType = String(report.type || '').toUpperCase();
        if (reportType && !['RESCUE', 'SAFE', 'SOS', 'ALERTA'].includes(reportType)) {
          await database.runAsync(`DELETE FROM ${DATABASE_TABLE} WHERE id = ?`, row.id);
          continue;
        }

        const coords = report.coordinates as { latitude?: number; longitude?: number } | undefined;
        const lat =
          typeof report.latitude === 'number'
            ? report.latitude
            : typeof coords?.latitude === 'number'
            ? coords.latitude
            : -11.8675;
        const lon =
          typeof report.longitude === 'number'
            ? report.longitude
            : typeof coords?.longitude === 'number'
            ? coords.longitude
            : -77.0754;
        const pointWkt = `SRID=4326;POINT(${lon} ${lat})`;

        const userIdStr = typeof report.userId === 'string' ? report.userId : '';
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userIdStr);

        const { error } = await supabase.from('alertas_emergencia').insert({
          vecino_id: isUuid ? userIdStr : null,
          tipo_emergencia: String(report.incident || report.type || 'ALERTA'),
          gravedad: reportType === 'SAFE' ? 'BAJA' : String(report.status || 'CRITICA'),
          ubicacion: pointWkt,
        });

        // Solo si Supabase confirmó el guardado con éxito lo retiramos de SQLite
        if (!error) {
          await database.runAsync(`DELETE FROM ${DATABASE_TABLE} WHERE id = ?`, row.id);
          syncedCount += 1;
        } else {
          console.warn('Aviso sincronización SOS (mantenido en SQLite):', error.message);
        }
      }

      await publishOfflineQueue();
    } catch (err) {
      console.warn('Error en syncOfflineData (reportes preservados localmente):', err);
    }
    return syncedCount;
  }, [isOnline]);

  return {
    isOnline,
    setIsOnline,
    offlineQueue,
    saveToOfflineQueue,
    removeFromOfflineQueue,
    syncOfflineData,
  };
};