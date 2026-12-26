# Mantención Vehículos Pro — Backend API (`vehiculospro-api`)

API REST empresarial construida con **Spring Boot 3.5.6 (Java 17 LTS)**, **Spring Security + JWT**, **PostgreSQL (Neon Serverless)** y **Firebase Admin SDK**, desplegada en **Google Cloud Run (`us-east4`)** con autoescalado a cero (`min-instances=0`).

> Para la documentación global del sistema (arquitectura completa, frontend React/Capacitor, apps móviles y estrategia de costo cero), revisa el [README principal del repositorio](../README.md).

---

## 🌐 URL de Producción
* **Cloud Run API:** `https://vehiculospro-api-88453754134.us-east4.run.app`
* **Health Check:** `GET /api/auth/health`

---

## 🛠️ Stack Técnico del Backend
* **Lenguaje / Runtime:** Java 17 LTS (Eclipse Temurin Alpine en contenedor).
* **Framework:** Spring Boot 3.5.6 (`web`, `data-jpa`, `security`, `validation`, `actuator`, `mail`).
* **Base de Datos:** PostgreSQL (`Neon Serverless` en producción con pooler SSL `prepareThreshold=0`; PostgreSQL 16 en Docker local).
* **Autenticación y Seguridad:**
  * JWT Stateless (`jjwt 0.11.5`, expiración configurable `JWT_EXPIRATION_MS`, por defecto 10 horas).
  * Contraseñas encriptadas con **BCrypt**.
  * **Rate Limiting Filter** por IP contra fuerza bruta (`HTTP 429`).
  * Control de roles (`ADMIN`, `MECANICO`, `CONDUCTOR`).
  * Límite de archivos multipart (`15 MB` por archivo / `20 MB` por solicitud) y contenedor Docker ejecutado con usuario sin privilegios (`spring:spring`).
* **Integraciones:**
  * **Firebase Admin SDK 9.2.0:** Almacenamiento de evidencias y documentos en Firebase Storage + envío de notificaciones push (FCM).
  * **Spring Mail + Scheduler (`AlertaVencimientoScheduler`):** Barrido diario programado (`08:00 AM`, configurable con `ALERTAS_CRON`) para vencimientos legales de PRT, SOAP y Permiso de Circulación (con 15 días de anticipación por defecto).
  * **NHTSA API:** Consulta de marcas y modelos vehiculares (`/api/vehiculos/makes` y `/models`).

---

## 📂 Estructura Interna

```text
vehiculospro-api/
├── src/main/java/com/mantenimiento/vehiculospro_api/
│   ├── config/          # SecurityConfig, JwtUtil, JwtAuthenticationFilter, RateLimitingFilter, FirebaseConfig, WebConfig
│   ├── controller/      # Auth, Vehiculo, Mantenimiento, TurnoJornada, Incidente, Usuario, FileUpload, Export, Alerta, Recomendacion
│   ├── dto/             # DTOs de entrada/salida y respuestas NHTSA
│   ├── exception/       # GlobalExceptionHandler, ApiError, excepciones de dominio
│   ├── mapper/          # Mapeadores Entidad <-> DTO
│   ├── model/           # Usuario, UserRole, Vehiculo, DocumentoVehiculo, Mantenimiento, RecomendacionMantenimiento, TurnoJornada, Incidente
│   ├── repository/      # Repositorios Spring Data JPA (7 entidades)
│   └── service/         # Lógica de negocio, TurnoJornadaService, UsuarioService, FirebaseService, EmailService, AlertaVencimientoScheduler
├── src/main/resources/
│   └── application.properties
├── Dockerfile           # Build multi-etapa (Maven 3.9.6 -> JRE 17 Alpine, Non-Root, MaxRAMPercentage=75%)
└── pom.xml
```

---

## 🔐 Variables de Entorno Principales

Nunca versiones secretos reales en Git (`env.yaml` y `serviceAccountKey.json` están excluidos en `.gitignore`). En producción se inyectan mediante Cloud Run y **Google Cloud Secret Manager**:

