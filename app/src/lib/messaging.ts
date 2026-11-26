import { intlLocale, plural, t, type Locale } from './i18n';
import { hourLabel } from './time';

// Phone channels (SMS and WhatsApp) through Twilio. Without credentials the message is only logged (development).
// Which channels are used, in order of preference, comes from NOTIFY_CHANNELS (e.g. "whatsapp,sms,email"): each message goes
// through the FIRST channel the guest can receive (WhatsApp/SMS need a phone, email needs an address). One message per event.

export type Channel = 'email' | 'sms' | 'whatsapp';
const VALID: Channel[] = ['email', 'sms', 'whatsapp'];

export function notifyChannels(): Channel[] {
  const list = (process.env.NOTIFY_CHANNELS || 'email').split(',').map(s => s.trim().toLowerCase()).filter((s): s is Channel => (VALID as string[]).includes(s));
  return list.length ? [...new Set(list)] : ['email'];
}


export type Vars = { venue: string; startsAt: string; tz: string; party: number; link: string; locale: Locale };

const short = (v: Vars) => new Intl.DateTimeFormat(intlLocale(v.locale), { timeZone: v.tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(v.startsAt));

/** Short text for SMS and the WhatsApp fallback body. Keep it under ~160 characters where the venue name allows. */
export function phoneText(template: string, v: Vars): string {
  const key = template === 'large_party_request' ? 'sms.request' : template === 'reminder_24h' ? 'sms.reminder' : template === 'waitlist_offer' ? 'sms.waitlist' : 'sms.confirmed';
  return t(v.locale, key, { venue: v.venue, date: short(v), time: hourLabel(v.startsAt, v.tz), party: plural(v.locale, v.party), link: v.link });
}

const TEMPLATE_KEY: Record<string, string> = { booking_confirmed: 'CONFIRMED', large_party_request: 'REQUEST', reminder_24h: 'REMINDER', waitlist_offer: 'WAITLIST' };

/** WhatsApp business-initiated messages must use a template approved by Meta. A Twilio Content SID can be set per template and language:
 *  TWILIO_WA_REMINDER_ES, TWILIO_WA_REMINDER (any language), TWILIO_WA_CONFIRMED, TWILIO_WA_REQUEST, TWILIO_WA_WAITLIST.
 *  Variables sent: 1 venue, 2 date, 3 time, 4 people, 5 link. */
function waTemplate(template: string, locale: Locale): string | null {
  const k = TEMPLATE_KEY[template]; if (!k) return null;
  return process.env[`TWILIO_WA_${k}_${locale.toUpperCase()}`] || process.env[`TWILIO_WA_${k}`] || null;
}

export async function deliverPhone(channel: 'sms' | 'whatsapp', to: string, template: string, v: Vars): Promise<{ id: string | null }> {
  const sid = process.env.TWILIO_ACCOUNT_SID, token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) { console.log(`[${channel}:dev] to=${to.slice(0, 6)}… template=${template}`); return { id: null }; }
  const form = new URLSearchParams();
  if (channel === 'sms') {
    form.set('To', to);
    if (process.env.TWILIO_MESSAGING_SERVICE_SID) form.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
    else if (process.env.TWILIO_SMS_FROM) form.set('From', process.env.TWILIO_SMS_FROM);
    else throw new Error('twilio: set TWILIO_SMS_FROM or TWILIO_MESSAGING_SERVICE_SID');
    form.set('Body', phoneText(template, v));
  } else {
    const from = process.env.TWILIO_WHATSAPP_FROM; if (!from) throw new Error('twilio: set TWILIO_WHATSAPP_FROM');
    form.set('To', `whatsapp:${to}`); form.set('From', from.startsWith('whatsapp:') ? from : `whatsapp:${from}`);
    const cs = waTemplate(template, v.locale);
    if (cs) {
      form.set('ContentSid', cs);
      form.set('ContentVariables', JSON.stringify({ 1: v.venue, 2: short(v), 3: hourLabel(v.startsAt, v.tz), 4: plural(v.locale, v.party), 5: v.link }));
    } else form.set('Body', phoneText(template, v));     // only delivered inside the 24 h window or in the Twilio sandbox
  }
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  if (!r.ok) { const e = (await r.json().catch(() => ({}))) as { code?: number; message?: string }; throw new Error(`twilio ${r.status} ${e.code ?? ''} ${(e.message ?? '').slice(0, 120)}`.trim()); }
  return { id: ((await r.json()) as { sid?: string }).sid ?? null };
}
