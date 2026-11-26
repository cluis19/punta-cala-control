-- Tests for 004_features.sql: counters, statistics, waiting list, channel choice for reminders.
-- Run on a fresh database:  psql ... -f tests_features.sql   (any failure raises an exception and stops the script)
\set ON_ERROR_STOP on
\set v '''00000000-0000-0000-0000-00000000c002'''

create or replace function _ck(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if p_ok then raise notice 'ok   %', p_msg; else raise exception 'FAIL %', p_msg; end if; end $$;

-- helper: book as an online guest
create or replace function _bk(p_start timestamptz, p_party int, p_who text, p_email text default null, p_phone text default null, p_src text default 'web') returns uuid language sql as $$
  select create_reservation('00000000-0000-0000-0000-00000000c002', p_start, p_party::smallint, p_who, p_email::citext, p_phone, 'es', null, p_src, null, null, false, null)
$$;

\echo '== F1 no-show counters follow the status'
do $$ declare r uuid; g uuid; begin
  r := _bk('2027-01-24 14:00+01', 2, 'Nora Counter', 'nora@x.com');
  select guest_id into g from reservations where id = r;
  update reservations set status = 'no_show' where id = r;
  perform _ck((select no_show_count from guests where id = g) = 1, 'no_show_count = 1 after no_show');
  update reservations set status = 'confirmed' where id = r;
  perform _ck((select no_show_count from guests where id = g) = 0, 'back to 0 when the no_show is undone');
  update reservations set status = 'no_show' where id = r;
  update reservations set status = 'cancelled' where id = r;   -- cancelled afterwards (e.g. marked by mistake)
  perform _ck((select no_show_count from guests where id = g) = 0, 'cancelling a no_show removes it');
end $$;

\echo '== F2 statistics'
do $$ declare a uuid; b uuid; c uuid; d uuid; s jsonb; begin
  -- past dates cannot be booked through create_reservation, so insert history directly with the same shapes
  insert into guests (org_id, name, phone) select org_id, 'Hist Uno', '+34600000001' from venues where id = '00000000-0000-0000-0000-00000000c002';
  insert into reservations (org_id, venue_id, guest_id, guest_name, shift_id, start_at, end_at, party_size, status, source, created_at)
  select v.org_id, v.id, g.id, 'Hist Uno', (select id from service_shifts where venue_id = v.id order by created_at limit 1),
         ts, ts + interval '90 minutes', ps, st, src, ts - interval '3 days'
    from venues v, guests g, (values
      ('2026-10-04 13:30+02'::timestamptz, 2, 'completed', 'web'), ('2026-10-04 14:00+02', 4, 'no_show', 'web'),
      ('2026-10-04 14:30+02', 6, 'cancelled', 'phone'), ('2026-10-11 14:00+02', 8, 'no_show', 'web'), ('2026-10-11 15:00+02', 2, 'seated', 'walkin')
    ) x(ts, ps, st, src)
   where v.id = '00000000-0000-0000-0000-00000000c002' and g.name = 'Hist Uno';
  s := reservation_stats('00000000-0000-0000-0000-00000000c002', '2026-10-01', '2026-10-31');
  perform _ck((s->'totals'->>'bookings')::int = 5, 'bookings 5');
  perform _ck((s->'totals'->>'no_show')::int = 2, 'no_show 2');
  perform _ck((s->'totals'->>'no_show_covers')::int = 12, 'no_show covers 12');
  perform _ck((s->'totals'->>'attended')::int = 2, 'attended 2 (completed + seated)');
  perform _ck((s->'totals'->>'cancelled')::int = 1, 'cancelled 1');
  perform _ck(jsonb_array_length(s->'daily') = 2, 'two service days');
  perform _ck((select (x->>'no_show')::int from jsonb_array_elements(s->'by_source') x where x->>'source' = 'web') = 2, 'web no_shows 2');
  perform _ck((select (x->>'closed')::int from jsonb_array_elements(s->'by_party') x where x->>'label' = '7-10') = 1, 'party 7-10 has 1 closed booking');
  perform _ck(jsonb_array_length(s->'repeat_no_show') = 1 and (s->'repeat_no_show'->0->>'no_shows')::int = 2, 'one guest listed with 2 no-shows in the period');
  update reservations set status = 'no_show' where guest_name = 'Hist Uno' and status = 'no_show';   -- no change in status: trigger not fired
  perform _ck(reservation_stats('00000000-0000-0000-0000-00000000c002', '2026-12-01', '2026-12-02')->'totals'->>'bookings' = '0', 'empty range = zeros');
  perform _ck(reservation_stats('00000000-0000-0000-0000-0000000000ff', '2026-10-01', '2026-10-31') is null, 'unknown venue = null');
end $$;

\echo '== F3 waiting list'
do $$ declare big uuid; w uuid; w2 uuid; r jsonb; n int; begin
  -- party of 10 on a winter Sunday needs S8 whole: one booking at 14:00 takes it for 90 min
  big := _bk('2027-01-31 14:00+01', 10, 'Gran Mesa', 'gran@x.com');
  w := join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-01-31', 10::smallint, null, '14:00', '15:00', 'Espera Diez', 'espera@x.com', '+34611000002', 'es', true);
  perform _ck(w is not null, 'joined waitlist');
  perform _ck(join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-01-31', 10::smallint, null, '14:00', '15:00', 'Espera Diez', 'espera@x.com', '+34611000002', 'es', true) = w, 'same person twice = same entry');
  perform _ck(not exists (select 1 from waitlist_open_slots(w)), 'no free slot inside the window while S8 is taken');
  r := process_waitlist(array['whatsapp','sms','email']);
  perform _ck((r->>'offered')::int = 0, 'nothing offered while full');
  update reservations set status = 'cancelled' where id = big;
  perform _ck(exists (select 1 from waitlist_open_slots(w)), 'a slot opens after the cancellation');
  r := process_waitlist(array['whatsapp','sms','email']);
  perform _ck((r->>'offered')::int = 1, 'offered once');
  perform _ck((select status from waitlist_entries where id = w) = 'offered', 'status offered');
  perform _ck((select channel from messages where waitlist_id = w) = 'whatsapp', 'channel whatsapp (guest has a phone)');
  perform _ck((select to_address from messages where waitlist_id = w) = '+34611000002', 'sent to the phone');
  r := process_waitlist(array['whatsapp','sms','email']);
  perform _ck((select count(*) from messages where waitlist_id = w) = 1, 'no second message');
  -- guest books: entry becomes booked
  perform _bk('2027-01-31 14:30+01', 10, 'Espera Diez', 'espera@x.com');
  r := process_waitlist(array['email']);
  perform _ck((select status from waitlist_entries where id = w) = 'booked', 'entry marked booked after the guest books');
  -- validation
  begin perform join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-01-31', 11::smallint, null, null, null, 'X', 'x@x.com', null, 'es', true); perform _ck(false, 'party over 10 must be refused'); exception when others then perform _ck(sqlerrm = 'party_size_out_of_range', 'party over 10 refused (large parties use requests)'); end;
  begin perform join_waitlist('00000000-0000-0000-0000-00000000c002', '2020-01-01', 2::smallint, null, null, null, 'X', 'x@x.com', null, 'es', true); perform _ck(false, 'past date must be refused'); exception when others then perform _ck(sqlerrm = 'date_out_of_range', 'past date refused'); end;
  begin perform join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-01-31', 2::smallint, null, null, null, 'X', 'x@x.com', null, 'es', false); perform _ck(false, 'no consent'); exception when others then perform _ck(sqlerrm = 'consent_required', 'consent required'); end;
  begin perform join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-01-31', 2::smallint, null, null, null, 'X', null, null, 'es', true); perform _ck(false, 'no contact'); exception when others then perform _ck(sqlerrm = 'contact_required', 'contact required'); end;
  -- offer expiry
  w2 := join_waitlist('00000000-0000-0000-0000-00000000c002', '2027-02-07', 2::smallint, null, null, null, 'Dos Personas', 'dos@x.com', null, 'es', true);
  perform _ck(offer_waitlist(w2, array['email'], 2, true), 'manual offer (forced)');
  update waitlist_entries set offer_expires_at = now() - interval '1 minute' where id = w2;
  perform process_waitlist(array['email']);
  perform _ck((select status from waitlist_entries where id = w2) = 'expired', 'expired offer');
end $$;

\echo '== F4 channel choice and reminders'
do $$ declare g1 uuid; g2 uuid; g3 uuid; r1 uuid; r2 uuid; r3 uuid; n int; begin
  perform _ck((select channel from contact_for((select id from guests where email = 'nora@x.com'), array['whatsapp','sms','email'])) = 'email', 'email-only guest falls back to email');
  perform _ck(not exists (select 1 from contact_for((select id from guests where email = 'nora@x.com'), array['whatsapp','sms'])), 'no channel the guest can receive = none');
  -- three bookings made 3 days ahead, starting in 20 hours (insert directly: the booking function refuses to book in the past)
  insert into guests (org_id, name, email, phone) select org_id, 'R Both', 'rboth@x.com', '+34622000001' from venues where id = '00000000-0000-0000-0000-00000000c002' returning id into g1;
  insert into guests (org_id, name, email) select org_id, 'R Mail', 'rmail@x.com' from venues where id = '00000000-0000-0000-0000-00000000c002' returning id into g2;
  insert into guests (org_id, name, phone) select org_id, 'R Phone', '+34622000003' from venues where id = '00000000-0000-0000-0000-00000000c002' returning id into g3;
  insert into reservations (org_id, venue_id, guest_id, guest_name, start_at, end_at, party_size, status, source, created_at)
  select v.org_id, v.id, gg.id, gg.name, now() + interval '20 hours', now() + interval '21 hours 30 minutes', 2, 'confirmed', 'web', now() - interval '3 days'
    from venues v, guests gg where v.id = '00000000-0000-0000-0000-00000000c002' and gg.id in (g1, g2, g3);
  n := queue_reminders(array['whatsapp','sms','email']);
  perform _ck(n = 3, 'three reminders queued, one per booking');
  perform _ck((select channel from messages m join reservations r on r.id = m.reservation_id where r.guest_id = g1 and m.template = 'reminder_24h') = 'whatsapp', 'guest with both gets WhatsApp only');
  perform _ck((select channel from messages m join reservations r on r.id = m.reservation_id where r.guest_id = g2 and m.template = 'reminder_24h') = 'email', 'mail-only guest gets email');
  perform _ck((select channel from messages m join reservations r on r.id = m.reservation_id where r.guest_id = g3 and m.template = 'reminder_24h') = 'whatsapp', 'phone-only guest gets WhatsApp');
  perform _ck(queue_reminders(array['sms','email']) = 0, 'running again, even with other channels, queues nothing (one reminder per booking)');
end $$;

\echo '== all feature tests passed'
