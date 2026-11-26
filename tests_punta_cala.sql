-- Tests on the real Punta Cala layout. Run after schema.sql and seed_punta_cala.sql.
\set ON_ERROR_STOP 0
\set V '''00000000-0000-0000-0000-00000000c002'''
\echo '== capacity sanity: base seats per zone (should be Paseo 26, Terraza 36, Salón 44 per the plans)'
select z.name, sum(t.seats_max) as seats from tables t join zones z on z.id=t.zone_id group by z.name order by z.name;


create or replace function pg_test_book(p_start timestamptz, p_party int, p_zone text, p_who text) returns text language plpgsql as $$
declare v_id uuid; res text;
begin
  v_id := create_reservation('00000000-0000-0000-0000-00000000c002', p_start, p_party::smallint, p_who,
                           (p_who || '@x.com')::citext, null, 'es', null, 'web', null, null, false,
                           (select z.id from zones z where z.name = p_zone));
  select string_agg(t.name, '+' order by t.name) into res
    from reservation_tables rt join tables t on t.id = rt.table_id where rt.reservation_id = v_id;
  return res;
end $$;

\echo '== T1 party of 2, Terraza: a single 2-seat table'
select pg_test_book('2027-01-16 14:00+01', 2, 'Terraza', 'T1') as tables;
\echo '== T2 party of 4, Terraza: a single 4-seat table'
select pg_test_book('2027-01-16 14:00+01', 4, 'Terraza', 'T2') as tables;
\echo '== T3 party of 6, Salón: combo S1 (2 modules)'
select pg_test_book('2027-01-16 14:00+01', 6, 'Salón', 'T3') as tables;
\echo '== T4 party of 8, Salón: combo S4 (3 modules)'
select pg_test_book('2027-01-16 14:00+01', 8, 'Salón', 'T4') as tables;
\echo '== T5 party of 10, Salón: combo S8 (4 modules)'
select pg_test_book('2027-01-16 14:00+01', 10, 'Salón', 'T5') as tables;
\echo '== T6 party of 11 = large party: accepted as a REQUEST (pending, no table, follow-up due in 24 h); 41 refused'
select pg_test_book('2027-01-16 14:00+01', 11, 'Salón', 'T6') as tables_assigned;
select r.status, r.needs_followup, r.party_size, (select count(*) from reservation_tables rt where rt.reservation_id = r.id) as table_rows,
       (r.followup_due_at - r.created_at) as due_in
  from reservations r join guests g on g.id = r.guest_id where g.name = 'T6';
select pg_test_book('2027-01-16 14:00+01', 41, 'Salón', 'T6b');

\echo '== T7 couples fill Salón: modules of S1,S4,S8 (taken above) must not be reused'
do $$
declare i int := 0; used text := ''; r text;
begin
  loop
    begin
      r := pg_test_book('2027-01-16 14:00+01', 2, 'Salón', 'C' || i);
      used := used || r || ' ';
      i := i + 1;
    exception when others then raise notice 'stopped at couple %: %', i + 1, sqlerrm; exit; end;
  end loop;
  raise notice 'couples seated: %  tables used: %', i, used;
end $$;
select count(*) as overlapping_active_rows_on_same_table from reservation_tables a join reservation_tables b
  on a.table_id = b.table_id and a.reservation_id < b.reservation_id and a.active and b.active and a.during && b.during;

\echo '== T8 Paseo, party of 4, 15:00: 5 combos (B1-B4, A2) fit, the 6th is refused'
do $$
declare i int; ok int := 0; z uuid := (select id from zones where name='Paseo marítimo');
begin
  for i in 1..6 loop
    begin
      perform create_reservation('00000000-0000-0000-0000-00000000c002','2027-01-17 15:00+01',4::smallint,'P'||i,('p'||i||'@x.com')::citext,null,'es',null,'web',null,null,false,z);
      ok := ok + 1;
    exception when others then raise notice 'booking % refused: %', i, sqlerrm; end;
  end loop;
  raise notice 'parties of 4 seated on Paseo: %', ok;
end $$;

\echo '== T9 weather: close Paseo for 2027-01-23 -> no Paseo slots, Terraza still has slots'
insert into venue_closures(org_id,venue_id,zone_id,date_from,date_to,reason)
 values ('00000000-0000-0000-0000-00000000c001','00000000-0000-0000-0000-00000000c002',(select id from zones where name='Paseo marítimo'),'2027-01-23','2027-01-23','viento de levante');
select (select count(*) from available_slots(:V,'2027-01-23',2::smallint,(select id from zones where name='Paseo marítimo'))) as paseo_slots,
       (select count(*) from available_slots(:V,'2027-01-23',2::smallint,(select id from zones where name='Terraza'))) as terraza_slots;
