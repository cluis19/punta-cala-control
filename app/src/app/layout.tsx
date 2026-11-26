import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Sprite } from '@/components/Icons';

export const metadata: Metadata = {
  title: { default: 'Punta Cala · reservas', template: '%s · Punta Cala' },
  description: 'Reserva mesa en Restaurante Punta Cala, Cala del Moral (Málaga).',
  robots: { index: true, follow: true },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Sprite />
        {children}
      </body>
    </html>
  );
}
