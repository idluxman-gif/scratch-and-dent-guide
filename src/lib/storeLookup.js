import { stores, stateNames, getStorePath } from '@/data/stores';
import { SITE_DOMAIN } from '@/lib/mail';

export function findStoreById(id) {
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  return stores.find(s => s.i === n) || null;
}

/** QuoteForm sends the full state name; data uses the state code. */
export function findStoreByName(name, city, state) {
  if (!name) return null;
  const st = Object.keys(stateNames).find(c => c === state || stateNames[c] === state) || null;
  return stores.find(s => s.n === name && (!city || s.c === city) && (!st || s.s === st)) || null;
}

export function stateCodeOf(state) {
  if (!state) return null;
  return Object.keys(stateNames).find(c => c === state || stateNames[c].toLowerCase() === String(state).toLowerCase()) || null;
}

/** Up to n other stores: same city first, then same state, most reviews first. */
export function nearbyStores(store, n = 2) {
  const others = stores.filter(s => s.i !== store.i && s.s === store.s);
  const sameCity = others.filter(s => s.c === store.c).sort((a, b) => b.v - a.v);
  const rest = others.filter(s => s.c !== store.c).sort((a, b) => b.v - a.v);
  return [...sameCity, ...rest].slice(0, n);
}

export function storesInCity(stateCode, city) {
  return stores.filter(s => s.s === stateCode && s.c.toLowerCase() === String(city || '').toLowerCase());
}

export function storeUrl(store) {
  return `${SITE_DOMAIN}${getStorePath(store)}`;
}
