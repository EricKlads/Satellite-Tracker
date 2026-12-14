import type { OMMJsonObject } from 'satellite.js';

export const GROUPS: { id: string; label: string }[] = [
  { id: 'stations', label: 'Space stations' },
  { id: 'visual', label: 'Brightest (visual)' },
  { id: 'starlink', label: 'Starlink' },
  { id: 'oneweb', label: 'OneWeb' },
  { id: 'gps-ops', label: 'GPS operational' },
  { id: 'galileo', label: 'Galileo' },
  { id: 'weather', label: 'Weather' },
  { id: 'noaa', label: 'NOAA' },
  { id: 'geo', label: 'Geostationary' },
  { id: 'science', label: 'Science' },
  { id: 'last-30-days', label: 'Launched last 30 days' },
];

const CACHE_NAME = 'celestrak-gp-v1';
const TTL_MS = 2 * 60 * 60 * 1000; // 2 hours: CelesTrak rate-limits frequent downloads
const FETCHED_AT = 'x-fetched-at';

// In dev, go through the Vite proxy; in production, hit CelesTrak directly.
const BASE = import.meta.env.DEV ? '/celestrak' : 'https://celestrak.org';

export interface GroupData {
  records: OMMJsonObject[];
  fetchedAt: Date;
  fromCache: boolean;
  stale: boolean;
}

function urlFor(group: string): string {
  return `${BASE}/NORAD/elements/gp.php?GROUP=${encodeURIComponent(group)}&FORMAT=json`;
}

async function openCache(): Promise<Cache | null> {
  try {
    return 'caches' in window ? await caches.open(CACHE_NAME) : null;
  } catch {
    return null; // e.g. insecure context
  }
}

async function readCached(cache: Cache | null, key: string) {
  const res = await cache?.match(key);
  if (!res) return null;
  const fetchedAt = new Date(Number(res.headers.get(FETCHED_AT)) || 0);
  const records = (await res.json()) as OMMJsonObject[];
  return { records, fetchedAt };
}

/**
 * Fetch GP (OMM JSON) for a CelesTrak group, cached for 2 hours in the Cache
 * API (localStorage is too small for groups like Starlink). If the network
 * request fails or CelesTrak refuses it, stale cached data is used instead.
 */
export async function fetchGroup(group: string): Promise<GroupData> {
  const key = urlFor(group);
  const cache = await openCache();
  const cached = await readCached(cache, key);

  if (cached && Date.now() - cached.fetchedAt.getTime() < TTL_MS) {
    return { ...cached, fromCache: true, stale: false };
  }

  try {
    const res = await fetch(key);
    const text = await res.text();
    if (!res.ok) throw new Error(`CelesTrak ${res.status}: ${text.slice(0, 200)}`);

    let records: OMMJsonObject[];
    try {
      records = JSON.parse(text);
    } catch {
      // CelesTrak answers with plain text for errors / "no new data" responses.
      throw new Error(`CelesTrak: ${text.slice(0, 200)}`);
    }
    if (!Array.isArray(records)) throw new Error('CelesTrak: unexpected response');

    const fetchedAt = new Date();
    await cache?.put(
      key,
      new Response(text, {
        headers: { 'content-type': 'application/json', [FETCHED_AT]: String(fetchedAt.getTime()) },
      }),
    );
    return { records, fetchedAt, fromCache: false, stale: false };
  } catch (err) {
    if (cached) {
      console.warn('Using stale CelesTrak cache:', err);
      return { ...cached, fromCache: true, stale: true };
    }
    throw err;
  }
}
