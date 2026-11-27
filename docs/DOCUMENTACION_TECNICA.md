# SIGITSE — Documentación técnica y de pruebas

Sistema de gestión digital de la Inspección Técnica de Seguridad en Edificaciones (ITSE), riesgo bajo y medio. Prototipo académico: pagos y actuaciones no tienen validez administrativa.

**Versión descrita:** rama `main`, commit `d8cffcf`. Este documento describe lo que está implementado; lo pendiente se indica en la sección 10. No incluye la rama `feat/itse-annex2-declaration`.

**Equipo:** Rodrigo Vilchez, Yoshua Valverde, Daniel Muñuico, Khalid Izquierdo.

## 1. Alcance implementado

Registro e inicio de sesión, gestión de roles, borradores y presentación de solicitudes, carga y descarga de documentos, registro de un pago simulado, asignación de inspector, revisión con motivo, historial y cálculo del vencimiento en días hábiles.

| Rol | Puede |
|---|---|
| `ADMINISTRADO` | Crear, editar y presentar sus solicitudes; adjuntar documentos; registrar pago; consultar las suyas |
| `FUNCIONARIO` | Consultar las solicitudes presentadas; asignar inspector; aprobar, observar o rechazar |
| `INSPECTOR` | Consultar las solicitudes que tiene asignadas |
| `ADMIN` | Listar usuarios y cambiar roles; no accede a expedientes |

## 2. Especificación de requisitos

### 2.1 Requisitos funcionales implementados

La columna «Ref.» enlaza con los códigos RF usados en las historias de Taiga.

| ID | Ref. | Requisito | Criterio de aceptación verificable en el código |
|---|---|---|---|
| F-01 | RF-001 (parcial) | Registro | Correo repetido devuelve 409; contraseña de 6 caracteres como mínimo; la cuenta nace como `ADMINISTRADO` |
| F-02 | RF-002 (parcial) | Inicio de sesión | Credenciales inválidas devuelven 401; se entrega un JWT con vigencia de 1 día |
| F-03 | RF-028 (parcial) | Gestión de roles | Un administrador no puede quitarse su rol; no se puede quitar el rol al último administrador |
| F-04 | RF-004 (parcial) | Borradores | Admiten datos incompletos; no inician plazo; solo los ve y edita su propietario |
| F-05 | RF-007 (parcial) | Presentación | Exige los datos válidos (4.4); pasa de `BORRADOR` a `PENDIENTE` e inicia el plazo |
| F-06 | RF-005 (parcial) | Documentos | PDF, PNG o JPEG de hasta 10 MB; descarga autenticada |
| F-07 | RF-006 (parcial) | Pago simulado | Solo el propietario, sobre una solicitud presentada; un pago por solicitud y recibo único |
| F-08 | RF-011 (parcial) | Asignación | Solo el funcionario; el usuario elegido debe tener rol `INSPECTOR`; el estado pasa a `EN_REVISION` |
| F-09 | RF-008 (parcial) | Revisión | Solo el funcionario; observar o rechazar exige motivo (máx. 4000 caracteres) |
| F-10 | RF-026 (parcial) | Historial | Cada creación, edición, documento, pago, asignación y revisión registra actor, acción y fecha |
| F-11 | RF-007 (parcial) | Plazo | Vence a los 9 días hábiles (fecha de Lima), sin sábados, domingos ni feriados cargados |

### 2.2 Requisitos no funcionales

| Aspecto | Implementación |
|---|---|
| Contraseñas | bcrypt, coste 10 |
| Autenticación | JWT Bearer; `JWT_SECRET` de al menos 32 caracteres o la aplicación no arranca |
| Autorización | Guards de rol y filtro por propietario o inspector asignado |
| Validación | `ValidationPipe` global con lista blanca; propiedades desconocidas se rechazan |
| Integridad | Las operaciones del expediente y su historial se guardan en una transacción |
| Origen permitido | CORS solo para `http://localhost:5173` |

## 3. Arquitectura

Aplicación cliente-servidor. El backend es un monolito modular.

```mermaid
flowchart LR
  U[Usuario] --> W["Portal web<br/>React + TypeScript + Vite"]
  W -- "HTTP / JSON + JWT" --> C["API REST NestJS<br/>Controladores y guards"]
  C --> S[Servicios]
  S --> P[Prisma ORM]
  P --> D[(PostgreSQL)]
  C --> F[("Archivos en ./uploads")]
```

| Capa | Tecnología |
|---|---|
| Frontend | React 19, TypeScript, Vite, Axios, libphonenumber-js |
| Backend | NestJS 12, TypeScript, Passport JWT, class-validator, Multer, bcrypt |
| Persistencia | Prisma 5, PostgreSQL |
| Pruebas | Jest 30, Supertest, `node:test` |

## 4. Diseño

### 4.1 Módulos del backend

| Módulo o carpeta | Responsabilidad |
|---|---|
| `auth` | Registro, login, estrategia JWT y control de roles (`AuthModule`) |
| `itse` | Solicitudes, borradores, documentos, pagos, asignación, revisión y plazos (`ItseModule`) |
| `users` | Listado de usuarios y cambio de rol (registrado en `AppModule`) |
| `prisma` | Conexión compartida (`PrismaModule`, global) |

