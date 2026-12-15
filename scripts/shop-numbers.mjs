#!/usr/bin/env node
/**
 * "Your numbers" list for stores (base for growth plan G12). DRY RUN ONLY: this script sends nothing.
 *
 * Reads the own counters stat:sad:{storeId}:{YYYYMM}:{kind} (counting started 2026-11-29):
 *   view = page views, call = phone clicks, web = website clicks,
 *   lead = customer requests sent from the store page, fwd = requests forwarded to the store.
 * (Direction clicks are not counted on the site, so there is no column for them.)
 *
 * One row per store that
 *   - has a usable contact address: got the claim email (claimmail:store:{id}),
 *     the address did not fail the check (claimmail:bad) and is not on the stop list (stop:{email},
 *     bounces and unsubscribes land there), or
 *   - got a forwarded request (fwd > 0).
 *
 * Output: a table in the terminal and a CSV with store ids, places and counts only
 * (no emails, no names of people).
 *
 *   node scripts/shop-numbers.mjs --env <file> --dry-run [--from 202611] [--to 202612] [--out <csv path>]
 *
 * The env file needs KV_REST_API_URL and KV_REST_API_TOKEN. Never commit that file.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) { args[a.slice(2)] = next; i++; } else args[a.slice(2)] = true;
}
if (!args['dry-run']) { console.error('Only --dry-run exists for now. Nothing is sent by this script.'); process.exit(1); }
if (!args.env) { console.error('--env <file> is required'); process.exit(1); }
for (const line of fs.readFileSync(args.env, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const today = new Date().toISOString().slice(0, 10);
const FROM = String(args.from || '202611');
const TO = String(args.to || new Date().toISOString().slice(0, 7).replace('-', ''));
const OUT = args.out || path.resolve(ROOT, '..', `shop-numbers-${today}.csv`);
const inRange = m => m >= FROM && m <= TO;

const { kv } = await import('@vercel/kv');
const { stores } = await import(pathToFileURL(path.join(ROOT, 'src/data/stores.js')).href);
const byId = new Map(stores.map(s => [String(s.i), s]));

async function scanAll(match) {
  const keys = [];
  let cursor = 0;
  do {
    const [next, batch] = await kv.scan(cursor, { match, count: 1000 });
    cursor = Number(next);
    keys.push(...batch);
  } while (cursor !== 0);
  return keys;
}
async function mgetAll(keys) {
  const out = [];
  for (let i = 0; i < keys.length; i += 200) out.push(...(await kv.mget(...keys.slice(i, i + 200))));
  return out;
}

// 1. Counters per store and site totals.
const KINDS = ['view', 'call', 'web', 'lead', 'fwd'];
const statKeys = (await scanAll('stat:sad:*')).filter(k => {
  const p = k.split(':');
  return p.length === 5 && /^\d+$/.test(p[2]) && inRange(p[3]) && KINDS.includes(p[4]);
});
const statVals = await mgetAll(statKeys);
const counts = new Map();
const totals = Object.fromEntries(KINDS.map(k => [k, 0]));
statKeys.forEach((k, i) => {
  const [, , id, , kind] = k.split(':');
  const n = Number(statVals[i] || 0);
  if (!counts.has(id)) counts.set(id, Object.fromEntries(KINDS.map(x => [x, 0])));
  counts.get(id)[kind] += n;
  totals[kind] += n;
});
// General requests (no store) are only in the state keys.
const reqKeys = (await scanAll('stat:sad:state:*')).filter(k => { const p = k.split(':'); return inRange(p[4]) && p[5] === 'request'; });
const generalRequests = (await mgetAll(reqKeys)).reduce((a, v) => a + Number(v || 0), 0);

// 2. Stores with a usable contact address (claim email went out, address not bad, not on the stop list).
const mailedKeys = await scanAll('claimmail:store:*');
const mailed = await mgetAll(mailedKeys);
const contactOk = new Set();
let mailedCount = 0, stopped = 0, bad = 0;
for (let i = 0; i < mailedKeys.length; i++) {
  const id = mailedKeys[i].split(':')[2];
  const rec = typeof mailed[i] === 'string' ? JSON.parse(mailed[i]) : mailed[i];
  const email = String(rec?.email || '').toLowerCase();
  if (!email) continue;
  mailedCount++;
  const [stop, isBad] = await kv.mget(`stop:${email}`, `claimmail:bad:${email}`);
  if (stop) { stopped++; continue; }
  if (isBad) { bad++; continue; }
  contactOk.add(id);
}

// 3. The list.
const zero = Object.fromEntries(KINDS.map(x => [x, 0]));
const ids = new Set([...contactOk, ...[...counts].filter(([, c]) => c.fwd > 0).map(([id]) => id)]);
const rows = [...ids].map(id => {
  const s = byId.get(id);
  const c = counts.get(id) || zero;
  return {
    store_id: Number(id),
    city: s?.c || '?',
    state: s?.s || '?',
    views: c.view,
    phone_clicks: c.call,
    website_clicks: c.web,
    requests_on_page: c.lead,
    requests_forwarded: c.fwd,
    contact_ok: contactOk.has(id) ? 'yes' : 'no',
  };
}).sort((a, b) => (b.phone_clicks + b.website_clicks) - (a.phone_clicks + a.website_clicks) || b.views - a.views || a.store_id - b.store_id);

const cols = ['store_id', 'city', 'state', 'views', 'phone_clicks', 'website_clicks', 'requests_on_page', 'requests_forwarded', 'contact_ok'];
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
fs.writeFileSync(OUT, [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\n') + '\n');

// 4. Terminal report.
const pad = (v, n) => String(v).padEnd(n).slice(0, n);
console.log(`DRY RUN. Nothing was sent. Counters ${FROM} to ${TO} (counting started 2026-11-29).`);
console.log(`Claim email went to ${mailedCount} stores: ${contactOk.size} usable, ${stopped} on the stop list (bounce/unsubscribe), ${bad} failed the address check.`);
console.log(`Stores in the list: ${rows.length} (usable contact ${rows.filter(r => r.contact_ok === 'yes').length}, forwarded request without usable contact ${rows.filter(r => r.contact_ok === 'no').length})`);
console.log(`  with 5+ views: ${rows.filter(r => r.views >= 5).length}`);
console.log(`  with 1+ phone or website click: ${rows.filter(r => r.phone_clicks + r.website_clicks > 0).length}`);
console.log(`  with 1+ forwarded request: ${rows.filter(r => r.requests_forwarded > 0).length}`);
console.log(`Site totals (all ${counts.size} stores with counters): views ${totals.view}, phone clicks ${totals.call}, website clicks ${totals.web}, requests on store pages ${totals.lead}, forwards ${totals.fwd}, general requests ${generalRequests}`);
console.log('');
console.log(`${pad('id', 6)}${pad('city', 22)}${pad('st', 4)}${pad('views', 7)}${pad('phone', 7)}${pad('web', 6)}${pad('req', 5)}${pad('fwd', 5)}contact`);
for (const r of rows) {
  console.log(`${pad(r.store_id, 6)}${pad(r.city, 22)}${pad(r.state, 4)}${pad(r.views, 7)}${pad(r.phone_clicks, 7)}${pad(r.website_clicks, 6)}${pad(r.requests_on_page, 5)}${pad(r.requests_forwarded, 5)}${r.contact_ok}`);
}
console.log('');
console.log(`CSV: ${OUT}`);
