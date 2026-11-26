import { normalizeLocale, type Locale } from '@/lib/i18n';
import { cookies } from 'next/headers';
import Link from 'next/link';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Política de privacidad' };

// Plain-language privacy notice (RGPD / LOPDGDD) for reservations. The controller's details come from the environment
// (LEGAL_NAME, LEGAL_TAX_ID, LEGAL_ADDRESS, LEGAL_EMAIL) so they are never invented. Have an adviser review the final wording.
type Copy = { title: string; back: string; missing: string; blocks: [string, string][] };
const retention = () => Number(process.env.RETENTION_MONTHS || 24);

function copy(l: Locale, c: { name: string; tax: string; addr: string; mail: string; months: number }): Copy {
  const who = `${c.name} (${c.tax}), ${c.addr}. ${c.mail}`;
  const T: Record<Locale, Copy> = {
    es: { title: 'Política de privacidad', back: 'Volver', missing: 'Faltan los datos del responsable. Configúralos antes de abrir al público.', blocks: [
      ['Quién es el responsable', who],
      ['Qué datos recogemos', 'Nombre, teléfono y/o email, número de personas, fecha y hora, y lo que nos cuentes en los comentarios (por ejemplo alergias). Si te apuntas a la lista de espera, guardamos esos mismos datos y la franja horaria que prefieras hasta que pase el día. No pedimos datos de pago.'],
      ['Para qué los usamos', 'Para gestionar tu reserva, avisarte de cambios y enviarte la confirmación y un recordatorio. La base legal es la ejecución de tu reserva. Solo te enviaremos novedades si marcas la casilla opcional, y puedes retirarla cuando quieras.'],
      ['Cuánto tiempo los guardamos', `Hasta ${c.months} meses después de tu última visita. Pasado ese tiempo los anonimizamos. Puedes pedirnos que los borremos antes.`],
      ['Con quién los compartimos', 'Solo con los proveedores que nos permiten dar el servicio (alojamiento de la aplicación y envío de emails, SMS y mensajes de WhatsApp), que tratan los datos por nuestra cuenta y dentro de la Unión Europea siempre que es posible. No vendemos tus datos.'],
      ['Tus derechos', `Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a ${c.mail}. Si crees que no hemos tratado bien tus datos, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).`],
      ['Cookies', 'Solo usamos cookies técnicas: una para recordar tu idioma y, para el personal, una de sesión. No usamos cookies de publicidad ni de seguimiento.'],
    ] },
    en: { title: 'Privacy policy', back: 'Back', missing: 'The data controller details are missing. Set them before opening to the public.', blocks: [
      ['Who is responsible', who],
      ['What data we collect', 'Name, phone and/or email, number of people, date and time, and anything you tell us in the comments (for example allergies). If you join the waiting list we keep the same details and your preferred time window until the day has passed. We do not ask for payment details.'],
      ['What we use it for', 'To manage your booking, tell you about changes and send the confirmation and a reminder. The legal basis is carrying out your booking. We only send news if you tick the optional box, and you can withdraw at any time.'],
      ['How long we keep it', `Up to ${c.months} months after your last visit. After that we anonymise it. You can ask us to delete it earlier.`],
      ['Who we share it with', 'Only with the providers that let us run the service (application hosting and sending of emails, text messages and WhatsApp messages), who process data on our behalf, inside the European Union whenever possible. We do not sell your data.'],
      ['Your rights', `You can ask for access, rectification, erasure, objection, restriction and portability by writing to ${c.mail}. If you think we mishandled your data you can complain to the Spanish Data Protection Agency (aepd.es).`],
      ['Cookies', 'We only use technical cookies: one to remember your language and, for staff, a session cookie. No advertising or tracking cookies.'],
    ] },
    fr: { title: 'Politique de confidentialité', back: 'Retour', missing: 'Les coordonnées du responsable manquent. Renseignez-les avant d’ouvrir au public.', blocks: [
      ['Qui est responsable', who],
      ['Quelles données nous collectons', 'Nom, téléphone et/ou e-mail, nombre de personnes, date et heure, et ce que vous nous indiquez en commentaire (par exemple des allergies). Nous ne demandons aucune donnée de paiement.'],
      ['À quoi elles servent', 'À gérer votre réservation, vous informer des changements et vous envoyer la confirmation et un rappel. La base légale est l’exécution de votre réservation. Nous n’envoyons des nouvelles que si vous cochez la case facultative, et vous pouvez retirer votre accord à tout moment.'],
      ['Combien de temps nous les conservons', `Jusqu’à ${c.months} mois après votre dernière visite, puis nous les anonymisons. Vous pouvez demander leur suppression plus tôt.`],
      ['Avec qui nous les partageons', 'Uniquement avec les prestataires qui permettent le service (hébergement de l’application et envoi d’e-mails, de SMS et de messages WhatsApp), qui traitent les données pour notre compte, dans l’Union européenne autant que possible. Nous ne vendons pas vos données.'],
      ['Vos droits', `Vous pouvez demander l’accès, la rectification, l’effacement, l’opposition, la limitation et la portabilité en écrivant à ${c.mail}. Si vous estimez que vos données ont été mal traitées, vous pouvez saisir l’Agence espagnole de protection des données (aepd.es).`],
      ['Cookies', 'Nous n’utilisons que des cookies techniques : un pour mémoriser votre langue et, pour l’équipe, un cookie de session. Aucun cookie publicitaire ni de suivi.'],
    ] },
    de: { title: 'Datenschutzerklärung', back: 'Zurück', missing: 'Die Angaben zum Verantwortlichen fehlen. Trage sie ein, bevor du für Gäste öffnest.', blocks: [
      ['Wer verantwortlich ist', who],
      ['Welche Daten wir erheben', 'Name, Telefon und/oder E-Mail, Anzahl der Personen, Datum und Uhrzeit sowie alles, was du in den Anmerkungen angibst (zum Beispiel Allergien). Zahlungsdaten verlangen wir nicht.'],
      ['Wofür wir sie nutzen', 'Um deine Reservierung zu verwalten, dich über Änderungen zu informieren und dir die Bestätigung und eine Erinnerung zu schicken. Rechtsgrundlage ist die Durchführung deiner Reservierung. Neuigkeiten senden wir nur, wenn du das freiwillige Kästchen ankreuzt; du kannst jederzeit widerrufen.'],
      ['Wie lange wir sie speichern', `Bis zu ${c.months} Monate nach deinem letzten Besuch, danach anonymisieren wir sie. Du kannst die frühere Löschung verlangen.`],
      ['An wen wir sie weitergeben', 'Nur an die Dienstleister, die den Betrieb ermöglichen (Hosting der Anwendung und Versand von E-Mails, SMS und WhatsApp-Nachrichten), die die Daten in unserem Auftrag verarbeiten, nach Möglichkeit innerhalb der Europäischen Union. Wir verkaufen deine Daten nicht.'],
      ['Deine Rechte', `Du kannst Auskunft, Berichtigung, Löschung, Widerspruch, Einschränkung und Übertragbarkeit verlangen, indem du an ${c.mail} schreibst. Wenn du meinst, dass wir deine Daten falsch behandelt haben, kannst du dich bei der spanischen Datenschutzbehörde (aepd.es) beschweren.`],
      ['Cookies', 'Wir verwenden nur technische Cookies: eines für deine Sprache und, für das Personal, ein Sitzungs-Cookie. Keine Werbe- oder Tracking-Cookies.'],
    ] },
  };
  return T[l];
}

