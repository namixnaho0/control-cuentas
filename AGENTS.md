<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Control de cuentas

- Usa App Router y Server Components por defecto. `src/app` contiene las rutas y los adaptadores de Next.js. Mantén la interfaz, sus hooks y estilos en `src/frontend`; `@/components/*` y `@/hooks/*` apuntan ahí.
- Los componentes interactivos usan las API mediante `/api` y pueden importar acciones declaradas con `"use server"`. No importan repositorios, clientes privados, secretos ni módulos `server-only`. Los contratos compartidos de datos viven en `src/types`.
- La autorización de la API se resuelve desde una sesión verificada y un perfil activo. El backend comprueba permisos por operación y las funciones SQL vuelven a validar permisos para cuentas, entregas, reportes y revelación.
- Mantén las mutaciones transaccionales en `supabase/migrations/`. Los Route Handlers delegan a `src/server/services/` o `src/server/http/`; conserva las proyecciones y el manejo de errores en `src/server/repositories/`.
- Nunca incluyas valores de credenciales en registros, telemetría, estados persistidos del navegador, consultas generales, archivos de prueba ni eventos Realtime. Usa el cifrado de `src/server/crypto/credentials.ts`.
- Respeta la unicidad por plataforma, FIFO e idempotencia. La auditoría de cuentas debe sobrevivir a su eliminación.
- El catálogo y la vista de inventario deben conservar una separación visible por plataforma y funcionar desde 360 px. Los botones administrativos requieren permisos reales en el servidor.
- Verificación: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`. Usa exclusivamente entornos desechables para las pruebas integradas y las migraciones de validación.
