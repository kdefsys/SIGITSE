# SIGITSE

Prototipo académico de gestión de inspecciones ITSE. Los pagos y documentos son demostrativos. La planificación se mantiene en Taiga.

## Arranque local

Requiere Node.js 24 y PostgreSQL.

En `sigitse-backend`, crear `.env` con `DATABASE_URL` y un `JWT_SECRET` aleatorio de al menos 32 caracteres. Después ejecutar:

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

Si la base existente se creó con `prisma db push`, comprobar que coincide con la migración inicial antes de marcarla aplicada mediante `npx prisma migrate resolve --applied 0_init`. No reiniciar la base para instalar migraciones.

El administrado registra su solicitud y declaración del Anexo 2 en **Mis borradores** y la envía a clasificación de riesgo (`POR_CLASIFICAR`). Cuando el funcionario clasifica el riesgo (Anexo 3) como **Bajo** (`SIG-ITSE-B`, S/ 104.70) o **Medio** (`SIG-ITSE-M`, S/ 125.30), la solicitud pasa a `PENDIENTE_PAGO` para que el administrado simule el pago, adjunte la Declaración Jurada (Anexo 4) en PDF y presente formalmente la solicitud. El plazo de 9 días hábiles comienza al presentar formalmente; los borradores no aparecen en las bandejas de funcionarios ni inspectores.

En otra terminal, desde `sigitse-fronted`:

```bash
npm ci
npm run dev
```

Portal: http://localhost:5173. API: http://localhost:3000.

En producción, configura `VITE_API_BASE_URL` al compilar el frontend con la URL HTTPS de la API y `FRONTEND_ORIGIN` en el backend con el origen HTTPS exacto del portal (opcionalmente `PORT`, por defecto `3000`, y `JWT_EXPIRES_IN`, por defecto `8h`). En desarrollo local, ambos mantienen sus valores `localhost` predeterminados. La terminación TLS debe configurarse en el proxy o plataforma de despliegue.

El registro exige contraseñas de al menos 12 caracteres y limita el tamaño compatible con bcrypt. Los endpoints de registro e inicio de sesión aceptan hasta 5 solicitudes por minuto y dirección IP; el límite usa almacenamiento en memoria del proceso, por lo que un despliegue con varias instancias debe configurarse con almacenamiento compartido. Si la API está detrás de un proxy, configura la confianza solo para ese proxy para que la IP del cliente no sea compartida ni falsificable mediante encabezados.

## API REST

La API organiza sus rutas alrededor de recursos y usa métodos HTTP para consultarlos o modificarlos. Las rutas protegidas requieren el encabezado `Authorization: Bearer <token>` obtenido en `/auth/login`.

| Método | Ruta | Acceso | Propósito |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Público | Registrar una cuenta |
| `POST` | `/auth/login` | Público | Iniciar sesión y obtener un token |
| `GET` | `/itse` | Administrado, funcionario o inspector | Listar solicitudes según el rol |
| `GET` | `/itse/:id` | Administrado, funcionario o inspector | Consultar una solicitud |
| `GET`, `POST` | `/itse/drafts` | Administrado | Listar o crear borradores |
| `PATCH` | `/itse/:id/draft` | Administrado | Editar un borrador |
| `POST` | `/itse/:id/request-classification` | Administrado | Enviar borrador para clasificación de riesgo |
| `PATCH` | `/itse/:id/classify-risk` | Funcionario | Clasificar nivel de riesgo (Anexo 3) |
| `POST` | `/itse/:id/submit` | Administrado | Presentar solicitud formal (tras clasificación y pago) |
| `GET` | `/itse/inspectors` | Funcionario | Consultar inspectores |
| `GET` | `/itse/formats` | Administrado, funcionario o inspector | Listar formatos oficiales de referencia |
| `GET` | `/itse/formats/:code/download` | Administrado, funcionario o inspector | Descargar un formato oficial en PDF |
| `POST` | `/itse/:id/sworn-declaration` | Administrado | Adjuntar Declaración Jurada (Anexo 4) en PDF |
| `GET` | `/itse/:id/documents/:documentId/download` | Administrado, funcionario o inspector | Descargar un documento |
| `PATCH` | `/itse/:id/review` | Funcionario | Emitir dictamen |
| `POST` | `/itse/:id/subsanar` | Administrado | Subsanar observaciones de un expediente observado |
| `PATCH` | `/itse/:id/assign-inspector` | Funcionario | Asignar un inspector |
| `PATCH` | `/itse/:id/inspection-result` | Inspector asignado | Registrar resultado |
| `POST` | `/itse/:id/payment` | Administrado | Simular el pago de la tasa clasificada |
| `POST` | `/itse/:id/payment/:paymentId/annul` | Administrado | Anular un pago simulado antes de presentar |
| `GET` | `/admin/dashboard` | Administrador | Consultar el panel de administración |
| `GET` | `/admin/users` | Administrador | Listar usuarios |
| `PATCH` | `/admin/users/:id/role` | Administrador | Cambiar el rol de un usuario |

