'use client';

import { AdZone, SkinZone, type Ad } from '@longroad/next';
import { useState, type MouseEvent, type ReactNode } from 'react';

export function PageShell({ title, children }: { title: string; children: ReactNode }) {
  const [gate, setGate] = useState<string | null>(null);

  // A paywalled download: take over the click, and it is still counted.
  const download = (ad: Ad, event: MouseEvent) => {
    event.preventDefault();
    setGate(ad.destination);
  };

  return (
    <SkinZone zone="skin" contentWidth="min(1100px, 76vw)">
      <div style={{ padding: 24 }}>
        <AdZone zone="leaderboard" width={1068} height={300} />
        <h1>{title}</h1>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
          <main style={{ flex: '1 1 420px', minWidth: 0 }}>
            {children}
            <AdZone zone="in-article" width={728} height={90} />
            {children}
            <AdZone zone="sponsored" />
            <div style={{ height: 700 }} />
            <AdZone zone="widget" lazy />
          </main>
          <aside style={{ flex: '0 1 300px', display: 'grid', gap: 24, alignContent: 'start' }}>
            <AdZone zone="current-issue" onAdClick={download} />
            {gate && (
              <p role="dialog" style={{ background: '#1d4ed8', color: '#fff', padding: 12, borderRadius: 8 }}>
                Subscribe to download this issue. <button onClick={() => setGate(null)}>Close</button>
              </p>
            )}
            <AdZone zone="sidebar" />
          </aside>
        </div>
      </div>
    </SkinZone>
  );
}
