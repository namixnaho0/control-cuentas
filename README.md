# Control de cuentas

Aplicación privada para administrar inventarios autorizados de streaming. Incluye stock por plataforma, entregas FIFO, reportes y reemplazos, auditoría y administración de usuarios.

## Estructura del proyecto

Frontend y backend están separados por carpetas dentro de una sola aplicación Next.js. Se ejecutan con el mismo `npm run dev` y comparten el despliegue y las sesiones de autenticación.

```text
src/
  app/          Rutas de páginas, API y callbacks de Next.js
  frontend/     Componentes, hooks de interfaz, navegación y estilos
  server/       Autenticación, cifrado, servicios y acceso privado a Supabase
  features/     Reglas y validaciones compartidas por funcionalidad
  lib/          Validaciones y utilidades comunes
  types/        Contratos compartidos entre interfaz y API
supabase/
  migrations/  Esquema, permisos y operaciones transaccionales
  seed.sql      Plataformas iniciales
tests/          Pruebas unitarias, de integración y de navegador
```

Las rutas de `src/app/api` delegan a `src/server`. Los componentes y hooks pueden importarse con `@/components/*` y `@/hooks/*`, respectivamente. Las claves privadas solo se usan del lado del servidor.

## 1. Instala

Requisitos: Node.js 24, npm y un proyecto Supabase dedicado.

```bash
npm ci
```

Copia `.env.example` a `.env.local`. Completa:

| Variable | Valor |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave pública `anon` o publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave `service_role`, solo servidor |
| `APP_ENCRYPTION_KEY` | 32 bytes aleatorios codificados en base64 |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` para desarrollo; URL canónica HTTPS en Vercel |
| `APP_TIMEZONE` | `America/Mexico_City` |

Genera la clave de cifrado localmente:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Guarda la clave en un gestor de secretos. Si la pierdes, las credenciales cifradas con esa clave no podrán recuperarse. Para rotar, cambia `APP_ENCRYPTION_KEY_VERSION` y `APP_ENCRYPTION_KEY` y conserva la clave anterior en `APP_PREVIOUS_ENCRYPTION_KEYS`, por ejemplo `{"v1":"<clave anterior>"}`. Las nuevas escrituras usarán la versión nueva. La rotación no reescribe las filas existentes.

## 2. Prepara Supabase

1. En SQL Editor, para una base nueva ejecuta los archivos de [`supabase/migrations/`](supabase/migrations) en orden de nombre y después [`seed.sql`](supabase/seed.sql). Si ya tienes instaladas la revisión y las entregas por perfil, aplica **solo** [`202612280003_lotes_e_identidad.sql`](supabase/migrations/202612280003_lotes_e_identidad.sql). Conserva las cuentas, entregas y reportes existentes.
2. En **Authentication → URL Configuration**, establece **Site URL** a la URL canónica de la aplicación. Agrega la URL exacta de callback, por ejemplo `https://cuentas.tudominio.com/auth/callback`. Incluye `http://localhost:3000/auth/callback` en el proyecto de desarrollo.
3. En **Authentication → Providers**, habilita Email y deshabilita el registro público. Configura SMTP para enviar invitaciones y recuperación.
4. En **Authentication → Email Templates**, cambia el destino del enlace de **Invite user** y **Reset password** respectivamente:

   ```html
   <a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite">Aceptar invitación</a>
   <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Restablecer contraseña</a>
   ```

5. En **Authentication → Users**, crea el usuario inicial con un correo controlado y contraseña única generada en un gestor. Confirma el correo una vez verificado. Copia su UUID y ejecuta, sustituyendo los marcadores:

   ```sql
   insert into public.profiles(id,nombre,email,rol,activo)
   select id, 'Nombre del administrador', email, 'ADMIN', true
   from auth.users
   where id = '<UUID-del-administrador>'::uuid;
   ```

6. Ejecuta `npm run dev` e inicia sesión. Desde **Usuarios** invita asistentes. Las cuentas de operador existentes aparecen como **Asistente** y conservan su usuario. Los asistentes pueden revelar las credenciales de su propia revisión activa; **Puede revelar credenciales** controla las revelaciones de inventario y entregas.

## 3. Despliega en Vercel