### 4.2 Patrones de diseño

- **Inyección de dependencias:** controladores y servicios se componen con el contenedor de NestJS.
- **Singleton:** `PrismaService` mantiene una sola instancia del cliente.
- **Observer:** al revisar una solicitud, `ItseRequestStatusSubject` notifica a `ItseRequestHistoryObserver`, que escribe el historial en la misma transacción. Las demás operaciones escriben el historial directamente.
- **DTO:** definen y validan los datos de entrada y de respuesta.

```mermaid
sequenceDiagram
  actor F as Funcionario
  participant C as ItseController
  participant S as ItseService
  participant O as Subject y Observer
  participant DB as PostgreSQL
  F->>C: PATCH /itse/:id/review
  C->>C: JwtAuthGuard y RolesGuard
  C->>S: reviewRequest()
  S->>DB: leer estado actual
  S->>DB: iniciar transacción y actualizar estado
  S->>O: notify()
  O->>DB: insertar historial
  DB-->>S: confirmar transacción
  S-->>F: solicitud actualizada
```

### 4.3 Estados de una solicitud

```mermaid
stateDiagram-v2
  [*] --> BORRADOR: guardar borrador
  [*] --> PENDIENTE: creación directa
  BORRADOR --> PENDIENTE: presentar
  PENDIENTE --> EN_REVISION: asignar inspector
  PENDIENTE --> APROBADO: revisar
  PENDIENTE --> OBSERVADO: revisar
  PENDIENTE --> RECHAZADO: revisar
  EN_REVISION --> APROBADO: revisar
  EN_REVISION --> OBSERVADO: revisar
  EN_REVISION --> RECHAZADO: revisar
```

El diagrama muestra el recorrido previsto. El código aún no restringe el estado de origen: se puede revisar o reasignar cualquier solicitud que no sea borrador.

### 4.4 Reglas de validación al presentar

| Campo | Regla |
|---|---|
| Obligatorios | Todos los datos del solicitante y del local, salvo RUC y país del teléfono (por defecto, Perú) |
| Documento de identidad | DNI de 8 dígitos o CE de hasta 20 letras o dígitos |
| Correo | Formato válido; se guarda en minúsculas |
| Teléfono | Válido para el país seleccionado |
| RUC | Opcional; si se indica, 11 dígitos |
| Distrito | Solo San Miguel |
| Longitudes | Título 200, descripción 2000, dirección 300, entre otros |

## 5. Modelo de datos

```mermaid
erDiagram
  User ||--o{ ItseRequest : presenta
  User |o--o{ ItseRequest : inspecciona
  ItseRequest ||--o{ Document : tiene
  ItseRequest ||--o| Payment : registra
  ItseRequest ||--o{ ItseRequestHistory : acumula
  User |o--o{ ItseRequestHistory : actua
  User {
    int id PK
    string email UK
    string name
    string password
    Role role
  }
  ItseRequest {
    int id PK
    string title
    string description
    RequestStatus status
    int userId FK
    int inspectorId FK
    datetime startedAt
    date dueAt
  }
  Document {
    int id PK
    int itseRequestId FK
    string originalName
    string mimeType
    int size
    string path
  }
  Payment {
    int id PK
    int itseRequestId FK, UK
    string receiptNumber UK
    float amount
    datetime paymentDate
  }
  ItseRequestHistory {
    int id PK
    int requestId FK
    int actorId FK
    string action
    string description
    datetime createdAt
  }
  BusinessHoliday {
    int id PK
    date date
    string name
    string scope
  }
```

`ItseRequest` incluye además los datos del solicitante (nombre, tipo y número de documento, correo, teléfono, país) y del local (razón social, RUC, dirección, distrito). `BusinessHoliday` es única por fecha y ámbito.

**Persistencia estructurada:** PostgreSQL, con 6 migraciones en `sigitse-backend/prisma/migrations`.
**Persistencia no estructurada:** archivos en `./uploads`; la tabla `Document` guarda sus metadatos y ruta.

## 6. API REST

Base local: `http://localhost:3000`. Salvo registro y login, usa `Authorization: Bearer <token>`.

| Método y ruta | Rol | Cuerpo | Función |
|---|---|---|---|
| `POST /auth/register` | Público | `name, email, password` | Crear cuenta |
| `POST /auth/login` | Público | `email, password` | Obtener `token.access_token` |
| `GET /itse` | Administrado, Funcionario, Inspector | — | Listar presentadas según rol |
| `GET /itse/:id` | Administrado, Funcionario, Inspector | — | Detalle |
| `POST /itse` | Administrado | datos completos | Crear y presentar directamente |
| `GET /itse/drafts` | Administrado | — | Listar borradores |
| `POST /itse/drafts` | Administrado | datos parciales | Crear borrador |
| `PATCH /itse/:id/draft` | Administrado | datos parciales | Editar borrador |
| `POST /itse/:id/submit` | Administrado | — | Presentar borrador |
| `POST /itse/:id/upload` | Administrado | `file` (multipart) | Adjuntar documento |
| `GET /itse/:id/documents/:documentId/download` | Administrado, Funcionario, Inspector | — | Descargar |
| `POST /itse/:id/payment` | Administrado | `receiptNumber, amount` | Registrar pago |
| `GET /itse/inspectors` | Funcionario | — | Listar inspectores |
| `PATCH /itse/:id/assign-inspector` | Funcionario | `inspectorId` | Asignar |
| `PATCH /itse/:id/review` | Funcionario | `action, observation` | Revisar (`APROBADO`, `OBSERVADO`, `RECHAZADO`) |
| `GET /admin/dashboard` | Admin | — | Mensaje del panel |
| `GET /admin/users` | Admin | — | Listar usuarios |
| `PATCH /admin/users/:id/role` | Admin | `role` | Cambiar rol |