select create_reservation(:V,'2027-01-23 14:00+01',2::smallint,'W','w@x.com',null,'es',null,'web',null,null,false,(select id from zones where name='Paseo marítimo'));

\echo '== T10 slots on an empty day, any zone, party of 8 (only S4 and S8 can host) : winter Sunday: 13:30-16:20 every 10 min = 18'
select count(*) as slots from available_slots(:V,'2027-01-24',8::smallint);


\echo '== T12 calendar: slots per date for a couple (online grid every 10 min: lunch 13:30-16:20 = 18 slots, dinner 20:30-22:50 = 15; winter Fri-Sun lunch 18, summer 33, Christmas 18)'
update venues set horizon_days = 365 where id = :V;
select d::date as day, to_char(d, 'Dy') as dow,
       (select s.name from venue_schedules s where s.id = schedule_for(:V, d::date)) as schedule,
       (select count(*) from available_slots(:V, d::date, 2::smallint)) as slots
  from unnest(array['2026-12-20','2026-12-21','2026-12-22','2026-12-23','2027-01-10','2027-01-11','2027-01-15',
                    '2027-06-20','2027-06-22','2027-06-23','2027-09-12','2027-09-13','2027-09-18']::date[]) d order by 1;
\echo '   expected: 12-20 Sun Invierno 18 | 12-21 Mon Navidad 0 | 12-22 Tue Navidad 0 | 12-23 Wed Navidad 18 | 01-10 Sun Navidad 18 | 01-11 Mon Invierno 0 | 01-15 Fri Invierno 18'
\echo '             06-20 Sun Invierno 18 | 06-22 Tue Verano 0 | 06-23 Wed Verano 33 | 09-12 Sun Verano 33 | 09-13 Mon Invierno 0 | 09-18 Sat Invierno 18'

