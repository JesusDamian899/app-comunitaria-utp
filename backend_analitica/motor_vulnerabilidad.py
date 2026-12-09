"""Motor analítico de vulnerabilidad comunitaria (Clustering Espacial DBSCAN).

Agrupa alertas de emergencia georreferenciadas con métrica Haversine (radio 500m)
para identificar zonas críticas y persistir los centroides en PostGIS (Supabase).

Uso:
    # Producción (requiere variable de entorno DATABASE_URL):
    python motor_vulnerabilidad.py

    # Demostración local sin base de datos (datos simulados en Puente Piedra):
    python motor_vulnerabilidad.py --demo
"""

import argparse
import os
import sys
import warnings

warnings.filterwarnings("ignore")

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

RADIO_TIERRA_KM = 6371.0
RADIO_CLUSTER_KM = 0.5  # 500 metros
MIN_REPORTES_CLUSTER = 3

DEMO_ALERTAS = [
    # Clúster crítico: 5 reportes cercanos (Plaza de Armas de Puente Piedra / Urb. Las Palmeras)
    ("demo-1", "Falta de Agua", "ALTA", -11.8675, -77.0754),
    ("demo-2", "Falta de Agua", "ALTA", -11.8680, -77.0760),
    ("demo-3", "Asistencia Médica", "CRITICA", -11.8672, -77.0750),
    ("demo-4", "Derrumbe", "ALTA", -11.8678, -77.0758),
    ("demo-5", "Falta de Agua", "MEDIA", -11.8670, -77.0745),
    # Reporte aislado (ruido esperado por DBSCAN)
    ("demo-6", "Vandalismo", "MEDIA", -11.8750, -77.0600),
]


def _importar_dependencias_ml():
    try:
        import numpy as np
        import pandas as pd
        from sklearn.cluster import DBSCAN

        return np, pd, DBSCAN
    except ModuleNotFoundError as exc:
        print(
            f"Falta la dependencia '{exc.name}'. "
            "Instala los requisitos con: pip install -r backend_analitica/requirements.txt"
        )
        sys.exit(1)


def calcular_clusters_dbscan(df) -> list[tuple[str, float, int, str]]:
    """Ejecuta DBSCAN con distancia Haversine y devuelve las zonas críticas detectadas."""
    np, _pd, DBSCAN = _importar_dependencias_ml()
    if df.empty:
        return []

    coords = np.radians(df[["lat", "lon"]].astype(float))
    epsilon = RADIO_CLUSTER_KM / RADIO_TIERRA_KM

    db = DBSCAN(
        eps=epsilon,
        min_samples=MIN_REPORTES_CLUSTER,
        algorithm="ball_tree",
        metric="haversine",
    ).fit(coords)
    df = df.copy()
    df["cluster"] = db.labels_

    df_clusters = df[df["cluster"] != -1]
    if df_clusters.empty:
        return []

    zonas_criticas: list[tuple[str, float, int, str]] = []
    for _cluster_id, grupo in df_clusters.groupby("cluster"):
        centro_lat = float(grupo["lat"].mean())
        centro_lon = float(grupo["lon"].mean())
        cantidad = int(len(grupo))
        gravedad_zona = "ALTA" if cantidad >= 5 else "MEDIA"

        zonas_criticas.append(
            (
                f"SRID=4326;POINT({centro_lon} {centro_lat})",
                RADIO_CLUSTER_KM * 1000.0,
                cantidad,
                gravedad_zona,
            )
        )

    return zonas_criticas


def analizar_vulnerabilidad(demo: bool = False) -> None:
    print("Iniciando análisis espacial de emergencias (DBSCAN Haversine)...")
    _np, pd, _DBSCAN = _importar_dependencias_ml()

    if demo:
        df = pd.DataFrame(
            DEMO_ALERTAS,
            columns=["id", "tipo_emergencia", "gravedad", "lat", "lon"],
        )
        zonas_criticas = calcular_clusters_dbscan(df)
        print(f"[DEMO] Alertas procesadas: {len(df)}")
        if not zonas_criticas:
            print("[DEMO] No se encontraron zonas críticas de alta densidad.")
            return
        for idx, (wkt, radio, cantidad, gravedad) in enumerate(zonas_criticas, start=1):
            print(
                f"[DEMO] Clúster #{idx}: {cantidad} reportes | Gravedad: {gravedad} | Radio: {radio:.0f}m | {wkt}"
            )
        return

    db_uri = os.environ.get("DATABASE_URL")
    if not db_uri:
        print(
            "Error: falta la variable de entorno DATABASE_URL.\n"
            "Configura backend_analitica/.env (ver .env.example) o ejecuta con --demo."
        )
        sys.exit(1)

    import psycopg2
    from psycopg2.extras import execute_values

    conn = None
    cursor = None
    try:
        conn = psycopg2.connect(db_uri)
        cursor = conn.cursor()

        # Asegurar resolución de funciones PostGIS instaladas en el esquema extensions
        cursor.execute("SET search_path TO public, extensions;")

        query_extraccion = """
            SELECT id, tipo_emergencia, gravedad,
                   ST_Y(ubicacion::geometry) AS lat,
                   ST_X(ubicacion::geometry) AS lon
            FROM alertas_emergencia;
        """

        cursor.execute(query_extraccion)
        registros = cursor.fetchall()

        if not registros:
            print("No hay alertas de emergencia para procesar.")
            return

        columnas = [desc[0] for desc in cursor.description]
        df = pd.DataFrame(registros, columns=columnas)

        zonas_criticas = calcular_clusters_dbscan(df)
        if not zonas_criticas:
            print(
                f"No se encontraron zonas críticas de alta densidad "
                f"(mínimo {MIN_REPORTES_CLUSTER} reportes cercanos en {int(RADIO_CLUSTER_KM * 1000)}m)."
            )
            return

        cursor.execute("TRUNCATE TABLE cluster_vulnerabilidad;")
        query_insercion = """
            INSERT INTO cluster_vulnerabilidad (centroide, radio_metros, cantidad_reportes, nivel_gravedad)
            VALUES %s
        """
        execute_values(cursor, query_insercion, zonas_criticas)
        conn.commit()

        print(f"Éxito: {len(zonas_criticas)} zonas de vulnerabilidad identificadas e inyectadas.")

    except Exception as e:
        if conn is not None:
            conn.rollback()
        print(f"Error durante el análisis: {e}")
        sys.exit(1)
    finally:
        if cursor is not None:
            cursor.close()
        if conn is not None:
            conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Motor analítico DBSCAN para detección de zonas críticas vecinales."
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Ejecuta el algoritmo DBSCAN con datos de prueba locales sin conectar a PostgreSQL.",
    )
    args = parser.parse_args()
    analizar_vulnerabilidad(demo=args.demo)

