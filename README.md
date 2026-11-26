# Farito · reservas para Restaurante Punta Cala

Aplicación de reservas para el chiringuito Punta Cala (Cala del Moral, Málaga). Nombre del producto provisional: Farito. Primer cliente: el propio restaurante; después, otros restaurantes de España.

## Por dónde empezar

| si quieres… | lee |
| --- | --- |
| poner la aplicación en producción | `DEPLOY.md`, y luego `LAUNCH-CHECKLIST.md` |
| enseñar al equipo a usarla | `GUIA-PERSONAL.md` |
| entender qué hay y qué falta | `diff-report.md`, `build-log.md` |
| ver qué se probó y qué fallos aparecieron | `test-plan.md`, `bugs.md` |
| ejecutarla en local | `app/README.md` |

## Contenido

- `app/` aplicación (Next.js 16, TypeScript, Postgres), pruebas en `app/tests/`
- `schema.sql`, `seed_punta_cala.sql`, `app/db/*.sql` base de datos; las reglas de reserva y de la lista de espera viven aquí
- Funciones: reservas, lista de espera, carta digital con QR y alérgenos, estadísticas de no-shows, avisos por email / SMS / WhatsApp
- `tests_*.sql` pruebas de la base de datos
- `design/` sistema de diseño, componentes y capturas
- `recon.md`, `architecture.md`, `features.csv` análisis y plan
- `clone-screens/` capturas de la aplicación real (390 y 1440 px)
