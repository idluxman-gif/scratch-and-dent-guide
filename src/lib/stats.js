/**
 * Own counters per store (growth plan G3).
 * Key: stat:sad:{storeId}:{YYYYMM}:{kind}
 * State total: stat:sad:state:{ST}:{YYYYMM}:{kind}
 * kind: view | call | web | lead | fwd | request
 */

export const SITE_KEY = 'sad';
export const STAT_KINDS = ['view', 'call', 'web', 'lead', 'fwd', 'request'];

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|curl|wget|python|node-fetch|axios|go-http|java\//i;

export function isBot(userAgent) {
  if (!userAgent) return true;
  return BOT_RE.test(userAgent);
}

export function monthKey(date = new Date()) {
  return date.toISOString().slice(0, 7).replace('-', '');
}

export function previousMonthKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
  return monthKey(d);
}

async function getKv() {
  const { getKvClient } = await import('@/lib/kv');
  return getKvClient();
}

export async function addStat(storeId, kind, stateCode) {
  if (!STAT_KINDS.includes(kind)) return;
  try {
    const store = await getKv();
    const m = monthKey();
    const ops = [];
    if (storeId != null && storeId !== '') ops.push(store.incr(`stat:${SITE_KEY}:${storeId}:${m}:${kind}`));
    if (stateCode) ops.push(store.incr(`stat:${SITE_KEY}:state:${stateCode}:${m}:${kind}`));
    await Promise.all(ops);
  } catch (err) {
    console.error('[stats] incr error:', err?.message || err);
  }
}

export async function getStats(storeIds, months) {
  const store = await getKv();
  const keys = [];
  for (const id of storeIds) for (const m of months) for (const k of STAT_KINDS) keys.push([id, m, k]);
  if (!keys.length) return {};
  const values = await store.mget(...keys.map(([id, m, k]) => `stat:${SITE_KEY}:${id}:${m}:${k}`));
  const out = {};
  keys.forEach(([id, m, k], i) => {
    out[id] ??= {};
    out[id][m] ??= {};
    out[id][m][k] = Number(values[i] || 0);
  });
  return out;
}

export async function getStateViews(stateCode, month) {
  try {
    const store = await getKv();
    return Number((await store.get(`stat:${SITE_KEY}:state:${stateCode}:${month}:view`)) || 0);
  } catch {
    return 0;
  }
}
