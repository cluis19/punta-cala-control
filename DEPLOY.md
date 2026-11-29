# Despliegue: Farito en producción (Supabase + Vercel + Resend)

Tiempo estimado: 1 a 2 horas la primera vez. Coste orientativo: Supabase y Vercel tienen plan gratuito válido para empezar; Resend tiene plan gratuito con límite diario. Los límites y precios cambian: compruébalos en cada servicio antes de contratar.

> Esta app **no se ha desplegado todavía**. Todo lo de abajo está preparado y probado en local contra Postgres 16, pero los pasos en Supabase, Vercel y Resend no se han ejecutado aquí (no hay cuentas conectadas). Haz el punto 8 (comprobaciones) después de cada paso importante.

## 0. Antes de empezar

- Una cuenta en GitHub (o GitLab), Supabase, Vercel y Resend.
- Un dominio propio, por ejemplo el del restaurante o el del producto (nombre provisional: Farito; la marca y el dominio siguen sin registrar).
- Los datos legales del titular: razón social, NIF, dirección y email (se muestran en `/privacidad`).
- El código en un repositorio: `cd replica && git init && git add . && git commit -m "Farito primer corte"` y súbelo a GitHub (repositorio privado).

## 1. Base de datos (Supabase)

1. Crea un proyecto en Supabase. **Región de la UE** (Fráncfort o París) por el RGPD. Guarda la contraseña de la base de datos.
2. En *SQL Editor* ejecuta, **en este orden**, el contenido de:
   1. `schema.sql`
   2. `seed_punta_cala.sql` (datos de Punta Cala: mesas, combinaciones, horarios; si es otro local, cámbialo)
   3. `app/db/002_app.sql`
   4. `app/db/003_layout.sql` (posición de las mesas en el plano)
   5. `app/db/004_features.sql` (estadísticas, lista de espera, recordatorios por SMS/WhatsApp)
3. Comprueba en *Table Editor* que existen `venues` (1 fila), `tables` (48), `table_combos` (16), `venue_schedules` (3) y `staff_members` (vacía).
4. Cadena de conexión: *Project Settings → Database → Connection string*. Para Vercel usa la del **pooler** (puerto 6543, modo transacción) y añade `?sslmode=require`. Ejemplo: `postgresql://postgres.xxxx:CONTRASEÑA@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require`.

## 2. Personal y PIN

Desde tu ordenador (necesita Node 22 y `npm install` en `app/`):

```bash
cd app
export DATABASE_URL='postgresql://...?sslmode=require'
export PIN_OWNER=482910 PIN_MANAGER=736154 PIN_HOST=5821      # elige los tuyos
node scripts/seed-staff.mjs
node scripts/staff.mjs list
```

Reglas: dueño y encargado, PIN de **6 a 8 cifras**; anfitrión y personal, de 4 a 8. Cinco intentos fallidos bloquean a esa persona 5 minutos.
Más adelante: `node scripts/staff.mjs add "Nombre" host 4829`, `pin "Nombre" 481920`, `off "Nombre"`, `on "Nombre"`.

## 3. Aplicación (Vercel)

1. *Add New → Project*, importa el repositorio. **Root Directory: `app`**. Framework: Next.js.
2. Región de las funciones: la más cercana a la base de datos (Fráncfort / París).
3. Variables de entorno (*Settings → Environment Variables*):

