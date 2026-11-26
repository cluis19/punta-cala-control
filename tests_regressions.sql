-- Regression tests for bugs found by replica-test (see bugs.md). Run after schema.sql + seed_punta_cala.sql.
\set ON_ERROR_STOP 0
\set V '''00000000-0000-0000-0000-00000000c002'''
\echo '== BUG-002 an online guest cannot double-book the same time under the same name (2nd call must raise duplicate_booking)'
select create_reservation(:V,'2027-01-16 14:00+01',2::smallint,'Doble Reserva','doble@x.com',null,'es',null,'web') is not null as first_ok;
select create_reservation(:V,'2027-01-16 14:00+01',2::smallint,'Doble Reserva','doble@x.com',null,'es',null,'web');
\echo '   staff can still seat the same person twice on purpose (two tables), and a different name at the same time is fine'
select create_reservation(:V,'2027-01-16 14:00+01',2::smallint,'Doble Reserva','doble@x.com',null,'es',null,'staff') is not null as staff_ok;
select create_reservation(:V,'2027-01-16 14:00+01',2::smallint,'Otra Persona','doble@x.com',null,'es',null,'web') is not null as other_name_ok;

\echo '== BUG-007 two people sharing one phone keep their own names'
select create_reservation(:V,'2027-01-16 15:00+01',2::smallint,'Ana Compartida',null,'+34611555000','es',null,'web') is not null;
select create_reservation(:V,'2027-01-16 15:10+01',2::smallint,'Pedro Compartido',null,'+34611555000','es',null,'web') is not null;
select r.guest_name, g.name as guest_row_name from reservations r join guests g on g.id = r.guest_id where g.phone = '+34611555000' order by r.start_at;

\echo '== BUG-001 idempotency: the same key returns the same booking (parallel case is covered by the e2e suite)'
select create_reservation(:V,'2027-01-16 15:20+01',2::smallint,'Idem','idem@x.com',null,'es',null,'web','k-1') = create_reservation(:V,'2027-01-16 15:20+01',2::smallint,'Idem','idem@x.com',null,'es',null,'web','k-1') as same_booking;

\echo '== RGPD anonymize_guest also clears the name on every booking of that guest'
select anonymize_guest((select id from guests where phone = '+34611555000'));
select r.guest_name, r.notes from reservations r join guests g on g.id = r.guest_id where g.anonymized_at is not null;
select count(*) as names_still_visible from reservations r join guests g on g.id = r.guest_id where g.anonymized_at is not null and r.guest_name <> 'Anonymised';

\echo '== RGPD retention: purge_old_guests anonymises guests with no activity for N months and keeps recent ones (needs app/db/002_app.sql)'
insert into guests (org_id, name, email, created_at) select org_id, 'Antiguo Cliente', 'antiguo@x.com', now() - interval '40 months' from venues where slug = 'punta-cala';
insert into guests (org_id, name, email, created_at) select org_id, 'Cliente Reciente', 'reciente@x.com', now() - interval '3 months' from venues where slug = 'punta-cala';
select purge_old_guests(24) as anonymised;
select name, email, anonymized_at is not null as is_anonymised from guests where email is not null or name in ('Anonymised', 'Cliente Reciente') order by created_at limit 6;

\echo '== reminders: queued for a booking made well in advance, NOT for one made today (needs app/db/002_app.sql)'
with g as (insert into guests (org_id, name, email) select org_id, 'Recordatorio', 'rec@x.com' from venues where slug = 'punta-cala' returning id, org_id)
insert into reservations (org_id, venue_id, guest_id, guest_name, start_at, end_at, party_size, status, created_at)
select g.org_id, '00000000-0000-0000-0000-00000000c002', g.id, 'Recordatorio', now() + interval '10 hours', now() + interval '11.5 hours', 2, 'confirmed', now() - interval '3 days' from g;
with g as (insert into guests (org_id, name, email) select org_id, 'Mismo Dia', 'hoy@x.com' from venues where slug = 'punta-cala' returning id, org_id)
insert into reservations (org_id, venue_id, guest_id, guest_name, start_at, end_at, party_size, status, created_at)
select g.org_id, '00000000-0000-0000-0000-00000000c002', g.id, 'Mismo Dia', now() + interval '8 hours', now() + interval '9.5 hours', 2, 'confirmed', now() from g;
select queue_reminders() as queued;
select m.to_address from messages m where m.template = 'reminder_24h' order by 1;
