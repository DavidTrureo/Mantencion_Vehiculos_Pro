# Mantención Vehículos Pro — Frontend Web & Móvil (React + Capacitor)

Aplicación cliente multiplataforma (**Web PWA**, **Android APK** e **iOS / iPadOS**) del sistema **Mantención Vehículos Pro**.

> Para la documentación completa de arquitectura, backend Spring Boot, endpoints REST, despliegue en Google Cloud Run y estrategia de costo cero, consulta el [README principal del repositorio](../README.md).

---

## URLs de Producción
* **Web:** https://mantenimiento-vehiculos-pro.web.app
* **APK Release Android:** https://mantenimiento-vehiculos-pro.web.app/VehiculosPro-Release.apk
* **API Backend:** `https://vehiculospro-api-88453754134.us-east4.run.app`

---

## Scripts Principales

```bash
# Desarrollo local (http://localhost:5173)
npm run dev

# Linter (Oxlint)
npm run lint

# Build de producción (dist/)
npm run build

# Sincronizar plataformas móviles (Android e iOS)
npx cap sync
```

### Compilar Release Android e Instalar por ADB
```bash
npm run cap:release
adb install -r ./VehiculosPro-Release.apk
```

### Publicar Web en Firebase Hosting
```bash
npm run build
firebase deploy --only hosting --project mantenimiento-vehiculos-pro
```

---

## Servicios Clave en `src/services/`
* `api.js`: Cliente REST autenticado con JWT hacia Google Cloud Run (con soporte de URL personalizada).
* `routingService.js`: Geocodificación Chile (**Nominatim**) y rutas principales + alternativas (**OSRM**, incluyendo opción *Sin Autopistas*).
* `tripCostService.js`: Motor 100% gratuito de costos de desplazamiento (pórticos **TAG/Peajes Chile**, consumo por marca/modelo/año con **Consumo Vehicular Chile + EPA**, precios **CNE Bencina en Línea** y calculadora de **Hora Hombre / pago al conductor**).
* `routeRadarService.js`: Radar de servicios y alertas en ruta (**OpenStreetMap Overpass API** + alertas colaborativas de flota + enlace **Waze Live**).
* `documentParser.js`: Escaneo OCR local (`tesseract.js` + `pdfjs-dist`) para Padrón, PRT, SOAP y Permiso de Circulación.
* `aiCopilotService.js`: Copiloto mecánico IA (motor empírico local gratuito + integración opcional con Gemini texto/audio).
* `acousticDiagnosisService.js`: Escáner acústico de motor por micrófono (**Web Audio API FFT** + `MediaRecorder`) con pre-diagnóstico local por frecuencias y zona del vehículo.
* `firebase.js`: Registro de notificaciones push (FCM Web Push VAPID y nativo Android/iOS).

---

## 🛡️ Tecnologías y Seguridad del Cliente
* **Stack:** React 19, Vite 8, React Router 7, Capacitor 8 (Android/iOS), Leaflet, Tesseract.js, PDF.js, jsPDF, XLSX, Firebase SDK 12 y Oxlint.
* **Seguridad en Firebase Hosting (`firebase.json`):** `Content-Security-Policy`, `Permissions-Policy`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Referrer-Policy`.
* **Seguridad Móvil:** Tráfico HTTPS obligatorio en Android (`cleartext: false`) y almacenamiento de sesión JWT con expiración automática.