| variable | valor |
| --- | --- |
| `DATABASE_URL` | la cadena del pooler del punto 1 |
| `DB_POOL_MAX` | `3` (funciones serverless: pocas conexiones por instancia) |
| `SESSION_SECRET` | 32+ caracteres aleatorios: `openssl rand -hex 32` |
| `BASE_URL` | `https://tu-dominio` (sin barra final) |
| `DEFAULT_VENUE_SLUG` | `punta-cala` |
| `RESEND_API_KEY` | clave de Resend (punto 4) |
| `MAIL_FROM` | `Punta Cala <reservas@tu-dominio>` (dominio verificado en Resend) |
| `CRON_SECRET` | 32+ caracteres aleatorios (protege las tareas programadas) |
| `LEGAL_NAME`, `LEGAL_TAX_ID`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` | datos del titular |
| `RETENTION_MONTHS` | `24` (meses sin actividad antes de anonimizar a un cliente) |
| `NOTIFY_CHANNELS` | canales de aviso por orden de preferencia: `email` (por defecto), o p. ej. `whatsapp,sms,email` (punto 4b) |

4. *Deploy*. Después, *Settings → Domains*: añade tu dominio y sigue las instrucciones de DNS.

## 4. Email (Resend)

1. Crea cuenta, *Domains → Add domain* con tu dominio, y añade en tu DNS los registros que indica (SPF, DKIM; añade también DMARC).
2. Espera a que el dominio salga *Verified*. Crea una *API key* y pégala en Vercel.
3. Prueba: haz una reserva con tu propio email y comprueba que llega (también en spam). Esta comprobación no se ha podido hacer en local.

## 4b. SMS y WhatsApp (Twilio, opcional)

Sin esto la aplicación solo envía email. Con Twilio, cada aviso (recordatorio 24 h, mesa liberada de la lista de espera y, si el cliente no dejó email, la confirmación) sale **por el primer canal que el cliente pueda recibir**, según `NOTIFY_CHANNELS`. Nunca se manda el mismo aviso por dos canales.

1. Cuenta en Twilio (región UE si la ofrece). Variables: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`.
2. **SMS**: un *Messaging Service* con remitente (`TWILIO_MESSAGING_SERVICE_SID`) o un número (`TWILIO_SMS_FROM`). En España el remitente por nombre («PuntaCala») exige registro previo; con número propio funciona antes. Coste aproximado por SMS: unos céntimos; revisa la tarifa vigente.
3. **WhatsApp**: número de WhatsApp Business verificado en Twilio (`TWILIO_WHATSAPP_FROM`) y plantillas aprobadas por Meta (las que se mandan fuera de la ventana de 24 h, que son todas las nuestras). Crea una plantilla por mensaje en *Content Template Builder* y guarda su identificador (`HX…`) en `TWILIO_WA_CONFIRMED`, `TWILIO_WA_REQUEST`, `TWILIO_WA_REMINDER`, `TWILIO_WA_WAITLIST` (o con sufijo de idioma: `TWILIO_WA_REMINDER_EN`). Variables que recibe cada plantilla: `{{1}}` local, `{{2}}` fecha, `{{3}}` hora, `{{4}}` personas, `{{5}}` enlace. La aprobación de Meta puede tardar de horas a días.
4. Sin plantillas aprobadas, WhatsApp **fallará** salvo dentro del modo de pruebas de Twilio: `/api/health` (con `CRON_SECRET`) avisa de ello. Mientras tanto usa `NOTIFY_CHANNELS=sms,email`.
5. Consentimiento: son avisos de servicio sobre una reserva que el propio cliente hace con su teléfono; no son publicidad. Aun así, el aviso de privacidad (`/privacidad`) debe mencionar a Twilio como encargado del tratamiento y firmar su DPA.
6. Prueba antes de abrir: reserva con tu propio móvil para dentro de 2 días y, al día siguiente, comprueba que llega el recordatorio.

## 5. Tareas programadas (recordatorios y retención de datos)

La ruta `/api/jobs/tick` envía los emails pendientes, genera el recordatorio de 24 horas y anonimiza clientes antiguos. Debe llamarse **cada 5 minutos**.

- **Vercel Pro:** cambia `app/vercel.json` a `*/5 * * * *`; Vercel envía solo la cabecera `Authorization: Bearer $CRON_SECRET`.
- **Vercel Hobby (gratis):** solo permite una vez al día (así está ahora). Para cada 5 minutos usa el flujo de GitHub incluido (`.github/workflows/tick.yml`): en el repositorio, *Settings → Secrets and variables → Actions*, crea `APP_URL` y `CRON_SECRET`.
- **Vercel Hobby** (gratis) solo permite tareas diarias. Alternativas gratuitas: GitHub Actions o cron-job.org llamando a

