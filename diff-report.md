# Diff report: lo construido frente a lo planeado

Fecha: 2026-11-26. No hay un producto original con el que comparar pantalla a pantalla (no hay cuenta en ninguna de las siete herramientas, y el diseño es propio), así que este informe compara **lo construido con el plan**: `recon.md` (funciones y flujos), `features.csv` (114 filas) y `architecture.md`.

## 1. Cobertura de funciones (`features.csv`)

| prioridad | total | hechas | parciales | sin hacer |
| --- | --- | --- | --- | --- |
| must | 28 | 16 | 4 | 8 |
| should | 43 | 11 | 2 | 30 |
| could | 38 | 0 | 1 | 37 |
| skip (fuera de alcance) | 5 | n/a | n/a | n/a |

Total: 114 filas. Este cierre añadió 6 filas operativas (privacidad, retención, salud, pausa, agenda imprimible, gestión del personal) y dejó el historial con autor como hecho.

Lo importante: la **mitad de las "must" que faltan son del POS** (pedido, comandero, cocina, ticket, pagos, analítica de ventas) y de la **carta digital** (3 filas). Todo el módulo de **reservas** que se acordó como primera fase está hecho y probado.

### Las 8 "must" sin hacer

| función | por qué falta | siguiente paso |
| --- | --- | --- |
| Modificadores y extras de la carta | los necesita el POS y el pedido, no la carta de consulta | con el POS |
| POS, comandero, cocina (KDS), tickets | fase 2 acordada con el dueño | decidir tras 30 días de uso de reservas; trae obligaciones fiscales (Verifactu) |
| Analítica de ventas | depende del POS | para reservas: informe de comensales y no-shows (ver abajo) |
| Pagos (Stripe) | decisión: sin depósitos ni cobros | ninguno |
| Facturación de la suscripción del SaaS | solo se necesita al vender a otros restaurantes | fase de comercialización |

## 2. Cobertura de pantallas y flujos (`recon.md`)

| ID | estado |
| --- | --- |
| S01 a S03, S05 (cliente) | hechas, 4 idiomas |
| S11 a S14 (personal) | hechas |
| Solicitudes, Gestión | hechas (no estaban en el recon: salieron del dueño) |
| S40, S41 | solo lectura |
| S04 (depósito) | descartada por decisión |
| S06, S23 (carta) | hechas (sin fotos) |
| S10, S15 (lista de espera) | hechas |
| S22 (estadísticas de reservas) | hecha; S24, S25 (clientes) pendientes |
| S39, S42, S43, S44 (web propia, facturación, alta, multi-local) | pendiente, solo al vender |

Flujos: F01 (cliente reserva) y F02 (día de servicio) completos; F06 (alta del local) solo por SQL y guía; F10 (recuperar clientes) sin hacer; F03, F04, F05, F07, F08, F09 fuera de alcance (POS, pedidos, stock, turnos de personal, APPCC).

## 3. Desvíos respecto al plan (y por qué)

| plan | realidad | motivo |
| --- | --- | --- |
| Supabase Auth con enlace por email para el personal | PIN: 4 a 8 cifras, 6+ para dueño y encargado | PIN es lo que el equipo usa en la tablet de la entrada; enlace por email queda para vender a otros locales |
| RLS como barrera principal | permisos por rol en la API; RLS escrito y probado pero no es la barrera | la app usa un solo rol de base de datos |
| Una mesa o una combinación | además combinaciones parciales (2 de 3 módulos) | pregunta del dueño (S4 y S8) |
| Depósitos | ninguno | decisión del dueño |
| Zonas cerradas por fecha | también por turno y por horas (bloqueo de mesas) | clima del chiringuito |
| Historial sin autor | **resuelto**: cada cambio manual guarda quién lo hizo (probado) | |
| Retención de datos | **añadida**: anonimiza clientes sin actividad en 24 meses | RGPD |
| Aviso de privacidad | **añadido** `/privacidad` en 4 idiomas, datos del titular por configuración | RGPD |
| Vigilancia | **añadida** `/api/health` y alertas de emails atascados | operación |
| Local en pausa | **añadido** aviso a clientes y agenda visible para el personal | operación |

## 4. Brechas que importan para operar

1. **No hay pantalla para editar mesas, turnos o temporadas fijas.** Se cambian con SQL (guía incluida). Aceptable para un solo local; hay que resolverlo antes de vender a otros.
2. ~~Sin estadísticas~~ **Resuelto**: pantalla de estadísticas con no-shows, desgloses y CSV.
3. ~~Sin recordatorio por WhatsApp o SMS~~ **Construido**, pero sin probar con Twilio real (faltan claves y, para WhatsApp, plantillas aprobadas por Meta).
4. ~~Sin lista de espera~~ **Resuelto**.
5. **Sin clientes habituales a la vista** (CRM): el dato está, la pantalla no.
6. **Emails, SMS y WhatsApp sin probar con un proveedor real**, y sin prueba con móviles reales al sol.

## 5. Calidad (resumen, detalle en `test-plan.md` y `bugs.md`)

Pruebas de extremo a extremo con navegador real, carreras de reservas simultáneas, cambios de hora, seguridad, accesibilidad y diseño: todas en verde tras corregir 12 fallos reales (BUG-001 a BUG-012). Quedan abiertos solo los riesgos documentados.

## 6. Orden recomendado a partir de aquí

1. Abrir el local con la app en paralelo a la libreta durante dos semanas (`LAUNCH-CHECKLIST.md`).
2. Con lo aprendido, elegir entre: (a) recordatorio por WhatsApp/SMS, (b) estadísticas de no-shows y comensales, (c) carta digital, (d) lista de espera.
3. Antes de vender a otros: login seguro por email, pantalla de ajustes, alta de locales y facturación de la suscripción.
