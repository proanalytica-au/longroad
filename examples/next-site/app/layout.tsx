import { AdProvider, StickyZone } from '@longroad/next';
import Link from 'next/link';
import type { ReactNode } from 'react';

export const metadata = { title: 'Example Gazette' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, font: '15px/1.6 system-ui, sans-serif', background: '#e5e7eb', color: '#111' }}>
        <AdProvider network="demo">
          {children}
          <StickyZone zone="footer" />
        </AdProvider>
        <nav style={{ position: 'fixed', top: 8, left: 8, zIndex: 20, background: '#fff', padding: '4px 10px', borderRadius: 6 }}>
          <Link href="/">Home</Link> · <Link href="/news/defence">Defence news</Link>
        </nav>
      </body>
    </html>
  );
}
