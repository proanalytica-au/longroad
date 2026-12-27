'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { useImpression } from './creative.js';
import type { Ad } from './client.js';
import { useAds, useMediaQuery } from './hooks.js';
import { useAdClient } from './provider.js';
import { AdZone, type AdZoneProps } from './zone.js';

export interface SkinZoneProps {
  zone: string;
  /** Width of the page column that sits over the artwork, as CSS. */
  contentWidth?: string;
  contentBackground?: string;
  /** Below this viewport width the skin is neither requested nor shown. */
  minViewport?: number;
  children: ReactNode;
}

function SkinArt({ ad }: { ad: Ad }) {
  const client = useAdClient();
  const [loaded, setLoaded] = useState(false);
  const ref = useImpression(client, ad, loaded);
  const art = (
    <img
      src={client.url(ad.image ?? '')}
      alt={ad.alt ?? ad.name}
      onLoad={() => setLoaded(true)}
      style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
    />
  );
  return (
    <div ref={ref} style={{ position: 'fixed', inset: 0, zIndex: 0 }} onMouseEnter={() => client.track('hover', ad)}>
      {ad.href ? (
        <a href={client.url(ad.href)} target="_blank" rel="noopener sponsored" style={{ display: 'block', height: '100%' }}>
          {art}
        </a>
      ) : (
        art
      )}
    </div>
  );
}

export interface SkinBackgroundProps {
  zone: string;
  minViewport?: number;
}

/**
 * Only the takeover artwork, fixed behind the page, for layouts that already constrain their
 * own content column. Your content needs `position: relative` and a higher z-index.
 */
export function SkinBackground({ zone, minViewport = 1080 }: SkinBackgroundProps) {
  const wide = useMediaQuery(`(min-width: ${minViewport}px)`);
  const { state } = useAds(zone, { enabled: wide, count: 1 });
  const ad = wide && state.status === 'ready' ? state.ads[0] : null;
  return ad ? <SkinArt ad={ad} /> : null;
}

/**
 * Page takeover: artwork behind the content, clickable in the gutters. Wraps the page so the
 * stacking order is right by construction and nothing can sit over the advertiser's link.
 */
export function SkinZone({ zone, contentWidth = '70vw', contentBackground = '#fff', minViewport = 1080, children }: SkinZoneProps) {
  const wide = useMediaQuery(`(min-width: ${minViewport}px)`);
  const { state } = useAds(zone, { enabled: wide, count: 1 });
  const ad = wide && state.status === 'ready' ? state.ads[0] : null;
  const scope = `lr-skin-${useId().replace(/\W/g, '')}`;
  return (
    <div className="lr-zone" data-zone={zone} style={{ minHeight: '100vh' }}>
      {ad && (
        <>
          <style>{`@media (min-width:${minViewport}px){.${scope}{position:relative;z-index:1;width:100%;max-width:${contentWidth};margin-inline:auto;min-height:100vh;background:${contentBackground}}}`}</style>
          <SkinArt ad={ad} />
        </>
      )}
      <div className={scope}>{children}</div>
    </div>
  );
}

export type StickyZoneProps = AdZoneProps & { position?: 'top' | 'bottom' };

/** A dismissible anchor unit. Stays dismissed for the rest of the visit. */
export function StickyZone({ position = 'bottom', ...props }: StickyZoneProps) {
  const [dismissed, setDismissed] = useState(true);
  const [filled, setFilled] = useState(false);
  const key = `longroad:dismissed:${props.zone}`;
  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem(key) === '1');
    } catch {
      setDismissed(false);
    }
  }, [key]);
  if (dismissed) return null;
  const close = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(key, '1');
    } catch {
      // Dismissal then lasts until the page unmounts.
    }
  };
  return (
    <div style={{ position: 'fixed', insetInline: 0, [position]: 0, zIndex: 1000, textAlign: 'center', pointerEvents: 'none' }}>
      <div style={{ display: 'inline-block', position: 'relative', maxWidth: '100%', pointerEvents: 'auto' }}>
        <AdZone
          {...props}
          onAds={(ads, zone) => {
            setFilled(true);
            props.onAds?.(ads, zone);
          }}
        />
        {filled && (
          <button type="button" aria-label="Close advertisement" onClick={close} style={{ position: 'absolute', top: -12, right: 4, width: 24, height: 24, borderRadius: 12, border: 0, background: '#111', color: '#fff', cursor: 'pointer' }}>
            ×
          </button>
        )}
      </div>
    </div>
  );
}
