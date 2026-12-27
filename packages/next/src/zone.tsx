'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Ad, ZoneInfo } from './client.js';
import { Creative, type AdClickHandler } from './creative.js';
import { useAds } from './hooks.js';
import { useAdClient } from './provider.js';

export interface AdZoneProps {
  /** Zone key from the dashboard. */
  zone: string;
  /** Override the zone's advertisement count. */
  count?: number;
  /** Rotate every N milliseconds, or false to stack. Overrides the zone's display type. */
  rotate?: number | false;
  animation?: 'none' | 'fade' | 'slide';
  /** Reserve this shape before the ad arrives, to prevent layout shift. */
  width?: number;
  height?: number;
  /** Fetch only when within this many pixels of the viewport (true = 300). */
  lazy?: boolean | number;
  /** Shown when nothing is eligible or the ad server is unreachable. */
  fallback?: ReactNode;
  /** Set false to keep the reserved space when empty. */
  collapse?: boolean;
  /** Override the zone's label; false hides it. */
  label?: string | false;
  className?: string;
  style?: CSSProperties;
  /** Call event.preventDefault() to handle the click yourself (paywalled download, modal…). */
  onAdClick?: AdClickHandler;
  onAds?: (ads: Ad[], zone: ZoneInfo) => void;
  /** Called when nothing is eligible or the server cannot be reached, so a wrapper can close up. */
  onEmpty?: () => void;
}

function box(width?: number | null, height?: number | null): CSSProperties | undefined {
  return width && height ? { aspectRatio: `${width} / ${height}`, width: '100%', maxWidth: width, marginInline: 'auto' } : undefined;
}

/** Advance through `length` items, pausing on hover and while the tab is hidden. */
function useRotation(length: number, ms: number | null, resetKey: string) {
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  useEffect(() => setIndex(0), [resetKey]);
  useEffect(() => {
    if (!ms || length < 2) return;
    const timer = setInterval(
      () => {
        if (!paused.current && !document.hidden) setIndex((i) => (i + 1) % length);
      },
      Math.max(1000, ms),
    );
    return () => clearInterval(timer);
  }, [length, ms, resetKey]);
  return { index: index < length ? index : 0, paused };
}

export function AdZone(props: AdZoneProps) {
  const client = useAdClient();
  const element = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(!props.lazy);
  const count = props.count ?? (props.rotate ? 5 : undefined);
  const { state } = useAds(props.zone, { count, enabled: near });

  useEffect(() => {
    if (near || !element.current) return;
    const margin = typeof props.lazy === 'number' ? props.lazy : 300;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: `${margin}px` });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [near, props.lazy]);

  const zone = 'zone' in state ? state.zone : undefined;
  const ads = state.status === 'ready' ? state.ads : [];
  const interval =
    props.rotate === false ? null : (props.rotate ?? (zone?.display === 'rotation' ? (zone.rotationMs ?? 8000) : null));
  const { index, paused } = useRotation(ads.length, interval, ads.map((a) => a.token).join());

  const { onAds, onEmpty } = props;
  useEffect(() => {
    if (state.status === 'ready') onAds?.(state.ads, state.zone);
    else if (state.status !== 'loading') onEmpty?.();
    // Only when a new decision arrives, not when the callback's identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const settled = state.status === 'empty' || state.status === 'error';
  if (settled && !props.fallback && props.collapse !== false) return null;

  const animation = props.animation ?? zone?.animation ?? 'fade';
  const label = props.label ?? zone?.label;
  const reserve = box(props.width ?? zone?.width, props.height ?? zone?.height);
  const visible = interval ? ads.slice(index, index + 1) : ads;

  return (
    <div
      ref={element}
      className={`lr-zone${props.className ? ` ${props.className}` : ''}`}
      data-zone={props.zone}
      data-status={state.status}
      style={props.style}
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
    >
      {label && ads.length > 0 && (
        <div className="lr-label" style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 1, opacity: 0.6, textAlign: 'center' }}>
          {label}
        </div>
      )}
      {settled ? (
        (props.fallback ?? <div style={reserve} />)
      ) : (
        // Multiple stacked ads grow past one box; a single ad or a rotation keeps the reserved shape.
        <div style={visible.length > 1 ? { display: 'grid', gap: 12 } : reserve}>
          {visible.map((ad) => (
            <div key={ad.token} className={interval && animation !== 'none' ? `lr-anim-${animation}` : undefined}>
              <Creative client={client} ad={ad} onAdClick={props.onAdClick} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
