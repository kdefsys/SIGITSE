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

El administrado puede guardar solicitudes como borradores, editarlas y presentarlas después desde **Mis borradores**. El plazo de 9 días hábiles comienza al presentar la solicitud; los borradores no aparecen en las bandejas de funcionarios ni inspectores.

En otra terminal, desde `sigitse-fronted`:

```bash
npm ci
npm run dev
```

Portal: http://localhost:5173. API: http://localhost:3000.

## API REST

La API organiza sus rutas alrededor de recursos y usa métodos HTTP para consultarlos o modificarlos. Las rutas protegidas requieren el encabezado `Authorization: Bearer <token>` obtenido en `/auth/login`.

| Método | Ruta | Acceso | Propósito |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | Público | Registrar una cuenta |
| `POST` | `/auth/login` | Público | Iniciar sesión y obtener un token |
| `GET` | `/itse` | Administrado, funcionario o inspector | Listar solicitudes según el rol |
| `POST` | `/itse` | Administrado | Crear una solicitud |
| `GET` | `/itse/:id` | Administrado, funcionario o inspector | Consultar una solicitud |
| `GET`, `POST` | `/itse/drafts` | Administrado | Listar o crear borradores |
| `PATCH` | `/itse/:id/draft` | Administrado | Editar un borrador |
| `POST` | `/itse/:id/submit` | Administrado | Presentar un borrador |
| `GET` | `/itse/inspectors` | Funcionario | Consultar inspectores |
| `GET` | `/itse/formats` | Administrado, funcionario o inspector | Listar formatos oficiales de referencia |
| `GET` | `/itse/formats/:code/download` | Administrado, funcionario o inspector | Descargar un formato oficial en PDF |
| `POST` | `/itse/:id/sworn-declaration` | Administrado | Adjuntar Declaración Jurada (Anexo 4) en PDF |
| `GET` | `/itse/:id/documents/:documentId/download` | Administrado, funcionario o inspector | Descargar un documento |
| `PATCH` | `/itse/:id/review` | Funcionario | Emitir dictamen |
| `PATCH` | `/itse/:id/assign-inspector` | Funcionario | Asignar un inspector |
| `PATCH` | `/itse/:id/inspection-result` | Inspector asignado | Registrar resultado |
| `POST` | `/itse/:id/payment` | Administrado | Registrar un pago simulado en borrador |
| `POST` | `/itse/:id/payment/:paymentId/annul` | Administrado | Anular un pago simulado en borrador |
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
