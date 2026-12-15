import { stores } from '@/data/stores';
import { storeExtras } from '@/data/storeExtras';

/** Server-side helpers for store pages and the sitemap (2026-12-15). */

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const SITEMAP_MIN_REVIEWS = 10;

export function extrasFor(id) {
  return storeExtras[id] || {};
}

/** Distance in miles between two [lat, lng] points (great-circle). */
export function milesBetween(a, b) {
  const R = 3958.8;
  const rad = d => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Nearest stores with coordinates, outside the store's own city, up to maxMiles away. */
export function nearestStores(store, { limit = 5, maxMiles = 100 } = {}) {
  const here = extrasFor(store.i).g;
  if (!here) return [];
  const out = [];
  for (const s of stores) {
    if (s.i === store.i || (s.c === store.c && s.s === store.s)) continue;
    const g = extrasFor(s.i).g;
    if (!g) continue;
    const miles = milesBetween(here, g);
    if (miles <= maxMiles) out.push({ store: s, miles });
  }
  return out.sort((a, b) => a.miles - b.miles).slice(0, limit);
}

/** Miles from one store to another, or null when one has no coordinates. */
export function milesTo(from, to) {
  const a = extrasFor(from.i).g;
  const b = extrasFor(to.i).g;
  return a && b ? milesBetween(a, b) : null;
}

export function formatMiles(m) {
  if (m == null) return '';
  return m < 1 ? 'under 1 mi' : `${Math.round(m)} mi`;
}

/**
 * Real-data bar for the sitemap. A store page is listed when it has all of:
 * a phone number, a full week of Google opening hours, a Google rating from 10+ reviews,
 * and Google did not show it as "temporarily closed" (all from March 2026).
 * Other store pages stay live and linked, with no noindex. They are only left out of the sitemap.
 */
export function meetsSitemapBar(store) {
  const e = extrasFor(store.i);
  return Boolean(store.p) && Array.isArray(e.h) && e.h.length === 7 && store.v >= SITEMAP_MIN_REVIEWS && !e.tc;
}