1. Publica el código en un repositorio **privado** de GitHub. Revisa que `.env.local` y cualquier archivo de pruebas con secretos estén excluidos.
2. Importa el repositorio en Vercel con el preset Next.js y Node.js 24. Define las variables en el ámbito correspondiente y usa [`README.md`](README.md#2-prepara-supabase) para configurar el proyecto Supabase.
3. Usa un Supabase distinto para previews o deshabilita el acceso a datos desde previews. Configura `NEXT_PUBLIC_APP_URL` con el origen real que usará cada entorno; las mutaciones se rechazan desde otros orígenes.
4. Despliega. Verifica acceso, invitación y recuperación, alta, entrega, auditoría y Realtime con dos sesiones. No reutilices contraseñas o datos reales en la validación de staging.

## Operación

- El resumen y el catálogo muestran logos SVG locales, con un icono genérico para plataformas sin logo. Se regeneran con `node scripts/generate-platform-logos.mjs`; las fuentes y licencias están en [`public/plataformas/NOTICE.txt`](public/plataformas/NOTICE.txt).
- **Perfiles:** en **Configuración → Plataformas → Editar**, define los perfiles por cuenta. Las cuentas todavía intactas usan el valor actual de la plataforma; al entregar el primer perfil se fija la capacidad de esa cuenta. Se aprovechan primero las cuentas empezadas y se asigna el siguiente número disponible (`Perfil 01`, `Perfil 02`…), con el correo y contraseña compartidos. Una cuenta empezada no puede entregarse completa. El cliente es opcional en entregas completas y lotes; un perfil individual no lo solicita.
- **Actividad del equipo:** el dashboard compara revisiones terminadas y entregas confirmadas en la zona horaria de Ciudad de México. Un lote suma una entrega al ranking y su cantidad se muestra por separado en la columna de cuentas completas o perfiles. La entrega se atribuye al usuario autenticado, con o sin cliente.

- **Revisión y Mis lotes:** el administrador carga cuentas por plataforma y elige 30 días, 3 meses calendario o 6 meses calendario. El proveedor es opcional. En la mesa, aparta un lote disponible o una cantidad concreta (hasta 500). En **Mis lotes**, marca las cuentas una por una y aplica **Aprobar cuentas** o **Reportar cuentas** a la selección. Las demás conservan su estado. Un reporte usa un motivo común para las cuentas seleccionadas.
- **Renovaciones:** la vista previa detecta correos ya registrados. Cuando el ciclo anterior está disponible, exige elegir si se mantiene o retira del stock. La nueva fecha empieza el día de carga en Ciudad de México. Si la cuenta se entrega antes de aprobar la renovación, se actualiza la cuenta vinculada a la entrega sin devolverla a stock.
- **Reemplazos e historial:** en un reporte de revisión, **Reemplazar** permite registrar un correo distinto y su contraseña ya verificados. Si es una renovación, mantiene la cuenta y sus entregas o perfiles asignados; el nuevo correo queda vigente. Los reportes conservan el correo que falló. **Ver historial** en la ficha de Inventario o en el reporte vinculado muestra los movimientos y los cambios de correo sin guardar contraseñas en el historial.
- **Vencimientos:** el administrador puede filtrar por plataforma, proveedor y rango de fechas. `VENCIDA` es solo una etiqueta.
- Inventario: una vista por plataforma. La carga pegada acepta `correo:contraseña` y columnas separadas por tabulador. Los administradores también pueden cargar CSV o XLSX de hasta 2 MB (primera hoja, columnas correo y contraseña). Usa celdas de tipo texto para contraseñas con ceros iniciales. El máximo es 500 filas por carga, sin límite total por plataforma.
- El CSV exporta la página filtrada de inventario sin contraseñas. Solo los TXT de entrega y reemplazo autorizados contienen credenciales.
- El archivado conserva historial. Solo se pueden eliminar cuentas archivadas sin referencias a entregas o reportes. Los reportes abiertos deben resolverse antes del archivado.
- Las marcas de tiempo se guardan con `timestamptz` y se muestran en `America/Mexico_City`. La gráfica de entregas usa los últimos 30 días.
- Realtime emite identificadores de plataforma y fechas de actualización. El navegador vuelve a consultar los contadores autorizados. Las credenciales solo llegan a la interfaz tras una acción de revelación auditada.

### Correos de revisión

1. Configura `CRON_SECRET` con un valor aleatorio, `RESEND_API_KEY` con una clave de Resend y `REVIEW_EMAIL_FROM` con una dirección de un dominio verificado en Resend. Usa variables privadas de servidor, también en Vercel.
2. Programa un `GET /api/tareas/revision` cada **5–15 minutos**, con el encabezado `Authorization: Bearer <CRON_SECRET>`. Puedes usar un programador externo con encabezados personalizados. Con Vercel Cron en un plan que admita esa frecuencia, configura el endpoint con la expresión `*/15 * * * *`; Vercel envía `CRON_SECRET` automáticamente.
3. El trabajador crea un aviso a las 24 horas para el revisor y a las 48 horas para el revisor y los administradores activos; el envío ocurre en el siguiente ciclo del programador. También libera las cuentas pendientes aunque el proveedor de correo no esté configurado. La cola evita duplicar avisos y vuelve a intentar los envíos fallidos. Abrir **Revisión** actualiza los plazos en pantalla, pero no envía correos por sí solo.

## Pruebas

```bash
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

- Vitest ejecuta la validación de importaciones y cifrado, y aplica la migración a un PostgreSQL embebido para comprobar RLS, altas, duplicados, FIFO, idempotencia, retroceso, reemplazo y KPI.
- Para habilitar concurrencia real, configura `TEST_POSTGRES_URL` hacia PostgreSQL **local y desechable** con permisos para crear bases de prueba y roles, y vuelve a ejecutar `npm run test`.
- Playwright verifica acceso sin sesión y diseño a 360, 390, 768, 1024 y 1920 px. Para probar el dashboard y los flujos completos autenticados, prepara un Supabase desechable, vuelve a compilar con sus variables y define `E2E_SUPABASE_TEST=1`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`, `E2E_OPERATOR_EMAIL` y `E2E_OPERATOR_PASSWORD`. Usa `NEXT_PUBLIC_APP_URL=http://localhost:3100`. El operador de prueba debe tener `puede_revelar=false`. En Supabase local puedes crear los dos usuarios con `node tests/e2e/seed-local.mjs` tras definir las variables. La prueba crea una plataforma y cuentas de prueba.