**Errores habituales:** 400 datos inválidos (los formularios incluyen `errors` por campo), 401 sin sesión, 403 rol no permitido, 404 recurso inexistente o ajeno (en la carga de documentos, un expediente ajeno devuelve 403), 409 conflicto (correo repetido, último administrador).

## 7. Interfaz de usuario

| Elemento | Función |
|---|---|
| `Login` | Portada, registro e inicio de sesión |
| `Dashboard` | Solicitudes, borradores y usuarios según el rol |
| `CreateRequestModal` | Formulario, borrador, adjunto y presentación |
| `PaymentModal`, `ReviewModal`, `AssignInspectorModal` | Pago, revisión y asignación |
| `RequestDetailModal` | Detalle y descarga de documentos |

La sesión (`AuthContext`) guarda token y usuario en `localStorage`; un interceptor de Axios añade el token.

## 8. Pruebas

### 8.1 Estrategia

| Nivel | Qué comprueba | Archivos |
|---|---|---|
| Unitarias | Servicios, validaciones, calendario, roles, observer; la base se simula | `src/**/*.spec.ts` |
| e2e | `GET /` y rechazo de acceso sin sesión (3 casos) | `test/app.e2e-spec.ts` |
| Integración | Borrador, presentación y revisión contra API y PostgreSQL | `test/review.integration.cjs` |
| Estáticas | Tipos, lint y compilación | scripts npm |

### 8.2 Casos principales cubiertos

| Área | Casos |
|---|---|
| Autenticación | El rol guardado viaja en el token de registro y login |
| Borradores | No inician plazo; solo los edita su propietario; no llegan al funcionario |
| Presentación | Rechaza datos incompletos o correo inválido; inicia el plazo de 9 días |
| Acceso | Administrado e inspector no ven solicitudes ajenas; ADMIN no ve expedientes |
| Calendario | Omite feriados; usa la fecha de Lima cerca de la medianoche UTC |
| Roles | Se protege al último administrador y el rol propio |
| Validaciones | DNI, CE, RUC, teléfono, distrito y longitudes |

### 8.3 Resultados (ejecutados el 27/11/2026 sobre `d8cffcf`)

| Comprobación | Resultado |
|---|---|
| Unitarias | 77 de 77 pasan, 10 suites |
| Cobertura del backend | Sentencias 67.14 %, ramas 63.55 %, funciones 47.16 %, líneas 67 % |
| Typecheck y lint del backend | Sin errores |
| Lint y build del frontend | Correctos |
| e2e e integración | No verificadas: el entorno de revisión no disponía del motor de Prisma |
| Frontend | Sin pruebas automatizadas |

Las unitarias se ejecutaron con un cliente Prisma generado sin motor, suficiente porque simulan la base.

### 8.4 Cómo reproducir

```bash
cd sigitse-backend
npm test -- --coverage --runInBand
npm run test:e2e -- --runInBand     # requiere .env y PostgreSQL
npm run test:integration            # DATABASE_URL hacia sigitse_regression, ya migrada
```

## 9. Instalación

Requiere Node.js 24 y PostgreSQL. Crear `sigitse-backend/.env` con `DATABASE_URL` y `JWT_SECRET`.

```bash
cd sigitse-backend
npm ci && npx prisma generate && npx prisma migrate deploy && npx prisma db seed
npm run start:dev
# en otra terminal
cd sigitse-fronted
npm ci && npm run dev
```

El seed carga feriados y, solo con base local fuera de producción, cuentas de prueba `admin@`, `funcionario@`, `inspector@` y `administrado@example.com` (contraseña `123456`).

## 10. Limitaciones y trabajo pendiente

**Funciones pendientes:** declaración jurada identificada, cargo PDF, subsanación, clasificación de riesgo, agenda, checklist de inspección, fotografías, trabajo sin conexión, informe, conclusión y certificado.

**Deuda técnica observada:**
- Las transiciones de estado no validan el estado de origen.
- El importe del pago lo envía el cliente y no se exige que sea positivo.
- La URL de la API y el origen CORS están fijos en el código.
- Un recibo repetido o un segundo pago no se controla en el servicio y termina en un error 500.
- El token se guarda en `localStorage`.
- No hay documentación OpenAPI ni integración continua.
- `admin.controller.ts` no tiene cobertura.
