# 🏘️ Vecinos — Red Comunitaria Hiperlocal (`app-comunitaria-utp`)

<p align="center">
  <strong>Plataforma móvil y web hiperlocal, resiliente y offline-first para la organización vecinal, auxilio inmediato en emergencias y economía solidaria de confianza.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Evento-Hackat%C3%B3n%20UTP%20x%20El%20Comercio-dc2626?style=for-the-badge" alt="Hackatón UTP x El Comercio" />
  <img src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?style=for-the-badge&logo=react" alt="React Native" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Supabase-PostGIS-3ECF8E?style=for-the-badge&logo=supabase" alt="Supabase PostGIS" />
  <img src="https://img.shields.io/badge/Python-DBSCAN%20ML-3776AB?style=for-the-badge&logo=python" alt="Python DBSCAN" />
</p>

---

## 🏆 Contexto del Proyecto — Hackatón UTP x El Comercio

**Vecinos (`app-comunitaria-utp`)** fue desarrollado como solución participante en la **Hackatón UTP x El Comercio**, orientada a resolver retos reales de convivencia ciudadana, confianza barrial y respuesta temprana ante emergencias urbanas en el Perú.

El proyecto aborda tres problemáticas clave en urbanizaciones y barrios:
1. **Desconexión y desconfianza vecinal:** Dificultad para encontrar oficios locales confiables cerca del domicilio sin depender de intermediarios costosos.
2. **Vulnerabilidad ante cortes de red o emergencias:** Cuando ocurre un sismo, corte eléctrico o emergencia doméstica, las plataformas convencionales dejan de responder sin conexión.
3. **Falta de visibilidad espacial de focos críticos:** Las juntas vecinales carecen de herramientas para detectar concentraciones geográficas de incidentes y priorizar ayuda a hogares vulnerables.

---

## ✨ Funcionalidades Principales

| Módulo | Qué resuelve | Aspecto Técnico Destacado |
| :--- | :--- | :--- |
| **📍 Radar de Proximidad Dinámico** | Filtra servicios, favores y vista barrial por radios configurables (**500m · 2km · 5km**). | Consultas geoespaciales con **PostGIS (`ST_DWithin`)** y filtro instantáneo en cliente. |
| **🚨 Central SOS Resiliente (Offline-First)** | Cuadrícula táctil de emergencia (*"Me caí"*, *"Estoy atrapada/o"*, *"Sufrí un accidente"*, *"Otra emergencia"*) + llamadas directas a Serenazgo, SAMU (`106`), Bomberos (`116`) y PNP (`105`). | Persistencia local en **SQLite** (móvil) / **AsyncStorage** (web) con **sincronización automática a Supabase** al recuperar conectividad. |
| **🛡️ Directorio de Servicios con PIN Antifraude** | Oficios y profesionales colegiados con tarifa social máxima (S/. 100), contacto directo por WhatsApp y calificación validada con **PIN de 4 dígitos**. | Sistema de niveles de confianza (*Vecino Nuevo* → *Vecino Confiable* → *Confianza Ganada*), CRUD completo y plantillas en 1 toque. |
| **🤝 Muro Solidario y Gamificación** | Préstamos, donaciones, acompañamiento e intercambio de habilidades sin dinero, con tablero **Vecino del Mes** e insignias (*Bronce*, *Plata*, *Oro*, *Héroe del barrio*). | Persistencia híbrida SQLite + Supabase con registro de borrados (`deleted_records`) antirresurrección. |
| **🗺️ Mapa Comunitario Camaleónico** | En el día a día muestra oficios, favores y local comunal; al activar **Modo Crisis Comunitaria**, evoluciona a mapa táctico con puntos de agua, refugios, puestos de auxilio y clústeres de vulnerabilidad. | Canvas vectorial SVG 100% offline en móvil (`CrisisMap.tsx`) + mapa interactivo OpenStreetMap en web (`CrisisMap.web.tsx`). |
| **💡 Guía Interactiva Spotlight SVG** | Tour de **5 pasos** que oscurece la interfaz y recorta matemáticamente los botones reales de la pantalla para facilitar la adopción por adultos mayores. | Máscara SVG dinámica (`react-native-svg`) + mediciones responsivas con `useWindowDimensions`. |
| **🧠 Motor Analítico de Vulnerabilidad** | Agrupa alertas de emergencia cercanas para detectar zonas críticas y alimentar el mapa táctico. | Clustering espacial no supervisado **DBSCAN** con distancia **Haversine** (radio 500m) en Python + `scikit-learn`. |

