'use client';

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { Ad, AdClient } from './client.js';

export type AdClickHandler = (ad: Ad, event: MouseEvent<HTMLAnchorElement>) => void;

/** Above this area the MRC viewability threshold drops from half to 30%. */
const LARGE_AD = 242_500;

/**
 * Count a view once the ad has rendered in a real (not prerendered) page, and a viewable
 * impression once it has been on screen for a continuous second.
 */
export function useImpression(client: AdClient, ad: Ad, rendered: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!rendered || !element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: IntersectionObserver | undefined;
    let onScreen = false;
    const settle = () => {
      clearTimeout(timer);
      if (onScreen && !document.hidden) {
        timer = setTimeout(() => {
          client.track('viewable', ad);
          observer?.disconnect();
        }, 1000);
      }
    };
    const start = () => {
      client.track('view', ad);
      const threshold = element.offsetWidth * element.offsetHeight > LARGE_AD ? 0.3 : 0.5;
      observer = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry.intersectionRatio >= threshold;
          settle();
        },
        { threshold },
      );
      observer.observe(element);
      document.addEventListener('visibilitychange', settle);
    };
    const prerendering = (document as Document & { prerendering?: boolean }).prerendering;
    if (prerendering) document.addEventListener('prerenderingchange', start, { once: true });
    else start();
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', settle);
      document.removeEventListener('prerenderingchange', start);
    };
  }, [client, ad, rendered]);
  return ref;
}

const media: CSSProperties = { display: 'block', maxWidth: '100%', height: 'auto', margin: '0 auto' };

/** Fixed-size HTML creatives are scaled down to fit narrow columns, keeping layout height correct. */
function Frame({ client, ad }: { client: AdClient; ad: Ad }) {
  const holder = useRef<HTMLDivElement>(null);
  const width = ad.width ?? 300;
  const height = ad.height ?? 250;
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = holder.current!;
    const observer = new ResizeObserver(() => setScale(Math.min(1, element.clientWidth / width) || 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div ref={holder} style={{ width: '100%', maxWidth: width, margin: '0 auto', height: height * scale, overflow: 'hidden' }}>
      <iframe
        title={ad.name}
        src={client.url(ad.frame!)}
        width={width}
        height={height}
        scrolling="no"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        style={{ border: 0, transform: `scale(${scale})`, transformOrigin: 'top left' }}
      />
    </div>
  );
}

function Carousel({ client, ad }: { client: AdClient; ad: Ad }) {
  const slides = ad.slides ?? [];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (slides.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % slides.length), 4000);
    return () => clearInterval(timer);
  }, [slides.length]);
  return <img key={index} className="lr-anim-fade" src={client.url(slides[index] ?? '')} alt={ad.alt ?? ad.name} style={media} />;
}

function Content({ client, ad, onRendered }: { client: AdClient; ad: Ad; onRendered: () => void }): ReactNode {
  if (ad.type === 'video') {
    return (
      <video autoPlay muted loop playsInline poster={ad.image && client.url(ad.image)} src={ad.video} onLoadedData={onRendered} onError={onRendered} style={media} />
    );
  }
  if (ad.type === 'carousel') return <Carousel client={client} ad={ad} />;
  if (ad.type === 'native') {
    return (
      <span style={{ display: 'flex', gap: 12, alignItems: 'flex-start', textAlign: 'left' }}>
        {ad.image && <img src={client.url(ad.image)} alt="" style={{ width: 96, height: 'auto', flex: 'none' }} />}
        <span style={{ display: 'block' }}>
          <strong style={{ display: 'block' }}>{ad.headline}</strong>
          {ad.body && <span style={{ display: 'block' }}>{ad.body}</span>}
          {ad.cta && <span style={{ display: 'block', textDecoration: 'underline', marginTop: 4 }}>{ad.cta}</span>}
        </span>
      </span>
    );
  }
  return (
    <picture>
      {ad.mobileImage && <source media="(max-width: 640px)" srcSet={client.url(ad.mobileImage)} />}
      <img
        src={client.url(ad.image ?? '')}
        alt={ad.alt ?? ad.name}
        width={ad.width}
        height={ad.height}
        onLoad={onRendered}
        style={media}
      />
    </picture>
  );
}

export function Creative({ client, ad, onAdClick }: { client: AdClient; ad: Ad; onAdClick?: AdClickHandler }) {
  // Images and video count once they have loaded; a broken creative is not a view.
  const waits = ad.type === 'image' || ad.type === 'video';
  const [loaded, setLoaded] = useState(false);
  const ref = useImpression(client, ad, waits ? loaded : true);

  const hover = () => client.track('hover', ad);
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onAdClick?.(ad, event);
    // The tracked link counts the click; if the page took over, report it here instead.
    if (event.defaultPrevented) client.track('click', ad);
  };
  const content = <Content client={client} ad={ad} onRendered={() => setLoaded(true)} />;

  return (
    <div ref={ref} onMouseEnter={hover} onTouchStart={hover}>
      {ad.type === 'html' ? (
        <Frame client={client} ad={ad} />
      ) : ad.href || onAdClick ? (
        <a
          href={ad.href ? client.url(ad.href) : '#'}
          target="_blank"
          rel="noopener sponsored"
          onClick={click}
          style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}
        >
          {content}
        </a>
      ) : (
        content
      )}
    </div>
  );
}
