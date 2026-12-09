import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabaseClient';

const OFFLINE_QUEUE_KEY = '@sos_offline_queue_web';

export type OfflineReport = Record<string, unknown> & {
  id: string;
  timestamp: number;
};

type QueueListener = (reports: OfflineReport[]) => void;
const queueListeners = new Set<QueueListener>();

const notifyListeners = (reports: OfflineReport[]) => {
  queueListeners.forEach((listener) => listener(reports));
};

export const useOfflineSync = () => {
  const [offlineQueue, setOfflineQueue] = useState<OfflineReport[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const loadQueue = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (stored) {
        const parsed: OfflineReport[] = JSON.parse(stored);
        setOfflineQueue(parsed);
        notifyListeners(parsed);
      }
    } catch (e) {
      console.warn('Error leyendo cola web:', e);
    }
  }, []);

  useEffect(() => {
    loadQueue();
    queueListeners.add(setOfflineQueue);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }
    return () => {
      queueListeners.delete(setOfflineQueue);
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, [loadQueue]);

  const saveToOfflineQueue = async (report: Record<string, unknown>): Promise<boolean> => {
    try {
      const timestamp = typeof report.timestamp === 'number' ? report.timestamp : Date.now();
      const id =
        typeof report.id === 'string'
          ? report.id
          : `report-${timestamp}-${Math.random().toString(36).slice(2, 8)}`;
      const newReport: OfflineReport = { ...report, id, timestamp };

      const existing = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      const parsed: OfflineReport[] = existing ? JSON.parse(existing) : [];
      const updated = [newReport, ...parsed.filter((r) => r.id !== id)];

      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(updated));
      setOfflineQueue(updated);
      notifyListeners(updated);
      return true;
    } catch (e) {
      console.warn('Error guardando en cola web:', e);
      return false;
    }
  };

  const removeFromOfflineQueue = async (id: string): Promise<boolean> => {
    try {
      const existing = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!existing) return true;
      const parsed: OfflineReport[] = JSON.parse(existing);
      const updated = parsed.filter((r) => r.id !== id);
      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(updated));
      setOfflineQueue(updated);
      notifyListeners(updated);
      return true;
    } catch (e) {
      return false;
    }
  };

  const clearOfflineQueue = async (): Promise<boolean> => {
    try {
      await AsyncStorage.removeItem(OFFLINE_QUEUE_KEY);
      setOfflineQueue([]);
      notifyListeners([]);
      return true;
    } catch (e) {
      return false;
    }
  };

  const syncOfflineData = useCallback(async (onlineOverride?: boolean): Promise<number> => {
    const canSync = typeof onlineOverride === 'boolean' ? onlineOverride : isOnline;
    if (!canSync || !supabase) return 0;

    let syncedCount = 0;
    try {
      const existing = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
      if (!existing) return 0;
      const parsed: OfflineReport[] = JSON.parse(existing);
      if (!Array.isArray(parsed) || parsed.length === 0) return 0;

      const remaining: OfflineReport[] = [];
      for (const report of parsed) {
        const reportType = String(report.type || '').toUpperCase();
        if (reportType && !['RESCUE', 'SAFE', 'SOS', 'ALERTA'].includes(reportType)) {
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

        if (!error) {
          syncedCount += 1;
        } else {
          console.warn('Aviso sincronización SOS web (conservado en cola):', error.message);
          remaining.push(report);
        }
      }

      await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
      setOfflineQueue(remaining);
      notifyListeners(remaining);
    } catch (err) {
      console.warn('Error en syncOfflineData web:', err);
    }
    return syncedCount;
  }, [isOnline]);

  return {
    isOnline,
    setIsOnline,
    offlineQueue,
    saveToOfflineQueue,
    removeFromOfflineQueue,
    clearOfflineQueue,
    syncOfflineData,
    loadQueue,
  };
};
