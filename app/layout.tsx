import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { SITE } from '@/lib/site';
import './globals.css';

const dela = localFont({ src: '../assets/Dela.woff2', variable: '--dela', display: 'swap' });
const jakarta = localFont({ src: '../assets/Jakarta.woff2', variable: '--jakarta', weight: '200 800', display: 'swap' });

const title = 'Inked 2026';
const description = 'Enter a wallet and see where it stands among everyone on Ink in 2026.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title,
  description,
  openGraph: { title, description, images: [{ url: '/api/card', width: 1200, height: 630 }] },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { themeColor: '#120b1c' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dela.variable} ${jakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