---

## 🏗️ Arquitectura de la Solución

```mermaid
flowchart LR
    A["App Móvil / Web\nReact Native + Expo SDK 58"] --> B["Almacenamiento Local\nSQLite (Nativo) / AsyncStorage (Web)"]
    A --> C["Supabase Auth + REST\nPostgreSQL + PostGIS + RLS"]
    B -. "Auto-Sync al reconectar" .-> C
    C --> D["Motor Analítico Python\nDBSCAN Haversine (500m)"]
    D --> C
```

### Estructura del Repositorio

```text
app-comunitaria-utp/
├── package.json                         # Scripts raíz (start, web, android, ios, typecheck, doctor)
├── mobile/                              # Aplicación React Native + Expo (Android, iOS y Web)
│   ├── App.tsx                          # Navegación inferior, targets del tutorial y auto-sync offline
│   ├── app.json                         # Configuración Expo SDK 58 y plugins nativos
│   ├── eas.json                         # Perfiles de compilación APK con EAS Build
│   ├── .env.example                     # Plantilla opcional para conectar tu propio Supabase
│   └── src/
│       ├── components/                  # AuthGuard, TopHeader, TutorialModal (SVG), CrisisMap, AvisoModal, Toast
│       ├── context/                     # AppContext (estado global, modo crisis, red online/offline, avisos)
│       ├── hooks/                       # useGeolocation, useOfflineSync (.ts nativo y .web.ts)
│       ├── lib/                         # supabaseClient, sqliteDatabase (.ts nativo y .web.ts)
│       ├── mock/                        # Datos precargados para demostración inmediata
│       ├── screens/                     # Auth, Inicio, Servicios, Mapa, Solidaridad, Perfil, SosModal
│       └── types/                       # Interfaces y modelos TypeScript (modo strict)
└── backend_analitica/                   # Base de datos geoespacial y motor ML
    ├── esquema_bd.sql                   # Tablas PostGIS, trigger de perfil y políticas RLS completas
    ├── motor_vulnerabilidad.py          # Clustering espacial DBSCAN (producción y modo --demo)
    ├── requirements.txt                 # Dependencias Python
    └── .env.example                     # Plantilla de variable DATABASE_URL
```

---

## 🛠️ Stack Tecnológico

- **Frontend Multiplataforma:** React Native `0.88`, Expo `SDK 58`, React `19`, TypeScript (`strict`), React Navigation (Bottom Tabs), `react-native-svg`, `react-native-web`.
- **Persistencia Offline-First:** `expo-sqlite` (WAL mode en iOS/Android) y `@react-native-async-storage/async-storage` (Web y sesiones).
- **Backend & Geoespacial:** Supabase (Auth, PostgreSQL, PostGIS, Row Level Security).
- **Analítica / Machine Learning:** Python 3.12, `pandas`, `numpy`, `scikit-learn` (DBSCAN + BallTree Haversine), `psycopg2-binary`.
- **Build & Distribución:** EAS Build configurado para generación de APK independiente de Android.

---

## 🚀 Instalación y Ejecución Rápida

### Requisitos Previos
- **Node.js** v20 o v22 LTS
- **Git**
- *(Opcional)* **Expo Go** en Android/iOS para pruebas en dispositivo físico
- *(Opcional)* **Python 3.10+** para ejecutar el motor analítico DBSCAN

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/JesusDamian899/app-comunitaria-utp.git
cd app-comunitaria-utp/mobile
npm install
```

> **Nota sobre variables de entorno:** La aplicación móvil incluye configuración pública de demostración con RLS activo, por lo que funciona de inmediato al clonar. Si deseas conectar tu propia instancia de Supabase, copia [`mobile/.env.example`](mobile/.env.example) a `mobile/.env` y define `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