| Variable | Descripción | Ejemplo / Por defecto |
| :--- | :--- | :--- |
| `PORT` | Puerto HTTP del servidor (Cloud Run lo inyecta automáticamente) | `8080` |
| `DB_URL` | Cadena JDBC SSL de PostgreSQL (Neon o local) | `jdbc:postgresql://<host>/neondb?sslmode=require&prepareThreshold=0` |
| `DB_USERNAME` | Usuario de base de datos | *(definido por entorno)* |
| `DB_PASSWORD` | Contraseña de base de datos | *(secreto)* |
| `JWT_SECRET` | Clave secreta HMAC para firmar tokens JWT | *(secreto)* |
| `JWT_EXPIRATION_MS` | Duración del JWT en milisegundos | `36000000` (10 h) |
| `CORS_ALLOWED_ORIGINS` | Lista separada por comas de orígenes permitidos | Localhost, Capacitor y `mantenimiento-vehiculos-pro.web.app` |
| `ALERTAS_CRON` | Expresión cron para revisión de vencimientos legales | `0 0 8 * * *` |
| `ALERTAS_DIAS_ANTICIPACION` | Días previos para emitir alerta de vencimiento | `15` |
| `ADMIN_EMAIL` | Correo destino de alertas administrativas | `admin@vehiculospro.com` |
| `SPRING_MAIL_HOST` / `PORT` / `USERNAME` / `PASSWORD` | Configuración SMTP opcional para alertas por email | *(opcional)* |

---

## 🛠️ Ejecución Local

### Con Docker Compose (PostgreSQL 16 + Backend)
Desde la raíz del repositorio:
```bash
cp .env.example .env
docker compose up --build
```

### Directo con Maven Wrapper
```bash
cd vehiculospro-api
./mvnw spring-boot:run
```
Verificar salud en: `http://localhost:8080/api/auth/health`

### Ejecutar Pruebas
```bash
./mvnw test
```

---

## ☁️ Despliegue en Google Cloud Run (`us-east4`, Costo \$0 en reposo)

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

> **Optimización de costos activa:** `us-east4` es región **Tier 1** (*Always Free*), `min-instances=0` evita cobros en reposo y el repositorio de **Artifact Registry (`cloud-run-source-deploy`)** cuenta con política automática de limpieza que conserva únicamente las **2 versiones más recientes** para mantenerse siempre por debajo de los 500 MB gratuitos.

---

## 📋 Resumen de Controladores REST

* **Auth (`/api/auth`):** `GET /health`, `POST /login`, `POST /check-username`
* **Vehículos (`/api/vehiculos`, `/vehiculos`):** CRUD completo, `/usuario/{usuarioId}`, `PATCH /{vehiculoId}/toggle-activo`, `GET /makes`, `GET /models`
* **Mantenimientos (`/api/mantenimientos`, `/mantenimientos`):** `/vehiculo/{vehiculoId}`, CRUD por `{id}`
* **Recomendaciones (`/api/recomendaciones`, `/recomendaciones`):** `GET /`, `GET /tipo/{tipo}`
* **Turnos (`/api/turnos`):** `POST /iniciar`, `PUT /{id}/finalizar`, `GET /activos`, `GET /recientes`, `/activo/vehiculo/{id}`, `/activo/conductor/{id}`, `/historial/vehiculo/{id}`, `/historial/conductor/{id}`
* **Incidentes (`/api/incidentes`):** `GET /`, `POST /`, `PUT /{id}/resolver`
* **Archivos (`/api/files`):** `POST /upload`
* **Alertas (`/api/alertas`):** `POST /vencimientos/ejecutar`
* **Exportación (`/api/export`):** `GET /vehiculos/csv`, `GET /mantenimientos/csv`, `GET /incidentes/csv`
* **Usuarios (`/api/usuarios`):** CRUD completo, `PATCH /{id}/toggle-status`, `PATCH /{id}/status`, `PATCH /{id}/profile-image`, `GET /role/{role}`, `PUT /{id}/fcm-token`
