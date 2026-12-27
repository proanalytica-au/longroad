'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { AdClient, type ClientOptions } from './client.js';

const Context = createContext<AdClient | null>(null);

export function useAdClient(): AdClient {
  const client = useContext(Context);
  if (!client) throw new Error('Longroad components need an <AdProvider> above them');
  return client;
}

const CSS = `
@keyframes lr-fade{from{opacity:0}to{opacity:1}}
@keyframes lr-slide{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
.lr-anim-fade{animation:lr-fade .5s ease}
.lr-anim-slide{animation:lr-slide .45s ease}
@media (prefers-reduced-motion:reduce){.lr-anim-fade,.lr-anim-slide{animation:none}}
[data-longroad-audit] .lr-zone{outline:4px solid #2563eb;outline-offset:-4px;min-height:40px;position:relative}
[data-longroad-audit] .lr-zone::after{content:attr(data-zone);position:absolute;top:0;left:0;background:#2563eb;color:#fff;font:12px/1.6 monospace;padding:0 6px;z-index:2147483647}
`;

export interface AdProviderProps extends Omit<ClientOptions, 'fetch'> {
  /** Override the path used for rotation and keywords. Defaults to the current pathname. */
  path?: string;
  children: ReactNode;
}

export function AdProvider({ children, path, ...options }: AdProviderProps) {
  const [client] = useState(() => new AdClient(options));
  client.options = options;
  const pathname = usePathname();

  useEffect(() => {
    client.setPath(path ?? pathname ?? '/');
  }, [client, path, pathname]);

  useEffect(() => {
    // ?longroad_audit=1 outlines every zone with its key.
    if (new URLSearchParams(location.search).has('longroad_audit')) document.documentElement.dataset.longroadAudit = '';
  }, []);

  return (
    <Context.Provider value={client}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {children}
    </Context.Provider>
  );
}

/** Page-level keywords for targeting, such as an article's categories. */
export function AdKeywords({ keywords }: { keywords: string[] }) {
  const client = useAdClient();
  const id = useId();
  const joined = keywords.join(',');
  useEffect(() => {
    client.setKeywords(id, joined ? joined.split(',') : []);
    return () => client.setKeywords(id, null);
  }, [client, id, joined]);
  return null;
}