```bash
curl -fsS -X POST https://tu-dominio/api/jobs/tick -H "Authorization: Bearer $CRON_SECRET"
```

Ejemplo de GitHub Actions (`.github/workflows/tick.yml`):

```yaml
on: { schedule: [{ cron: '*/5 * * * *' }] }
jobs: { tick: { runs-on: ubuntu-latest, steps: [{ run: 'curl -fsS -X POST ${{ secrets.APP_URL }}/api/jobs/tick -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}"' }] } }
```

## 6. Copias de seguridad

- El plan gratuito de Supabase **no** incluye copias diarias. Programa una copia semanal (mínimo) con `pg_dump` desde tu ordenador o un servidor:

```bash
pg_dump "postgresql://...:5432/postgres?sslmode=require" --no-owner -Fc -f farito-$(date +%F).dump
```

- Guarda las copias fuera de Supabase y **prueba restaurar** una vez al mes en una base vacía.
- Con un plan de pago, activa las copias diarias y, si quieres, recuperación a un punto en el tiempo.

## 7. Vigilancia

- Alta en un servicio de monitorización (UptimeRobot, Better Stack…) apuntando a `https://tu-dominio/api/health` cada 5 minutos: debe responder 200 con `"ok":true`.
- Revisión detallada (la haces tú o un script): `curl -s https://tu-dominio/api/health -H "Authorization: Bearer $CRON_SECRET"`. Muestra `warnings` (configuración que falta), `emailsStuck` (emails sin enviar desde hace más de 15 minutos) y `emailsFailed`. Debe tener `warnings: []` y ambos contadores a 0 (cuentan los mensajes de todos los canales, no solo email).
- Errores de la aplicación: *Vercel → Logs*.

## 8. Comprobaciones tras desplegar

1. `https://tu-dominio/api/health` → `{"ok":true,"db":true,...}`.
2. Health con el secreto → `warnings` vacío.
3. `https://tu-dominio/` redirige a la página del local; reserva de prueba en los 4 idiomas; llega el email; el enlace del email abre la reserva; cancela.
4. `/entrar`: entra con cada persona; PIN erróneo muestra el mensaje; cinco fallos bloquean.
5. Agenda: aparece la reserva de prueba; Sentar / Terminar; Nueva reserva a las 16:20; Gestión: cerrar una fecha y comprobar que desaparece del calendario de reservas; quitarla.
6. `/privacidad` muestra los datos del titular sin el aviso rojo.
7. Cabeceras de seguridad: `curl -sI https://tu-dominio/entrar` muestra `X-Frame-Options: DENY`.
8. Borra la reserva de prueba (anónimiza al cliente de prueba) y deja la agenda limpia.

## 9. Actualizar la aplicación

- **Código:** push a la rama principal; Vercel despliega solo. Si cambió `schema.sql` o `app/db/*.sql`, aplica ese cambio en Supabase **antes** de desplegar (haz copia primero).
- **Datos del local** (horarios de temporada, mesas): ver `GUIA-PERSONAL.md`, sección "Cambios que aún se hacen con SQL".
- **Rotar `SESSION_SECRET`:** cierra todas las sesiones (todo el personal tendrá que volver a entrar).

## 10. Si algo falla

| síntoma | qué mirar |
| --- | --- |
| Nadie puede reservar, error al buscar horas | `/api/health` (¿db false?), cadena de conexión, pausa del proyecto Supabase (el plan gratuito pausa tras una semana sin uso) |
| No llegan emails | `RESEND_API_KEY`, dominio verificado, `emailsStuck` en el health detallado, tarea programada funcionando |
| El personal no puede entrar | PIN bloqueado: `node scripts/staff.mjs list` y `pin "Nombre" NUEVOPIN` (desbloquea) |
| Reservas en horas incorrectas | zona horaria del local en la tabla `venues` (debe ser `Europe/Madrid`) |
| Plan B durante el servicio | imprimir la agenda del día (botón *Imprimir*) la tarde anterior y llevar libreta |