\echo '== T13 manual one-off exception (priority 100): open Tue 2027-01-12 for lunch; Wed 2027-01-13 is covered by the same schedule with no Wed shift, so it is closed'
with sc as (insert into venue_schedules(org_id,venue_id,name,priority,recurring_yearly,from_date,to_date)
            values ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000c002', 'Semana Blanca (prueba)', 100, false, '2027-01-12', '2027-01-13') returning id)
insert into service_shifts(org_id,venue_id,schedule_id,name,weekdays,first_seating,last_seating)
select '00000000-0000-0000-0000-00000000c001','00000000-0000-0000-0000-00000000c002', id, 'Comida', '{2}', '13:30', '15:00' from sc;
select d::date as day, to_char(d,'Dy') as dow, (select count(*) from available_slots(:V, d::date, 2::smallint)) as slots
  from unnest(array['2027-01-12','2027-01-13','2027-01-14']::date[]) d order by 1;

\echo '== T14 manual closure of a whole date (Fri 2027-01-15) and of one shift (summer dinner on 2027-06-23)'
insert into venue_closures(org_id,venue_id,date_from,date_to,reason) values ('00000000-0000-0000-0000-00000000c001','00000000-0000-0000-0000-00000000c002','2027-01-15','2027-01-15','cerrado por Carnaval (prueba)');
insert into venue_closures(org_id,venue_id,shift_id,date_from,date_to,reason)
 select '00000000-0000-0000-0000-00000000c001','00000000-0000-0000-0000-00000000c002', id, '2027-06-23','2027-06-23','evento privado' from service_shifts where name='Cena';
select (select count(*) from available_slots(:V,'2027-01-15',2::smallint)) as fri_closed_slots,
       (select count(*) from available_slots(:V,'2027-06-23',2::smallint)) as summer_wed_without_dinner;
select pg_test_book('2027-01-15 14:00+01', 2, 'Terraza', 'Closed');

\echo '== T15 Christmas Wednesday can be booked even though winter has no Wednesday'
select pg_test_book('2026-12-23 14:00+01', 2, 'Terraza', 'Navidad') as tables;

\echo '== T16 large party gets the service times even when tables are full (staff will confirm)'
select count(*) as slots_for_party_of_14 from available_slots(:V,'2027-01-24',14::smallint);

\echo '== T17 partial combos (owner: yes): four parties of 4 in Salón at the same time use 2-module pairs of S4 and S8, then S1 and S6 (squeezed to 6)'
select pg_test_book('2027-01-30 14:00+01', 4, 'Salón', 'Q1') as q1,
       pg_test_book('2027-01-30 14:00+01', 4, 'Salón', 'Q2') as q2,
       pg_test_book('2027-01-30 14:00+01', 4, 'Salón', 'Q3') as q3,
       pg_test_book('2027-01-30 14:00+01', 4, 'Salón', 'Q4') as q4;
\echo '   after S4 a+b is taken, S4 b+c must be unavailable (shares S4-b), and the lone S4-c module can still seat a couple'
select pg_test_book('2027-01-30 14:00+01', 2, 'Salón', 'Q5') as couple;

\echo '== T18 last seating: online 16:20 is offered (last slot), 16:15 is off the 10-min grid, 16:30 is outside service; staff may enter any minute (16:15) but not after 16:20'
select pg_test_book('2027-02-06 16:20+01', 2, 'Terraza', 'G1') as online_1620;
select create_reservation(:V,'2027-02-06 16:15+01',2::smallint,'G2','g2@x.com',null,'es',null,'web');
select create_reservation(:V,'2027-02-06 16:15+01',2::smallint,'G3','g3@x.com',null,'es','sin gluten','staff',null,null,false,null,'cliente habitual, mesa tranquila') is not null as staff_1615;
select create_reservation(:V,'2027-02-06 16:30+01',2::smallint,'G4','g4@x.com',null,'es',null,'staff');

\echo '== T19 staff books exact tables with comments; an occupied or blocked table is refused'
select create_reservation(:V,'2027-02-06 14:00+01',3::smallint,'Staff1','s1@x.com','+34600111222','es','cumpleaños, traer tarta','phone',null,null,false,null,'avisar a cocina',
        array[(select id from tables where name='A1'), (select id from tables where name='A3')]) is not null as booked;
select r.notes, r.staff_notes, r.source, (select string_agg(t.name,'+' order by t.name) from reservation_tables rt join tables t on t.id=rt.table_id where rt.reservation_id=r.id) as tables
  from reservations r join guests g on g.id=r.guest_id where g.name='Staff1';
select create_reservation(:V,'2027-02-06 14:30+01',2::smallint,'Staff2','s2@x.com',null,'es',null,'phone',null,null,false,null,null,array[(select id from tables where name='A1')]);

\echo '== T20 block tables: all six 4-seat Terraza tables for the afternoon -> a party of 4 in Terraza gets no table; online and staff both respect it'
select block_tables(:V, (select array_agg(id) from tables where name in ('P1','P3','P5','V1','V3','V5')), '2027-02-13 12:00+01', '2027-02-13 18:00+01', 'toldos rotos', null) as overlapping_reservations;
select pg_test_book('2027-02-13 14:00+01', 4, 'Terraza', 'B1');
select create_reservation(:V,'2027-02-13 14:00+01',4::smallint,'B2','b2@x.com',null,'es',null,'staff',null,null,false,null,null,array[(select id from tables where name='P1')]);
select pg_test_book('2027-02-13 14:00+01', 2, 'Terraza', 'B3') as couple_still_fits;

\echo '== T21 blocking a table that already has a booking: refused unless forced; forced returns how many bookings are affected'
select block_tables(:V, array[(select id from tables where name='P2')], '2027-01-16 13:00+01', '2027-01-16 17:00+01', 'prueba');
select block_tables(:V, array[(select id from tables where name='P2')], '2027-01-16 13:00+01', '2027-01-16 17:00+01', 'prueba', null, true) as affected_reservations;

\echo '== T22 closure_conflicts before closing Terraza on 2027-01-16: what would be affected'
select guest_name, party_size, tables from closure_conflicts(:V,'2027-01-16','2027-01-16',(select id from zones where name='Terraza')) order by guest_name;

\echo '== T23 open_dates: open Tuesday 2027-02-09 with one call, then a staff booking at 16:20 works'
select open_dates(:V,'Apertura especial (prueba)','2027-02-09','2027-02-09','[{"name":"Comida","weekdays":[2],"first":"13:30","last":"16:20"}]') is not null as created;
select count(*) as tuesday_slots_expect_18 from available_slots(:V,'2027-02-09',2::smallint);
select create_reservation(:V,'2027-02-09 16:20+01',2::smallint,'Tue','tue@x.com',null,'es',null,'staff') is not null as staff_1620_on_special_day;

\echo '== T24 large-party request (T6, 11 people) gets tables assigned by staff and is confirmed'
select assign_tables((select r.id from reservations r join guests g on g.id=r.guest_id where g.name='T6'), (select array_agg(id) from tables where name in ('V1','V2','V3','V4','V5','V6')));   -- Salón was full at that hour; staff move the 11 people to Ventana
select r.status, r.needs_followup, (select count(*) from reservation_tables rt where rt.reservation_id=r.id and rt.active) as tables from reservations r join guests g on g.id=r.guest_id where g.name='T6';

\echo '== T25 audit trail: manual changes are logged'
select entity, action, count(*) from audit_log where entity in ('table_blocks','venue_closures','venue_schedules','reservations') group by 1,2 order by 1,2;
