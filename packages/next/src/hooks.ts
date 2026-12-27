'use client';

import { useCallback, useEffect, useId, useState, useSyncExternalStore } from 'react';
import type { Ad, EventKind, SlotState } from './client.js';
import { useAdClient } from './provider.js';

export interface UseAdsOptions {
  count?: number;
  /** Set false to hold the request, for example until the zone is near the viewport. */
  enabled?: boolean;
}

/** Headless access to a zone, for custom layouts. You are responsible for calling `track`. */
export function useAds(zone: string, { count, enabled = true }: UseAdsOptions = {}) {
  const client = useAdClient();
  const id = useId();
  const [state, setState] = useState<SlotState>({ status: 'loading' });

  useEffect(() => {
    if (!enabled) return;
    return client.register(id, { zone, count }, setState);
  }, [client, id, zone, count, enabled]);

  const track = useCallback((kind: EventKind, ad: Ad, name?: string) => client.track(kind, ad, name), [client]);
  const url = useCallback((value: string) => client.url(value), [client]);
  const refresh = useCallback(() => client.refresh(id), [client, id]);
  return { ...state, state, track, url, refresh };
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