Las rutas de transición como `/submit` y `/review` representan acciones del flujo de trabajo sobre una solicitud.

El seed crea cuatro cuentas locales: `admin@example.com`, `funcionario@example.com`, `inspector@example.com` y `administrado@example.com`, con contraseña `123456`. Repetirlo actualiza solo esas cuentas y conserva los demás datos. No se crean estas cuentas en producción ni en bases remotas.

Para borrar los datos locales de prueba, aplicar las migraciones y cargar las cuentas y feriados, ejecutar `npm run db:reset` desde `sigitse-backend`. Este comando elimina todos los datos de la base configurada en `.env`; el arranque normal los conserva.

## Comprobaciones

- Frontend: `npm run lint` y `npm run build`.
- Backend: `npm run typecheck`, `npm run lint`, `npm test -- --runInBand` (unitarias), `npm run test:e2e -- --runInBand` (HTTP y autenticación) y `npm run build`.
- Integración: usar una base aislada llamada `sigitse_regression`, aplicar las migraciones y ejecutar `npm run test:integration` con su `DATABASE_URL`. Esta prueba recorre el flujo de borrador, presentación y revisión contra la API y la base de datos.

Trabajar en una rama por cambio y abrir un PR hacia `main`. No subir `.env`, archivos de usuarios ni respaldos. Las migraciones publicadas se conservan.

## Despliegue de demostración (Cloudflare Pages + R2 + Oracle Cloud / Render)

- **Frontend (`sigitse-fronted` en Cloudflare Pages):**
  - Directorio raíz: `sigitse-fronted`
  - Comando de compilación: `npm run build`
  - Directorio de salida: `dist`
  - Variable en build: `VITE_API_BASE_URL=https://api-sigitse.<tu-dominio>`
  - Incluye `_redirects` (rutas SPA) y `_headers` (`Permissions-Policy: camera=(self)` y `no-cache` en `index.html` y `sw.js`).
- **Archivos (`STORAGE_DRIVER=r2`):** configurando `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` (opcional `R2_REGION=auto`), el backend almacena y sirve PDFs y fotografías en Cloudflare R2 mediante API S3; en local usa `STORAGE_DRIVER=local` por defecto.
- **Backend + PostgreSQL (`docker-compose.prod.yml`):**
  - En una VM (p. ej. Oracle Cloud Always Free detrás de Cloudflare Tunnel con `CLOUDFLARE_TUNNEL_TOKEN`), completar `sigitse-backend/.env` (ver `.env.example`), fijar `TRUST_PROXY=1`, y ejecutar:
    ```bash
    docker compose -f docker-compose.prod.yml --profile tunnel up -d --build
    ```
  - Alternativamente (`sigitse-backend/Dockerfile`), la imagen aplica `npx prisma migrate deploy`, expone `GET /health` y funciona sin cambios en Render + PostgreSQL en Neon.

## Respaldo y restauración

- **Generar respaldo:**
  ```bash
  DATABASE_URL="postgresql://..." ./scripts/backup-sigitse.sh ./backups ./sigitse-backend/uploads
  ```
- **Restaurar y comprobar integridad SHA-256:**
  ```bash
  DATABASE_URL="postgresql://..." ./scripts/restore-sigitse.sh ./backups/<timestamp> --confirm-restore ./sigitse-backend/uploads
  ```
  Si `STORAGE_DRIVER=r2`, activar el versionado/replicación o respaldo del bucket en Cloudflare R2 para complementar `db.dump`.
