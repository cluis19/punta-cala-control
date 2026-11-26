# Lista de lanzamiento: Punta Cala

Marca cada punto. Nada de lo que está sin marcar debe quedar abierto el día que se abra al público.

## 1. Decisiones del dueño (confirmar con el local)

- [ ] Horario real de entrada: comida 13:30–16:20, cena 20:30–22:50 (cocina cierra 23:00). Invierno vie–dom, verano mié–dom, Navidad mié–dom.
- [x] Mesa S8: 4 mesas de 2 y caben 10 con las cabeceras (confirmado por el dueño, cargado como 4 módulos). Pendiente solo: ¿se pueden juntar 3 de las 4 para un grupo de 5–6? (cargado que sí)
- [x] Mesa A2 (Paseo): 2 mesas de 2 = 4 plazas (confirmado)
- [x] Mesas 4ª línea del Salón: los nombres S13–S16 solo son una guía (confirmado)
- [ ] Estancia de 90 minutos; cancelación online hasta 2 horas antes; reservas hasta 90 días antes.
- [ ] ¿Qué mesas se guardan siempre para quien llega sin reserva? (hoy todas se pueden reservar online)
- [ ] Idiomas de cara al cliente: español, inglés, francés, alemán.
- [ ] **Teléfono del local** cargado (se muestra en la web y en el aviso de reservas pausadas): `update venues set phone = '+34XXXXXXXXX' where slug = 'punta-cala';`

## 2. Marca y dominio

- [ ] Nombre definitivo (provisional: Farito, sin el artículo "El"); búsqueda en OEPM antes de registrar.
- [ ] Dominio comprado y apuntando a Vercel; `BASE_URL` con ese dominio.
- [ ] Marca de color y logotipo (ahora el azul es provisional).

## 3. Legal y privacidad (revisar con una gestoría o asesor)

- [ ] `LEGAL_NAME`, `LEGAL_TAX_ID`, `LEGAL_ADDRESS`, `LEGAL_EMAIL` configurados; `/privacidad` sin aviso rojo.
- [ ] Texto de `/privacidad` revisado por un asesor (es un borrador general).
- [ ] Plazo de conservación decidido (`RETENTION_MONTHS`, ahora 24).
- [ ] Registro de actividades de tratamiento y contrato de encargado con Supabase, Vercel y Resend (aceptar sus DPA).
- [ ] Cómo atenderéis un derecho de supresión: un cliente pide borrar sus datos → ejecutar `select anonymize_guest('<id del cliente>')`.

## 4. Técnico

- [ ] Despliegue hecho según `DEPLOY.md` (Supabase UE, Vercel, Resend con dominio verificado).
- [ ] `/api/health` con el secreto: `warnings` vacío, `emailsStuck` y `emailsFailed` a 0.
- [ ] Tarea de 5 minutos funcionando (recordatorios llegan; comprobar con una reserva para mañana).
- [ ] Copia de seguridad programada y **restauración probada**.
- [ ] Monitorización de `/api/health` con aviso al móvil del dueño.
- [ ] PIN de desarrollo cambiados (los de la guía de pruebas no se usan nunca en producción).
- [ ] Repositorio privado con la rama principal protegida; `.env` fuera del repositorio.

## 5. Personas

- [ ] Todo el personal tiene usuario y PIN propios (dueño/encargado 6+ cifras); se explica no compartirlo.
- [ ] Formación de 20 minutos con `GUIA-PERSONAL.md` impresa junto a la tablet.
- [ ] Una persona responsable de la bandeja *Solicitudes* y de contactar en menos de 24 horas.
- [ ] Alguien que sepa ejecutar SQL o el script `staff.mjs` (o un contacto técnico) para cambios de mesas y horarios.

## 6. Prueba antes de abrir

- [ ] Reservas de prueba en móvil real (iOS y Android) en los 4 idiomas, con sol, dentro y fuera del local.
- [ ] Reserva de grupo grande → solicitud → llamada → mesas → confirmada.
- [ ] Cierre de una zona por viento y comprobar qué ve el cliente.
- [ ] Apertura de unas fechas especiales y comprobar el calendario del cliente.
- [ ] Agenda impresa del día siguiente (plan B) y simulacro: una hora sin internet.
- [ ] Lector de pantalla (VoiceOver / TalkBack) en las pantallas del cliente.

## 7. Plan de los primeros 30 días

1. **Semana 1, en paralelo:** se reserva en la app **y** se sigue con la libreta. Cada noche se comparan.
2. **Semana 2:** la app manda; la libreta solo de respaldo.
3. Medir: reservas por canal, no-shows antes y después, tiempo medio por reserva telefónica, solicitudes de grupo contestadas en menos de 24 h.
4. Apuntar cada queja o fallo en un documento compartido; revisarlo cada semana.
5. A los 30 días: decidir qué sigue (menú digital, lista de espera, edición de horarios en pantalla, recordatorio por WhatsApp o SMS).

## 8. Plan de marcha atrás

Si la aplicación falla durante el servicio: agenda impresa y libreta; avisar a quien administre. Si hay que apagarla del todo: en la web pública, pausa el local con `update venues set status = 'paused' where slug = 'punta-cala';` (deja de aceptar reservas online; el personal sigue viendo la agenda) y publica un aviso con el teléfono.
