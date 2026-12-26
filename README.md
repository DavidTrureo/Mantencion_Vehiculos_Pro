# Mantención Vehículos Pro 🚗💨
> **Plataforma Web y Móvil (Android / iOS) para la Gestión Integral de Flotas, Documentación Legal Chilena con OCR, Mantenimientos, Turnos GPS, Costos Reales de Viaje (TAG + Combustible + Hora Hombre) y Copiloto IA**

![React](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%208-blue?logo=react)
![Spring Boot](https://img.shields.io/badge/Backend-Spring%20Boot%203.5.6%20%28Java%2017%29-green?logo=springboot)
![Google Cloud Run](https://img.shields.io/badge/Cloud-Google%20Cloud%20Run%20%28us--east4%29-blue?logo=googlecloud)
![Neon PostgreSQL](https://img.shields.io/badge/Database-Neon%20Serverless%20Postgres-00E599?logo=postgresql)
![Firebase](https://img.shields.io/badge/Hosting%20%26%20Storage-Firebase-orange?logo=firebase)
![Capacitor](https://img.shields.io/badge/Mobile-Capacitor%208%20%28Android%20%2B%20iOS%29-119EFF?logo=capacitor)
![Costo](https://img.shields.io/badge/Operaci%C3%B3n-Arquitectura%20Costo%20%240-10B981)

---

## 🌐 Accesos de Producción

| Plataforma | URL / Ubicación |
| :--- | :--- |
| **Aplicación Web (PWA / SPA)** | https://mantenimiento-vehiculos-pro.web.app |
| **URL Alternativa Firebase** | https://mantenimiento-vehiculos-pro.firebaseapp.com |
| **Descarga Directa APK Android (Release)** | https://mantenimiento-vehiculos-pro.web.app/VehiculosPro-Release.apk |
| **API Backend (Google Cloud Run)** | `https://vehiculospro-api-88453754134.us-east4.run.app` |

---

## 🌟 Visión del Proyecto

**Mantención Vehículos Pro** es una solución completa diseñada para la administración, control operativo y financiero de flotas vehiculares en Chile. Digitaliza el ciclo de vida completo de cada vehículo:

* **En terreno:** Escaneo de códigos QR en parabrisas, apertura/cierre de turnos de jornada con validación de odómetro, rastreo GPS satelital y reporte fotográfico de incidentes.
* **Control legal y documental (Chile):** Gestión de **Padrón (Registro Civil), Revisión Técnica (PRT), SOAP y Permiso de Circulación** con escaneo **OCR automático** en el dispositivo, compresión de imágenes y alertas automáticas de vencimiento por correo y notificaciones push.
* **Costos reales de desplazamiento (100% gratuito):** Cálculo de rutas punto a punto y rutas alternativas para ahorro en **TAG/peajes**, consumo real por **marca, modelo y año**, precio de combustible en tiempo real (**CNE Bencina en Línea**), **pago al conductor / Hora Hombre (HH)** y **Radar de servicios y alertas en ruta**.
* **Mantenimiento predictivo e IA:** Historial preventivo/correctivo, gráficos de costos, exportación a **PDF / Excel / CSV** y **Copiloto Mecánico IA** especializado por marca, modelo y kilometraje.

---

## 🏗️ Arquitectura de la Solución

```text
               ┌──────────────────────────────────────────────────────────────┐
               │                      CLIENTES FINALES                        │
               │  [ Web PWA (Firebase) ]  [ Android APK ]  [ iOS / iPadOS ]   │
               │   • Rutas OSRM + Nominatim + Radar Overpass OSM (Gratis)     │
               │   • Motor TAG/Peajes Chile + EPA + CNE + Hora Hombre (Local) │
               │   • OCR Local (Tesseract.js + PDF.js) + Compresión Imágenes  │
               └─────────────────────────────┬────────────────────────────────┘
                                             │ HTTPS / REST API / JWT
                                             ▼
               ┌──────────────────────────────────────────────────────────────┐
               │               BACKEND EN GOOGLE CLOUD RUN                    │
               │    Spring Boot 3.5.6 (Java 17) · us-east4 (Tier 1)           │
               │    • Escala a 0 en reposo (minScale=0, maxScale=3, 1Gi)      │
               │    • Spring Security + Stateless JWT + BCrypt                │
               │    • Rate Limiting Filter (Anti-fuerza bruta HTTP 429)       │
               │    • Scheduler Diario de Alertas de Vencimientos + Email     │
               └──────────────┬──────────────────────────────┬────────────────┘
                              │                              │
                 Firebase     │                              │ JDBC SSL
                 Admin SDK    ▼                              ▼ (Pooler)
          ┌─────────────────────────┐          ┌──────────────────────────────┐
          │   FIREBASE CLOUD        │          │      NEON POSTGRESQL         │
          │ • Hosting (CDN + SSL)   │          │  Serverless Postgres (AWS)   │
          │ • Cloud Storage (Fotos) │          │  7 tablas · Auto-suspend 5m  │
          │ • Cloud Messaging (FCM) │          │  Plan Free ($0/mes)          │
          └─────────────────────────┘          └──────────────────────────────┘
```

---

## 🚀 Pila Tecnológica (Stack Actualizado)

### 💻 Frontend Web & Móvil Multiplataforma (`MantenimientoVehiculosPro_React`)
* **Framework:** [React 19](https://react.dev/) + [Vite 8](https://vitejs.dev/) + React Router 7 + Lucide React.
* **Empaquetado Nativo Móvil:** [Capacitor 8](https://capacitorjs.com/) con soporte completo para **Android** (`@capacitor/android`, APK Release vía Gradle) e **iOS / iPadOS** (`@capacitor/ios`, proyecto Xcode con Swift Package Manager), `@capacitor/push-notifications`, `@capacitor/filesystem` y `@capacitor/share`.
* **Visión Artificial, QR y OCR en Dispositivo:**
  * Lectura y generación de códigos QR: `html5-qrcode`, `jsqr`, `qrcode`.
  * Escaneo OCR local de documentos legales chilenos (imágenes y PDFs): `tesseract.js` y `pdfjs-dist`.
* **Mapas, Rutas y APIs Gratuitas:**
  * [Leaflet](https://leafletjs.com/) (capas Google Streets, OpenStreetMap, Satélite Híbrido y Modo Oscuro).
  * **OSRM** (ruteo real y rutas alternativas), **Nominatim** (geocodificación Chile) y **Overpass API** (servicios y alertas en ruta).
  * **EPA FuelEconomy.gov** (rendimiento por año/marca/modelo) + **CNE Bencina en Línea v4** (precios de combustible en tiempo real en Chile).
* **Notificaciones, Audio, IA y Reportes:** Firebase Web SDK (`firebase` 12 + FCM Web Push VAPID), **Web Audio API (FFT + `MediaRecorder`)** para diagnóstico acústico de motor por micrófono, Copiloto Mecánico IA (motor empírico local + **Google Gemini Audio/Texto**), `jspdf`, `jspdf-autotable`, `xlsx` (Excel) y `oxlint` / `@vitejs/plugin-basic-ssl`.

### ⚙️ Backend API REST (`vehiculospro-api`)
* **Framework:** [Spring Boot 3.5.6](https://spring.io/projects/spring-boot) sobre **Java 17 LTS**.
* **Persistencia:** Spring Data JPA / Hibernate con driver PostgreSQL (producción Neon y Docker local) y soporte MySQL.
* **Seguridad:**
  * Autenticación **JWT Stateless** (`jjwt 0.11.5`) + contraseñas con **BCrypt** y verificación de cuenta activa en cada petición.
  * **Rate Limiting Global y Perimetral (`RateLimitingFilter`):** límite por IP real (anti-spoofing de `X-Forwarded-For`) en todos los endpoints (`HTTP 429` + `Retry-After`) y bloqueo temporal automático (5 min) ante sondeos de bots, scripts o rutas sospechosas (`/.env`, `/.git`, `/wp-login`, SQLi/XSS).
  * **Validación de archivos y exportaciones:** verificación de *magic bytes* en subida de imágenes/PDF (`FileUploadController`), límite estricto de 15 MB, sanitización anti-*CSV Formula Injection* (`ExportController`) y ocultamiento de detalles internos en excepciones (`GlobalExceptionHandler`) y Actuator (`/actuator/health` sin detalles).
  * Control de acceso estricto por roles (`ADMIN`, `MECANICO`, `CONDUCTOR`) con validación anti-IDOR.
  * Headers de seguridad estrictos en Firebase Hosting y Backend (`Content-Security-Policy`, `Permissions-Policy`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`).
* **Servicios Integrados:** Firebase Admin SDK 9.2 (Storage + FCM Push), Spring Boot Mail (alertas de vencimientos legales), NHTSA API (catálogo de marcas y modelos), Spring Boot Validation (`jakarta.validation` / Hibernate Validator), Spring Boot Actuator (solo `/actuator/health`) y exportación CSV.

### ☁️ Infraestructura, Nube y Base de Datos
* **Cómputo Backend:** **Google Cloud Run** (`us-east4`), compilación de contenedores con **Google Cloud Build** + **Docker** (multi-etapa) y **Maven**.
* **Secretos y Configuración:** **Google Cloud Secret Manager** (`firebase-credentials`), variables de entorno en Cloud Run y **Docker Compose** para desarrollo local.
* **Base de Datos:** **Neon PostgreSQL** (Serverless Postgres en AWS con SSL obligatorio y *connection pooling*).
* **Frontend & Almacenamiento:** **Firebase Hosting** (CDN global + HTTPS + cabeceras CSP/HSTS), **Firebase Cloud Storage** (`storage.rules` con escritura bloqueada al público) y **Firebase Cloud Messaging (FCM)**.

---

## 📱 Módulos y Funcionalidades Principales

1. **Dashboard Gerencial y Financiero (`Dashboard.jsx`, `CostosPreventivoCorrectivoChart.jsx`):**
   * KPIs en tiempo real de flota operativa, alertas documentales, incidentes abiertos y turnos activos.
   * Gráfico comparativo de **costos de mantención Preventiva vs. Correctiva** por período.
   * Exportación de reportes en **PDF, Excel (`.xlsx`) y CSV**.

2. **Gestión de Flota y Documentación Legal Chilena con OCR (`Vehiculos.jsx`, `DocumentosVehiculoSection.jsx`, `documentParser.js`):**
   * Ficha técnica completa (patente, marca/modelo NHTSA, año, odómetro, propietario/conductor asignado, estado activo/fuera de servicio).
   * Generación e impresión de **códigos QR reglamentarios** por vehículo.
   * Control de **Padrón (Registro Civil), Revisión Técnica (PRT), SOAP y Permiso de Circulación** con lectura automática por **OCR** (fotos y PDFs), compresión automática de imágenes (`imageOptimizer.js`), visor con zoom (`DocumentModal.jsx`) y semáforo de vencimientos.

3. **Rutas GPS, Costos Reales de Desplazamiento y Radar en Ruta (`RutasGPS.jsx`, `RouteCostBreakdown.jsx`, `RouteRadarPanel.jsx`):**
   * **Despacho predictivo de odómetro:** Valida si el viaje sobrepasa próximos umbrales de mantenimiento (aceite/frenos) y exige conductor asignado por trazabilidad.
   * **Rutas Predefinidas, Punto a Punto y Conducción Libre GPS:** Soporte para recorridos de **Solo Ida** o **Ida y Vuelta (×2)** con trazado real OSRM.
   * **Rutas Alternativas para Ahorro:** Compara hasta 3 alternativas (incluyendo ruta **Sin Autopistas** `exclude=motorway`) destacando automáticamente *⚡ Más Rápida*, *💰 Más Económica*, *🛣️ Ahorro TAG* y *⛽ Menor Combustible*.
   * **Motor Geoespacial Gratuito de TAG y Peajes en Chile (`tripCostService.js`):** Detecta pórticos TAG urbanos de Santiago (*Autopista Central, Costanera Norte, Vespucio Norte/Sur, AVO I, Túnel San Cristóbal*) y peajes interurbanos (*Rutas 68, 78, 5 Sur/Norte, Los Libertadores, Nororiente*) con tarifas **Base / Punta / Saturación** y **Categorías 1 a 4**.
   * **Consumo Real por Marca, Modelo y Año:** Catálogo homologado **Consumo Vehicular Chile (Min. Energía)** + API gratuita **EPA FuelEconomy.gov** + ponderación urbano/carretera según velocidad media OSRM + ajuste guardable por patente.
   * **Valor del Combustible en Tiempo Real:** Integración opcional gratuita con **CNE Bencina en Línea (`api.cne.cl`)** (muestra estación más económica cercana) + precios referenciales editables en CLP/L (93, 95, 97 y Diésel).
   * **Pago al Conductor y Hora Hombre (HH):** Calcula la Hora Hombre desde sueldo mensual en Chile, horas mensuales (jornada 42h ≈ 180h/mes), `% costo empresa / leyes sociales`, tiempo de carga/descarga y recargo de **Hora Extra (+50% Art. 32 CT)**, o bien **Bono fijo por viaje** / **Pago por km**.
   * **Radar de Servicios y Alertas en Ruta (`routeRadarService.js`):** Escanea vía **OpenStreetMap Overpass API** bencineras, zonas de descanso, baños, comida, unidades fijas de Carabineros y plazas de pesaje/radares ordenados por kilómetro, más **Red Colaborativa de Alertas de Flota** (vigencia 2h) y enlace directo a **Waze Live**.

4. **Turnos de Jornada y Escaneo QR (`ScanQR.jsx`):**
   * Apertura y cierre de turnos mediante escaneo QR con validación de odómetro, nivel de combustible y prevención de doble asignación simultánea.
   * Reporte fotográfico de incidentes mecánicos en terreno con seguimiento hasta resolución.

5. **Mantenimientos Preventivos y Correctivos (`Mantenimientos.jsx`):**
   * Historial completo, recomendaciones por kilometraje/tipo de servicio, registro de costos, talleres y comprobantes.

6. **Copiloto Mecánico IA (`CopilotoIA.jsx`, `aiCopilotService.js`):**
   * Asistente restringido exclusivamente a diagnóstico automotriz adaptado a la marca, modelo y kilometraje exacto del vehículo seleccionado. Funciona con base empírica local gratuita o conectado a Google Gemini con clave propia del usuario.

7. **Usuarios y Roles (`Usuarios.jsx`):**
   * Administración de perfiles **`ADMIN`**, **`MECANICO`** y **`CONDUCTOR`**, estado activo/inactivo, fotos de perfil y registro de tokens FCM para alertas push.

---

## 💰 Arquitectura Optimizada a Costo Cero (\$0/mes)

El proyecto está configurado para operar íntegramente dentro de las capas gratuitas permanentes en uso normal de flota:

| Componente | Servicio | Optimización aplicada |
| :--- | :--- | :--- |
| **Web Hosting** | Firebase Hosting | Capa gratuita (10 GB almacenamiento / 10 GiB transferencia al mes). |
| **API Backend** | Google Cloud Run (`us-east4`, Tier 1) | `min-instances=0` (escala a cero en reposo), `max-instances=3`, CPU solo durante solicitudes (*Always Free*: 2M requests, 180k vCPU-s, 360k GiB-s, 1 GB salida/mes). |
| **Imágenes Docker** | Artifact Registry (`us-east4`) | Política automática de limpieza activa: conserva solo las **2 versiones más recientes** y borra las antiguas tras 24h (siempre `< 500 MB` gratis). |
| **Base de Datos** | Neon Serverless PostgreSQL | Plan Free (1 GB, 100 CU-h/mes, auto-suspensión tras 5 min sin uso; pausa sin cobrar). |
| **Rutas, TAG, Combustible y Radar** | OSRM, Nominatim, Overpass, EPA, CNE + Motor local | **100% gratuito** en el cliente (`$0` APIs externas y `$0` tráfico extra en Cloud Run/Neon). |
| **Control de Gasto** | Cloud Billing Budgets | Alerta mensual configurada en **\$1.000 CLP** para `mantenimiento-vehiculos-pro` (avisos por correo al 50%, 90% y 100%). |

---

## 📂 Estructura del Repositorio

```text
Mantencion_Vehiculos_Pro/
│
├── MantenimientoVehiculosPro_React/       # Frontend Web (PWA) + Apps Móviles (Android / iOS)
│   ├── android/                           # Proyecto nativo Android (Gradle, Release APK)
│   ├── ios/                               # Proyecto nativo iOS / iPadOS (Xcode + SPM)
│   ├── public/                            # Assets públicos, manifest.json, Service Workers, APK Release
│   ├── src/
│   │   ├── components/
│   │   │   ├── CostosPreventivoCorrectivoChart.jsx
│   │   │   ├── DocumentModal.jsx
│   │   │   ├── DocumentosVehiculoSection.jsx
│   │   │   ├── ErrorBoundary.jsx
│   │   │   ├── Layout.jsx
│   │   │   ├── RouteCostBreakdown.jsx     # Costos totales: Combustible + TAG/Peajes + Hora Hombre + Alternativas
│   │   │   ├── RouteRadarPanel.jsx        # Radar de servicios en ruta + Alertas de flota + Waze Live
│   │   │   ├── Sidebar.jsx
│   │   │   └── Toast.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── services/
│   │   │   ├── aiCopilotService.js        # Copiloto mecánico IA (Local + Gemini opcional)
│   │   │   ├── api.js                     # Cliente HTTP hacia Cloud Run / local
│   │   │   ├── documentParser.js          # Motor OCR para documentos legales chilenos
│   │   │   ├── firebase.js                # Configuración FCM Push
│   │   │   ├── routeRadarService.js       # Overpass OSM API + Alertas colaborativas de flota
│   │   │   ├── routingService.js          # Nominatim + OSRM (rutas principales y alternativas)
│   │   │   └── tripCostService.js         # Consumo (Chile/EPA), CNE, TAG/Peajes MOP y Hora Hombre
│   │   ├── utils/imageOptimizer.js        # Compresión inteligente de fotografías
│   │   └── views/                         # Login, Dashboard, Vehiculos, Mantenimientos, RutasGPS, ScanQR, CopilotoIA, Usuarios
│   ├── capacitor.config.json
│   ├── firebase.json
│   ├── storage.rules
│   └── package.json
│
├── vehiculospro-api/                      # Backend API REST (Spring Boot 3.5.6 · Java 17)
│   ├── src/main/java/com/mantenimiento/vehiculospro_api/
│   │   ├── config/                        # SecurityConfig, JwtUtil, JwtAuthenticationFilter, RateLimitingFilter, FirebaseConfig, WebConfig
│   │   ├── controller/                    # 10 controladores REST (Auth, Vehiculo, Mantenimiento, TurnoJornada, Incidente, Usuario, FileUpload, Export, Alerta, Recomendacion)
│   │   ├── dto/                           # DTOs de entrada/salida y NHTSA
│   │   ├── exception/                     # Manejo global centralizado de errores
│   │   ├── mapper/                        # Mapeadores Entidad <-> DTO
│   │   ├── model/                         # 7 entidades JPA + UserRole
│   │   ├── repository/                    # Repositorios Spring Data JPA
│   │   └── service/                       # Lógica de negocio, Scheduler de vencimientos, Email y Firebase
│   ├── Dockerfile                         # Imagen multi-etapa optimizada para Cloud Run
│   └── pom.xml
│
├── docker-compose.yml                     # Levantamiento local (PostgreSQL 16 + Backend Spring Boot)
├── .env.example                           # Plantilla de variables de entorno
├── render.yaml                            # Blueprint alternativo de despliegue
└── README.md                              # Documentación principal del repositorio
```

---

## 🛠️ Guía de Ejecución Local

### Prerrequisitos
* **Java:** JDK 17 o superior (o **Docker** para levantar Backend + PostgreSQL en 1 comando).
* **Node.js:** Versión 20 o superior con `npm`.
* **Android Studio / SDK** *(opcional, para compilar APK)* y **Xcode** en macOS *(opcional, para iOS/iPadOS)*.

### Opción A — Backend + Base de Datos Local con Docker Compose (Recomendado)
```bash
cp .env.example .env
docker compose up --build
```
El backend quedará disponible en `http://localhost:8080` (`GET /api/auth/health`).

### Opción B — Backend Spring Boot Manual
```bash
cd vehiculospro-api
./mvnw spring-boot:run
```

### Iniciar el Frontend Web (React + Vite)
```bash
cd MantenimientoVehiculosPro_React
npm install
npm run dev
```
La aplicación abrirá en `http://localhost:5173`.

---

## 📱 Compilación de Aplicaciones Móviles (Release)

### Android (APK Release)
> **Importante:** Antes de sincronizar con Capacitor, asegúrate de no dejar archivos `.apk` dentro de `dist/` para evitar empaquetarlos recursivamente dentro del APK.

```bash
cd MantenimientoVehiculosPro_React

npm run build
npx cap sync android
rm -f android/app/src/main/assets/public/*.apk

cd android
./gradlew assembleRelease
```
* APK generado: `android/app/build/outputs/apk/release/VehiculosPro-release.apk` (~6,5 MB).
* Instalación directa en teléfono conectado por USB o ADB inalámbrico:
  ```bash
  adb install -r android/app/build/outputs/apk/release/VehiculosPro-release.apk
  ```

### iOS / iPadOS (Xcode Release)
```bash
cd MantenimientoVehiculosPro_React

npm run build
npx cap sync ios
rm -f ios/App/App/public/*.apk

# Abrir en Xcode o compilar por línea de comandos:
npx cap open ios
```

---

## ☁️ Despliegue a Producción

### 1. Backend en Google Cloud Run (`us-east4`)
```bash
cd vehiculospro-api

gcloud run deploy vehiculospro-api \
  --source . \
  --project=mantenimiento-vehiculos-pro \
  --region=us-east4 \
  --allow-unauthenticated \
  --memory=1Gi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=3 \
  --port=8080 \
  --env-vars-file=env.yaml \
  --set-secrets=/etc/secrets/serviceAccountKey.json=firebase-credentials:latest
```

### 2. Frontend Web en Firebase Hosting
```bash
cd MantenimientoVehiculosPro_React

npm run build
firebase deploy --only hosting --project mantenimiento-vehiculos-pro
```

---

## 📋 Catálogo Completo de Endpoints de la API REST

| Módulo | Método | Endpoint | Descripción | Acceso |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | `GET` | `/api/auth/health` | Estado y salud del servicio | Público |
| **Auth** | `POST` | `/api/auth/login` | Inicio de sesión (retorna JWT) | Público (Rate Limited) |
| **Auth** | `POST` | `/api/auth/check-username` | Verifica disponibilidad de usuario | Público |
| **Vehículos** | `GET` | `/api/vehiculos` | Listar toda la flota *(alias `/vehiculos`)* | Autenticado |
| **Vehículos** | `GET` | `/api/vehiculos/usuario/{usuarioId}` | Listar vehículos asignados a un usuario | Autenticado |
| **Vehículos** | `GET` | `/api/vehiculos/{vehiculoId}` | Obtener detalle completo del vehículo | Autenticado |
| **Vehículos** | `POST` | `/api/vehiculos/usuario/{usuarioId}` | Registrar nuevo vehículo en la flota | Autenticado |
| **Vehículos** | `PUT` | `/api/vehiculos/{vehiculoId}` | Actualizar ficha, odómetro o documentos | Autenticado |
| **Vehículos** | `PATCH` | `/api/vehiculos/{vehiculoId}/toggle-activo` | Activar / poner fuera de servicio | Autenticado |
| **Vehículos** | `DELETE` | `/api/vehiculos/{vehiculoId}` | Eliminar vehículo | Autenticado |
| **Vehículos** | `GET` | `/api/vehiculos/makes` · `/models` | Catálogo oficial de marcas y modelos (NHTSA) | Autenticado |
| **Mantenimientos** | `GET` | `/api/mantenimientos/vehiculo/{vehiculoId}` | Historial por vehículo *(alias `/mantenimientos`)* | Autenticado |
| **Mantenimientos** | `POST` | `/api/mantenimientos/vehiculo/{vehiculoId}` | Registrar mantención preventiva/correctiva | Autenticado |
| **Mantenimientos** | `GET/PUT/DELETE` | `/api/mantenimientos/{id}` | Consultar, editar o eliminar mantención | Autenticado |
| **Recomendaciones** | `GET` | `/api/recomendaciones` · `/tipo/{tipo}` | Pautas recomendadas de mantenimiento | Autenticado |
| **Turnos GPS** | `POST` | `/api/turnos/iniciar` | Abrir turno con QR y odómetro inicial | Autenticado |
| **Turnos GPS** | `PUT` | `/api/turnos/{id}/finalizar` | Cerrar turno con odómetro final y combustible | Autenticado |
| **Turnos GPS** | `GET` | `/api/turnos/activos` · `/recientes` | Turnos en curso e historial reciente | Autenticado |
| **Turnos GPS** | `GET` | `/api/turnos/activo/vehiculo/{id}` · `/conductor/{id}` | Validar turno abierto por vehículo o conductor | Autenticado |
| **Turnos GPS** | `GET` | `/api/turnos/historial/vehiculo/{id}` · `/conductor/{id}` | Historial completo de jornadas | Autenticado |
| **Incidentes** | `GET` / `POST` | `/api/incidentes` | Listar o reportar incidente con evidencia fotográfica | Autenticado |
| **Incidentes** | `PUT` | `/api/incidentes/{id}/resolver` | Marcar incidente como resuelto | Autenticado |
| **Archivos** | `POST` | `/api/files/upload` | Subida autenticada a Firebase Storage | Autenticado |
| **Almacenamiento** | `GET` / `POST` | `/api/almacenamiento/resumen` · `/limpiar` | Auditoría y autolimpieza segura de imágenes/archivos huérfanos en Storage | Admin / Mecánico |
| **Alertas** | `POST` | `/api/alertas/vencimientos/ejecutar` | Ejecutar barrido de vencimientos legales (PRT/SOAP/Permiso) | Autenticado |
| **Exportación** | `GET` | `/api/export/vehiculos/csv` · `/mantenimientos/csv` · `/incidentes/csv` | Descarga de reportes en formato CSV | Autenticado |
| **Usuarios** | `GET/POST/PUT/DELETE` | `/api/usuarios` · `/api/usuarios/{id}` | Gestión de usuarios y roles | Admin |
| **Usuarios** | `PATCH` | `/api/usuarios/{id}/toggle-status` · `/profile-image` | Habilitar/deshabilitar usuario y foto de perfil | Admin / Usuario |
| **Usuarios** | `PUT` | `/api/usuarios/{id}/fcm-token` | Registrar token Firebase Cloud Messaging (Push) | Autenticado |
| **Copiloto IA** | `POST` | `/api/copilot/consultar` · `/enseniar` · `/{id}/votar` | Memoria evolutiva en PostgreSQL, consultas en vivo de flota y autoaprendizaje | Autenticado |
| **Copiloto IA** | `GET` | `/api/copilot/sugerencias` · `/stats` | Sugerencias frecuentes y estadísticas de conocimiento aprendido | Autenticado |

---

## 🔒 Seguridad y Respaldos

1. **Cero secretos en Git:** Contraseñas de Neon, llaves JWT y credenciales de Firebase se inyectan exclusivamente vía **Google Cloud Secret Manager** y variables de entorno de Cloud Run. Los archivos `.env.local`, `.neon`, `.firebase`, `env.yaml` y `backups/` están excluidos en `.gitignore`.
2. **Defensa perimetral multicapa:**
   * **Anti-Fuerza Bruta, Anti-Scripts y Anti-DDoS:** `RateLimitingFilter` aplica cuotas por IP real (15 req/min en login, 20 req/min en verificación de usuario, 25 req/min en subidas/exportaciones y 150 req/min global) con `HTTP 429`, además de bloqueo temporal (5 min) ante sondeos de bots, path traversal o patrones SQLi/XSS.
   * **Integridad de datos y archivos:** contraseñas `BCrypt`, JWT stateless con validación de usuario activo, RBAC (`ADMIN`, `MECANICO`, `CONDUCTOR`), validación de *magic bytes* en archivos subidos, protección anti-*CSV Formula Injection* y respuestas de error sanitizadas sin exposición de *stack traces*.
   * **Cifrado y cabeceras HTTP:** TLS/SSL obligatorio (Web y Android), `Content-Security-Policy`, `Permissions-Policy`, `HSTS`, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff`.
3. **Estrategia de Respaldo:**
   * **Código y Nube:** Repositorio remoto GitHub (`main` + tags de versión), despliegue en **Google Cloud Run** (`us-east4`) y **Firebase Hosting**, más respaldo portable offline (`git bundle create`).
   * **Base de Datos:** Exportación periódica con `pg_dump --no-owner --no-acl` hacia carpeta local `backups/` (excluida de Git).

---

## 👨‍💻 Autor y Licencia

* **Desarrollador:** David Trureo Ahumada ([@DavidTrureo](https://github.com/DavidTrureo))
* **Proyecto:** Mantención Vehículos Pro
* **Licencia:** Proyecto Privado para uso corporativo y gestión de flotas vehiculares.
