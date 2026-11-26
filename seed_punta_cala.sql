-- Seed: Restaurante Punta Cala, chiringuito en la Cala del Moral (Rincón de la Victoria, Málaga, España).
-- Sources: the owner's three floor plans and the owner's answers (opening seasons, stay length, large parties).
-- Anything marked ASSUMED is not confirmed.
--
-- Model: a "table" is the smallest bookable unit (a 2-seat module or a single table);
--        a "combo" is modules pushed together (B1 = 2 modules = 4 pax). Booking a combo locks all its modules.
--        Extra seats (S1 4->6, S4 6->8) come from chairs at the heads of the table.

do $$
declare
  o  constant uuid := '00000000-0000-0000-0000-00000000c001';
  v  constant uuid := '00000000-0000-0000-0000-00000000c002';
  zp uuid; zt uuid; zs uuid; tid uuid; cid uuid;
  r record; i int;
  sw uuid; ss uuid; sx uuid;   -- schedules: winter, summer, christmas
begin
  insert into organizations(id, name, country) values (o, 'Punta Cala', 'ES');
  insert into venues(id, org_id, name, slug, country, timezone, currency, default_locale, locales,
                     party_size_min, party_size_max, large_party_over, slot_interval_min, default_duration_min,
                     min_notice_min, horizon_days, cancel_cutoff_hours, auto_confirm, address)
  values (v, o, 'Punta Cala', 'punta-cala', 'ES', 'Europe/Madrid', 'EUR', 'es', array['es','en','fr','de'],
          1, 40, 10,            -- up to 10 booked automatically; 11-40 = request, contact within 24 h (owner); ASSUMED hard cap 40
          10, 90,               -- 10 min slots so guests can pick 16:20 and 22:50 (owner); 90 min stay (owner: correct)
          60, 90, 2, true,      -- 90 days ahead (owner OK); ASSUMED: 1 h notice, cancel up to 2 h before, auto-confirm
          '{"locality":"Cala del Moral","municipality":"Rincón de la Victoria","province":"Málaga","country":"ES"}');

  insert into zones(org_id, venue_id, name, sort) values (o, v, 'Paseo marítimo', 1) returning id into zp;
  insert into zones(org_id, venue_id, name, sort) values (o, v, 'Terraza', 2)         returning id into zt;
  insert into zones(org_id, venue_id, name, sort) values (o, v, 'Salón', 3)           returning id into zs;

  -- ------------------------------------------------------------ tables made of 2-seat modules + the full combo
  create temp table _mk(zone uuid, area text, grp text, modules int, smin int, smax int) on commit drop;
  insert into _mk values
    (zp,'En el Paseo','B1',2,3,4), (zp,'En el Paseo','B2',2,3,4), (zp,'En el Paseo','B3',2,3,4), (zp,'En el Paseo','B4',2,3,4),
    (zp,'En la Acera','A2',2,3,4),               -- owner confirmed: A2 is 2+2
    (zs,'1ª línea','S1',2,3,6), (zs,'1ª línea','S4',3,5,8),
    (zs,'2ª línea','S6',2,3,6), (zs,'2ª línea','S8',4,7,10);   -- S8: 4 tables of 2 + head chairs = 10 (owner confirmed)
  for r in select * from _mk loop
    insert into table_combos(org_id, venue_id, name, seats_min, seats_max) values (o, v, r.grp, r.smin, r.smax) returning id into cid;
    for i in 1..r.modules loop
      insert into tables(org_id, venue_id, zone_id, area, name, seats_min, seats_max)
      values (o, v, r.zone, r.area, r.grp || '-' || chr(96 + i), 1, 2) returning id into tid;
      insert into table_combo_members(combo_id, table_id, org_id) values (cid, tid, o);
    end loop;
  end loop;

  -- partial combos (owner: yes, part of a 3-module table can be used): two ADJACENT modules = 3-4 pax
  for r in select * from (values ('S4 a+b','S4-a','S4-b'),('S4 b+c','S4-b','S4-c'),('S8 a+b','S8-a','S8-b'),('S8 b+c','S8-b','S8-c'),('S8 c+d','S8-c','S8-d')) x(cname,t1,t2) loop
    insert into table_combos(org_id, venue_id, name, seats_min, seats_max) values (o, v, r.cname, 3, 4) returning id into cid;
    insert into table_combo_members(combo_id, table_id, org_id)
    select cid, id, o from tables where venue_id = v and name in (r.t1, r.t2);
  end loop;
  -- S8 has 4 modules: also three adjacent modules = 5-6 pax (ASSUMPTION, confirm with the owner)
  for r in select * from (values ('S8 a+b+c','S8-a','S8-b','S8-c'),('S8 b+c+d','S8-b','S8-c','S8-d')) x(cname,t1,t2,t3) loop
    insert into table_combos(org_id, venue_id, name, seats_min, seats_max) values (o, v, r.cname, 5, 6) returning id into cid;
    insert into table_combo_members(combo_id, table_id, org_id)
    select cid, id, o from tables where venue_id = v and name in (r.t1, r.t2, r.t3);
  end loop;

  -- ------------------------------------------------------------ single tables
  insert into tables(org_id, venue_id, zone_id, area, name, seats_min, seats_max)
  select o, v, z, a, n, 1, s from (values
    (zp,'En la Acera','A1',2),(zp,'En la Acera','A3',2),(zp,'En la Acera','A4',2),
    (zt,'Playa','P1',4),(zt,'Playa','P2',2),(zt,'Playa','P3',4),(zt,'Playa','P4',2),(zt,'Playa','P5',4),(zt,'Playa','P6',2),
    (zt,'Ventana','V1',4),(zt,'Ventana','V2',2),(zt,'Ventana','V3',4),(zt,'Ventana','V4',2),(zt,'Ventana','V5',4),(zt,'Ventana','V6',2),
    (zs,'1ª línea','S2',2),(zs,'1ª línea','S3',2),
    (zs,'2ª línea','S5',2),(zs,'2ª línea','S7',2),
    (zs,'3ª línea','S9',2),(zs,'3ª línea','S10',2),(zs,'3ª línea','S11',2),(zs,'3ª línea','S12',2),
    (zs,'4ª línea','S13',2),(zs,'4ª línea','S14',2),(zs,'4ª línea','S15',2),(zs,'4ª línea','S16',2)   -- owner OK: renamed from repeated S9-S12
  ) as x(z, a, n, s);

  -- ------------------------------------------------------------ opening calendar (owner's answers, approximate dates)
  -- Recurring yearly: dummy year 2000 is used only for month/day.
  insert into venue_schedules(org_id, venue_id, name, priority, recurring_yearly, from_date, to_date)
  values (o, v, 'Invierno',  10, true, '2000-09-13', '2000-06-21') returning id into sw;
  insert into venue_schedules(org_id, venue_id, name, priority, recurring_yearly, from_date, to_date)
  values (o, v, 'Verano',    10, true, '2000-06-22', '2000-09-12') returning id into ss;
  insert into venue_schedules(org_id, venue_id, name, priority, recurring_yearly, from_date, to_date)
  values (o, v, 'Navidad',   50, true, '2000-12-21', '2000-01-10') returning id into sx;

  -- Owner: closing 16:30 / 23:00 (kitchen closes 23:00); guests can be seated until 16:20 (lunch) and 22:50 (dinner, confirmed).
  -- Online slots every 10 minutes from 13:30 / 20:30, so the last ones are exactly 16:20 and 22:50.
  insert into service_shifts(org_id, venue_id, schedule_id, name, weekdays, first_seating, last_seating) values
    (o, v, sw, 'Comida', '{5,6,0}',     '13:30', '16:20'),                        -- winter: Fri-Sun lunch only
    (o, v, ss, 'Comida', '{3,4,5,6,0}', '13:30', '16:20'),                        -- summer: Wed-Sun lunch
    (o, v, ss, 'Cena',   '{3,4,5,6,0}', '20:30', '22:50'),                        --         and dinner
    (o, v, sx, 'Comida', '{3,4,5,6,0}', '13:30', '16:20');                        -- Christmas: owner confirmed Wed-Sun
  -- Semana Santa, Carnaval, Feria, Semana Blanca: managed by hand with the date buttons (one-off schedules and closures).
end $$;
