-- Generic engine tests (fictitious venues: one with a UTC-4 zone, one Madrid for DST). Run after schema.sql.
\set ON_ERROR_STOP 0
insert into organizations(id,name,country) values ('00000000-0000-0000-0000-0000000000a1','Test Org','DO');
insert into venues(id,org_id,name,slug,country,timezone,currency,min_notice_min,horizon_days)
 values ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a1','Punta Cana Test','pc-test','DO','America/Santo_Domingo','DOP',0,365);
insert into venues(id,org_id,name,slug,country,timezone,currency,min_notice_min,horizon_days)
 values ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000a1','Madrid Test','mad-test','ES','Europe/Madrid','EUR',0,365);
insert into tables(org_id,venue_id,name,seats_max) select '00000000-0000-0000-0000-0000000000a1', v, n, s from (values ('00000000-0000-0000-0000-0000000000b1'::uuid,'T1',2),('00000000-0000-0000-0000-0000000000b1','T2',4),('00000000-0000-0000-0000-0000000000b1','T3',4),('00000000-0000-0000-0000-0000000000b2','M1',4)) x(v,n,s);
insert into venue_schedules(org_id,venue_id,name,priority,from_date,to_date)
 select org_id, id, 'Base', 1, '2000-01-01', '2100-01-01' from venues;
insert into service_shifts(org_id,venue_id,schedule_id,name,weekdays,first_seating,last_seating,max_covers)
 values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',(select id from venue_schedules where venue_id='00000000-0000-0000-0000-0000000000b1'),'Dinner','{0,1,2,3,4,5,6}','19:00','22:00',10),
        ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b2',(select id from venue_schedules where venue_id='00000000-0000-0000-0000-0000000000b2'),'Dinner','{0,1,2,3,4,5,6}','20:00','23:00',null);
\echo '--- 1 book party of 4 at 20:00 local (UTC-4 => 00:00Z next day)'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:00-04',4::smallint,'Ana','ana@x.com','+18095550101') is not null as ok;
\echo '--- 2 idempotent retry returns same id'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:30-04',2::smallint,'Bob','bob@x.com',null,'en',null,'web','k1') = create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:30-04',2::smallint,'Bob','bob@x.com',null,'en',null,'web','k1') as same_id;
\echo '--- 3 second party of 4 overlapping -> takes other 4-seat table'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:00-04',4::smallint,'Cy','cy@x.com',null) is not null as ok;
\echo '--- 4 third party of 4 same time -> no_table_available'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:00-04',4::smallint,'Di','di@x.com',null);
\echo '--- 5 capacity: covers so far = 4+2+4=10, party of 2 -> shift_full'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 21:30-04',2::smallint,'Ed','ed@x.com',null);
\echo '--- 6 off-slot (20:10) and outside service (18:00)'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-13 20:10-04',2::smallint,'Fy','fy@x.com',null);
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-13 18:00-04',2::smallint,'Fy','fy@x.com',null);
\echo '--- 7 party of 20: above the default large-party threshold (10) it becomes a request, not a refusal'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-13 20:00-04',20::smallint,'Gi','gi@x.com',null);
\echo '--- 8 same guest (email match) reused: guests count'
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-14 20:00-04',2::smallint,'Ana Again','ana@x.com',null) is not null as ok;
select count(*) as ana_rows from guests where email='ana@x.com';
\echo '--- 9 DST: Madrid 2030-03-31 is spring-forward day. 20:00 local must be 18:00Z (CEST), 2030-03-30 20:00 local = 19:00Z (CET)'
select create_reservation('00000000-0000-0000-0000-0000000000b2','2027-03-28 20:00+02',2::smallint,'Hu','hu@x.com',null) is not null as ok;
select start_at at time zone 'UTC' as utc_start from reservations r join venues v on v.id=r.venue_id where v.slug='mad-test';
\echo '--- 10 available_slots 2027-02-12 party 2 (table T1 free, shift covers full => none)'
select count(*) as slots_full_shift from available_slots('00000000-0000-0000-0000-0000000000b1','2027-02-12',2::smallint);
\echo '--- 11 available_slots 2027-02-18 party 2 (empty day) 19:00..22:00 step 15 = 13 slots'
select count(*) as slots_empty_day from available_slots('00000000-0000-0000-0000-0000000000b1','2027-02-18',2::smallint);
\echo '--- 12 backstop: direct insert of overlapping active table row must FAIL'
insert into reservation_tables(reservation_id,table_id,org_id,venue_id,during)
 select r.id, rt.table_id, rt.org_id, rt.venue_id, rt.during from reservations r, reservation_tables rt
  where rt.reservation_id <> r.id and r.guest_id is not null limit 1;
\echo '--- 13 cancel frees the table, then rebooking works'
update reservations set status='cancelled', cancelled_at=now() where guest_id=(select id from guests where email='cy@x.com');
select create_reservation('00000000-0000-0000-0000-0000000000b1','2027-02-12 20:00-04',4::smallint,'Di','di@x.com',null) is not null as rebooked;
\echo '--- 14 concurrency: 2 sessions race for the last table'
