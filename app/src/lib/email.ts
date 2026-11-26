import { query } from './db';
import { intlLocale, normalizeLocale, plural, t, type Locale } from './i18n';
import { hourLabel } from './time';
import { deliverPhone, notifyChannels } from './messaging';

// Email adapter: Resend when RESEND_API_KEY is set, otherwise the message is only logged (development).
// Every message goes through the `messages` outbox first, so a failed send is retried by the job and never lost.

type Mail = { to: string; subject: string; text: string; html: string };

export async function deliver(m: Mail): Promise<{ id: string | null }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log(`[email:dev] to=${m.to} subject="${m.subject}"`); return { id: null }; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'Punta Cala <reservas@example.com>', to: m.to, subject: m.subject, text: m.text, html: m.html }),
  });
  if (!r.ok) throw new Error(`resend ${r.status}`);
  return { id: ((await r.json()) as { id?: string }).id ?? null };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function render(template: string, locale: Locale, v: { venue: string; startsAt: string; tz: string; party: number; token: string; comments?: string | null }): Omit<Mail, 'to'> {
  const when = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: v.tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(v.startsAt));
  const time = hourLabel(v.startsAt, v.tz);
  const link = `${process.env.BASE_URL || 'http://localhost:3000'}/b/${v.token}?lang=${locale}`;
  const kind = template === 'large_party_request' ? 'request' : template === 'reminder_24h' ? 'reminder' : 'confirmed';
  const vars = { venue: v.venue, date: when, time, party: v.party };
  const subject = t(locale, `mail.${kind}.subject`, vars);
  const intro = t(locale, `mail.${kind}.intro`, vars);
  const lines = [`${t(locale, 'mail.when')}: ${when}, ${time}`, `${t(locale, 'mail.who')}: ${plural(locale, v.party)}`];
  if (v.comments) lines.push(`${t(locale, 'ok.comments')}: ${v.comments}`);
  const text = [intro, '', ...lines, '', `${t(locale, 'mail.manage')}: ${link}`, '', t(locale, 'mail.signoff'), v.venue, '', t(locale, 'mail.noreply')].join('\n');
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#13232E"><h1 style="font-size:20px">${esc(subject)}</h1><p>${esc(intro)}</p>
<ul style="padding-left:18px">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
<p><a href="${esc(link)}" style="display:inline-block;background:#0B5C93;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none">${esc(t(locale, 'mail.manage'))}</a></p>
<p>${esc(t(locale, 'mail.signoff'))}<br>${esc(v.venue)}</p><p style="color:#4B5A66;font-size:12px">${esc(t(locale, 'mail.noreply'))}</p></div>`;
  return { subject, text, html };
}

/** Queue the confirmation (or request) for a reservation and try to send it right away.
 *  Email when the guest left one (it carries the full details); otherwise the first phone channel (WhatsApp / SMS) in NOTIFY_CHANNELS. */
export async function queueBookingEmail(reservationId: string): Promise<void> {
  const rows = await query<{ id: string; org_id: string; venue_id: string; guest_id: string; email: string | null; phone: string | null; locale: string; needs_followup: boolean }>(
    `select r.id, r.org_id, r.venue_id, r.guest_id, g.email::text as email, g.phone, g.locale, r.needs_followup
       from reservations r join guests g on g.id = r.guest_id where r.id = $1`, [reservationId]);
  const r = rows[0]; if (!r) return;
  let channel: string | null = null, to: string | null = null;
  if (r.email) { channel = 'email'; to = r.email; }
  else if (r.phone) { const c = notifyChannels().find(x => x !== 'email'); if (c) { channel = c; to = r.phone; } }
  if (!channel || !to) return;
  const template = r.needs_followup ? 'large_party_request' : 'booking_confirmed';
  await query(`insert into messages (org_id, venue_id, reservation_id, guest_id, channel, template, locale, to_address)
               values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`, [r.org_id, r.venue_id, r.id, r.guest_id, channel, template, normalizeLocale(r.locale), to]);
  await sendDue(5);
}

type DueRow = { id: string; reservation_id: string | null; waitlist_id: string | null; channel: 'email' | 'sms' | 'whatsapp'; template: string; locale: string; to_address: string; attempts: number };

/** Send queued messages (called after a booking and by the scheduled job). Retries up to 5 times. */
export async function sendDue(limit = 25): Promise<{ sent: number; failed: number }> {
  const due = await query<DueRow>(
    `update messages set status = 'sending', attempts = attempts + 1
      where id in (select id from messages where status = 'queued' and scheduled_for <= now() and attempts < 5
                    order by scheduled_for limit $1 for update skip locked)
      returning id, reservation_id, waitlist_id, channel, template, locale, to_address, attempts`, [limit]);
  let sent = 0, failed = 0;
  const base = process.env.BASE_URL || 'http://localhost:3000';
  for (const m of due) {
    try {
      const locale = normalizeLocale(m.locale);
      let d: { venue: string; tz: string; startsAt: string; party: number; link: string; notes: string | null; token: string | null };
      if (m.waitlist_id) {
        const w = (await query<{ venue: string; tz: string; slug: string; service_date: string; party_size: number; status: string; earliest: string | null }>(
          `select v.name as venue, v.timezone as tz, v.slug::text as slug, to_char(w.service_date,'YYYY-MM-DD') as service_date, w.party_size, w.status, w.earliest::text as earliest
             from waitlist_entries w join venues v on v.id = w.venue_id where w.id = $1`, [m.waitlist_id]))[0];
        if (!w || w.status !== 'offered') { await query(`update messages set status='failed', error='offer no longer open' where id=$1`, [m.id]); continue; }
        d = { venue: w.venue, tz: w.tz, startsAt: `${w.service_date}T12:00:00Z`, party: w.party_size, notes: null, token: null,
              link: `${base}/r/${w.slug}/reservar?lang=${locale}&date=${w.service_date}&party=${w.party_size}` };
      } else {
        const r = (await query<{ venue: string; tz: string; start_at: string; party_size: number; public_token: string; notes: string | null; status: string }>(
          `select v.name as venue, v.timezone as tz, r.start_at, r.party_size, r.public_token, r.notes, r.status
             from reservations r join venues v on v.id = r.venue_id where r.id = $1`, [m.reservation_id]))[0];
        if (!r || r.status === 'cancelled') { await query(`update messages set status='failed', error='reservation cancelled' where id=$1`, [m.id]); continue; }
        d = { venue: r.venue, tz: r.tz, startsAt: r.start_at, party: r.party_size, notes: r.notes, token: r.public_token, link: `${base}/b/${r.public_token}?lang=${locale}` };
      }
      let res: { id: string | null };
      if (m.channel === 'email') {
        const mail = m.waitlist_id
          ? renderWaitlist(locale, { venue: d.venue, startsAt: d.startsAt, tz: d.tz, party: d.party, link: d.link })
          : render(m.template, locale, { venue: d.venue, startsAt: d.startsAt, tz: d.tz, party: d.party, token: d.token!, comments: d.notes });
        res = await deliver({ to: m.to_address, ...mail });
      } else {
        res = await deliverPhone(m.channel, m.to_address, m.template, { venue: d.venue, startsAt: d.startsAt, tz: d.tz, party: d.party, link: d.link, locale });
      }
      await query(`update messages set status='sent', sent_at=now(), provider_message_id=$2, error=null where id=$1`, [m.id, res.id]); sent++;
    } catch (e) {
      await query(`update messages set status = case when attempts >= 5 then 'failed' else 'queued' end,
                     scheduled_for = now() + interval '5 minutes', error = $2 where id = $1`, [m.id, String((e as Error).message).slice(0, 300)]); failed++;
    }
  }
  return { sent, failed };
}

export function renderWaitlist(locale: Locale, v: { venue: string; startsAt: string; tz: string; party: number; link: string }): Omit<Mail, 'to'> {
  const when = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: v.tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(v.startsAt));
  const subject = t(locale, 'mail.waitlist.subject', { venue: v.venue }); const intro = t(locale, 'mail.waitlist.intro');
  const lines = [`${t(locale, 'mail.when')}: ${when}`, `${t(locale, 'mail.who')}: ${plural(locale, v.party)}`]; const cta = t(locale, 'mail.waitlist.cta');
  const text = [intro, '', ...lines, '', `${cta}: ${v.link}`, '', t(locale, 'mail.signoff'), v.venue, '', t(locale, 'mail.noreply')].join('\n');
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#13232E"><h1 style="font-size:20px">${esc(subject)}</h1><p>${esc(intro)}</p>
<ul style="padding-left:18px">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
<p><a href="${esc(v.link)}" style="display:inline-block;background:#0B5C93;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none">${esc(cta)}</a></p>
<p>${esc(t(locale, 'mail.signoff'))}<br>${esc(v.venue)}</p><p style="color:#4B5A66;font-size:12px">${esc(t(locale, 'mail.noreply'))}</p></div>`;
  return { subject, text, html };
}