### 2. Iniciar la aplicación

```bash
# Desde la raíz del repositorio:
npm run web        # Abrir directamente en el navegador
npm run start      # Iniciar Expo Dev Server (QR para Expo Go)

# O desde mobile/:
npx expo start -c
```

### 3. Verificación técnica (TypeScript y Expo Doctor)

```bash
npm run typecheck  # Validación TypeScript en modo strict (0 errores)
npm run doctor     # Diagnóstico integral de dependencias y esquema Expo (20/20 checks)
```

---

## 🔑 Guía de Demostración Interactiva

1. **Acceso Instantáneo (Modo Demo):** En la pantalla inicial pulsa **"Entrar en Modo Demo (Carlos • Calle Los Sauces 420)"** para ingresar con el perfil de prueba (**PIN: `4826`**, Nivel *Confianza Ganada* con 18 Vistos Buenos).
2. **Guía Interactiva (5 pasos):** Pulsa el botón **"Tutorial"** en la barra superior (o desde **Perfil**) para recorrer el tour con máscara SVG sobre los controles reales.
3. **Validación Antifraude de Servicios con PIN:** En **Servicios**, contacta por WhatsApp a un proveedor y luego ingresa su PIN de validación para desbloquear la calificación:
   - **Don Mario Ramos** (Gasfitero Maestro): PIN `3150`
   - **Lic. Lucía Méndez** (Enfermería a Domicilio): PIN `7294`
   - **Ing. Alejandro Vega** (Electricista Colegiado): PIN `9312`
4. **Prueba Offline-First y Sincronización SOS:**
   - Toca la píldora **Online / Offline** en la cabecera superior para simular pérdida de internet.
   - Presiona el botón flotante rojo **SOS**, elige un incidente y guarda la alerta (se almacena localmente en SQLite/AsyncStorage).
   - Vuelve a activar **Online**: la app detecta la reconexión y sincroniza automáticamente la alerta pendiente con PostGIS.
5. **Evolución a Modo Crisis Comunitaria:** Activa **"Simular SOS"** en el **Mapa** (o el interruptor *"¿Afecta a varias viviendas?"* dentro del modal SOS) para ver cómo toda la aplicación transforma sus vistas hacia respuesta de emergencia.

---

## 🧠 Motor Analítico DBSCAN (`backend_analitica/`)

El script [`backend_analitica/motor_vulnerabilidad.py`](backend_analitica/motor_vulnerabilidad.py) agrupa reportes de emergencia en un radio de **500 metros** (`min_samples=3`) utilizando distancia geodésica **Haversine**.

```bash
cd backend_analitica
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 1. Prueba rápida sin base de datos (datos simulados en Puente Piedra):
python motor_vulnerabilidad.py --demo

# 2. Ejecución contra Supabase / PostgreSQL + PostGIS:
cp .env.example .env   # Configura DATABASE_URL con tu cadena de conexión
python motor_vulnerabilidad.py
```

Para replicar la base de datos en un nuevo proyecto Supabase, ejecuta [`backend_analitica/esquema_bd.sql`](backend_analitica/esquema_bd.sql) en el **SQL Editor** de Supabase (habilita PostGIS, crea tablas, función `obtener_oficios_en_radio`, trigger `handle_new_user` y políticas RLS).

---

## 🔒 Buenas Prácticas y Seguridad

- Sin credenciales privadas ni contraseñas de base de datos hardcodeadas en el código fuente (`DATABASE_URL` inyectada vía variables de entorno).
- Políticas **Row Level Security (RLS)** definidas en [`esquema_bd.sql`](backend_analitica/esquema_bd.sql) para lectura y escritura segura por usuario autenticado.
- Protección de privacidad de hogares vulnerables en el mapa (visibles únicamente para cuentas con rol `Junta Vecinal`).

---

## 👤 Autor y Reconocimientos

- **Autor:** [JesusDamian899](https://github.com/JesusDamian899)
- **Competencia:** Proyecto desarrollado y presentado en la **Hackatón UTP x El Comercio**.
- **Licencia:** MIT (ver [`mobile/LICENSE`](mobile/LICENSE)).
