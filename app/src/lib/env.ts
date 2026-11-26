// Configuration checks used by /api/health. Returns the problems that would make the venue look broken or unsafe in production.
export function envWarnings(): string[] {
  const w: string[] = [];
  const need = (k: string, why: string) => { if (!process.env[k]) w.push(`${k} is not set: ${why}`); };
  if ((process.env.SESSION_SECRET || '').length < 32) w.push('SESSION_SECRET must be 32+ characters: it signs the staff session');
  need('DATABASE_URL', 'no database connection');
  need('BASE_URL', 'links in emails would point to localhost');
  if (process.env.BASE_URL && /localhost|127\.0\.0\.1/.test(process.env.BASE_URL) && process.env.NODE_ENV === 'production') w.push('BASE_URL points to localhost in production');
  need('RESEND_API_KEY', 'emails are only logged, never sent');
  need('MAIL_FROM', 'emails need a verified sender address');
  need('CRON_SECRET', 'reminders and data retention jobs cannot run');
  const ch = (process.env.NOTIFY_CHANNELS || 'email').toLowerCase();
  if (/sms|whatsapp/.test(ch)) {
    need('TWILIO_ACCOUNT_SID', 'SMS/WhatsApp are listed in NOTIFY_CHANNELS but would only be logged'); need('TWILIO_AUTH_TOKEN', 'SMS/WhatsApp cannot be sent');
    if (/sms/.test(ch) && !process.env.TWILIO_SMS_FROM && !process.env.TWILIO_MESSAGING_SERVICE_SID) w.push('TWILIO_SMS_FROM or TWILIO_MESSAGING_SERVICE_SID is not set: SMS has no sender');
    if (/whatsapp/.test(ch) && !process.env.TWILIO_WHATSAPP_FROM) w.push('TWILIO_WHATSAPP_FROM is not set: WhatsApp has no sender');
    if (/whatsapp/.test(ch) && !Object.keys(process.env).some(k => k.startsWith('TWILIO_WA_'))) w.push('No WhatsApp template (TWILIO_WA_*) is set: WhatsApp reminders outside the 24 h window will be rejected by Meta');
  }
  for (const k of ['LEGAL_NAME', 'LEGAL_TAX_ID', 'LEGAL_ADDRESS', 'LEGAL_EMAIL']) need(k, 'the privacy page (RGPD) needs the data controller details');
  return w;
}
