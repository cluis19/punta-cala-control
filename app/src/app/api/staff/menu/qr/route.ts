import QRCode from 'qrcode';
import { staffCtx } from '@/lib/api';

// QR code (SVG, vector so it prints sharp at any size) that opens the public menu. ?lang=es|en|fr|de
export async function GET(req: Request) {
  const c = await staffCtx(req, 'staff', false); if ('res' in c) return c.res;
  const lang = new URL(req.url).searchParams.get('lang'); const l = ['es', 'en', 'fr', 'de'].includes(lang ?? '') ? lang : null;
  const base = (process.env.BASE_URL || new URL(req.url).origin).replace(/\/$/, '');
  const url = `${base}/r/${c.venue.slug}/carta${l ? `?lang=${l}` : ''}`;
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#13232E', light: '#FFFFFF' } });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store', 'X-Menu-Url': url } });
}