export default async function PrivacyPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const { lang } = await searchParams;
  const l = normalizeLocale(lang || (await cookies()).get('farito_lang')?.value);
  const c = { name: process.env.LEGAL_NAME || '', tax: process.env.LEGAL_TAX_ID || '', addr: process.env.LEGAL_ADDRESS || '', mail: process.env.LEGAL_EMAIL || '', months: retention() };
  const missing = !c.name || !c.tax || !c.addr || !c.mail;
  const t = copy(l, { ...c, name: c.name || '[?]', tax: c.tax || '[?]', addr: c.addr || '[?]', mail: c.mail || '[?]' });
  return (
    <main className="guest-wrap" lang={l}>
      <div className="guest-top"><Link className="btn btn-ghost link-btn" href={`/r/${process.env.DEFAULT_VENUE_SLUG || 'punta-cala'}?lang=${l}`}>← {t.back}</Link></div>
      <h1 style={{ font: '700 var(--text-2xl)/var(--lh-2xl) var(--font-sans)' }}>{t.title}</h1>
      {missing && <div className="banner banner-danger" role="alert"><span /><div>{t.missing}</div><span /></div>}
      {t.blocks.map(([h, p]) => <section key={h} className="stack" style={{ gap: 'var(--space-2)' }}><h2 style={{ font: '700 var(--text-lg)/var(--lh-lg) var(--font-sans)' }}>{h}</h2><p>{p}</p></section>)}
    </main>
  );
}
