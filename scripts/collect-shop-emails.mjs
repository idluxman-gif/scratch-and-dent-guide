#!/usr/bin/env node
/**
 * Growth plan G8: collect public shop email addresses.
 *
 * For each listed shop with a website: open the home page and one contact
 * page, take public email addresses, save to a local CSV OUTSIDE the repo.
 * Polite: 1 request per second, clear user agent, robots.txt respected,
 * sites that block or fail are skipped.
 *
 * Usage (from the repo root):
 *   node scripts/collect-shop-emails.mjs --site sad --out C:/Users/idolu/dev/shop-contacts-sad.csv
 *   node scripts/collect-shop-emails.mjs --site sf  --out C:/Users/idolu/dev/shop-contacts-sf.csv
 *   add --limit 20 for a short test run; a re-run resumes from <out>.progress.json
 *
 * Load the result into the database (contact:{site}:{id}):
 *   node scripts/collect-shop-emails.mjs --site sad --load C:/Users/idolu/dev/shop-contacts-sad.csv --env <file with KV_REST_API_URL / KV_REST_API_TOKEN>
 *
 * The CSV holds business contact data. Keep it out of git and out of .md files.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));

const SITE = args.site === 'sf' ? 'sf' : 'sad';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = SITE === 'sf'
  ? 'Mozilla/5.0 (compatible; ShieldFinderBot/1.0; +https://www.shieldfinder.com/about/)'
  : 'Mozilla/5.0 (compatible; ScratchAndDentGuideBot/1.0; +https://www.scratchanddentguide.com/about)';
const DELAY_MS = 1000;
const TIMEOUT_MS = 12000;
const MAX_BYTES = 1_500_000;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function loadShops() {
  const file = SITE === 'sf' ? 'src/data/shops.js' : 'src/data/stores.js';
  const mod = await import(pathToFileURL(path.join(ROOT, file)).href);
  return SITE === 'sf' ? mod.shops : mod.stores;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function siteOrigin(raw) {
  if (!raw) return null;
  try {
    let u = String(raw).trim();
    try { u = decodeURIComponent(u); } catch { /* keep */ }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const url = new URL(u);
    if (/facebook\.com|instagram\.com|yelp\.com|google\.|linktr\.ee|business\.site/i.test(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

const lastHit = { t: 0 };
async function politeFetch(url) {
  const wait = lastHit.t + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.t = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.5' }, redirect: 'follow', signal: ctrl.signal });
    if (!res.ok) return { status: res.status, text: '' };
    const type = res.headers.get('content-type') || '';
    if (!/text|html|xml|plain/i.test(type)) return { status: res.status, text: '' };
    const reader = res.body.getReader();
    let size = 0; const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length; chunks.push(value);
      if (size > MAX_BYTES) { ctrl.abort(); break; }
    }
    return { status: res.status, text: Buffer.concat(chunks).toString('utf8'), finalUrl: res.url };
  } catch (err) {
    return { status: 0, text: '', error: err?.name || 'error' };
  } finally {
    clearTimeout(timer);
  }
}

async function robotsAllows(origin) {
  const r = await politeFetch(origin + '/robots.txt');
  if (!r.text) return true;
  let applies = false, disallowAll = false;
  for (const line of r.text.split(/\r?\n/)) {
    const l = line.replace(/#.*/, '').trim();
    const m = l.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, k, v] = m;
    if (/^user-agent$/i.test(k)) applies = v === '*' || UA.toLowerCase().includes(v.toLowerCase());
    else if (applies && /^disallow$/i.test(k) && v.trim() === '/') disallowAll = true;
  }
  return !disallowAll;
}

const JUNK = /\.(png|jpe?g|gif|svg|webp|css|js)$|@(example|domain|email|yourdomain|sentry|sentry-next|wixpress|godaddy|mysite|company)\.|^(name|user|your|email|info@example)|u00|%|\.\./i;

function decodeCf(hex) {
  try {
    const key = parseInt(hex.slice(0, 2), 16);
    let out = '';
    for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    return out;
  } catch { return ''; }
}

function extractEmails(html) {
  const found = new Set();
  const add = e => {
    const v = String(e).trim().toLowerCase().replace(/^mailto:/, '').split('?')[0];
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/.test(v) && v.length < 80 && !JUNK.test(v)) found.add(v);
  };
  for (const m of html.matchAll(/mailto:([^"'>\s]+)/gi)) { try { add(decodeURIComponent(m[1])); } catch { add(m[1]); } }
  for (const m of html.matchAll(/data-cfemail="([0-9a-f]+)"/gi)) add(decodeCf(m[1]));
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  for (const m of text.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi)) add(m[0]);
  if (args.pass2) {
    // "name [at] domain [dot] com", "name (at) domain.com", "name AT domain DOT com"
    const AT = String.raw`\s*(?:\[at\]|\(at\)|\{at\}|\sat\s)\s*`;
    const DOT = String.raw`\s*(?:\[dot\]|\(dot\)|\{dot\}|\sdot\s|\.)\s*`;
    const re = new RegExp(String.raw`([a-z0-9._%+-]+)${AT}([a-z0-9-]+(?:${DOT}[a-z0-9-]+)*${DOT}[a-z]{2,24})\b`, 'gi');
    for (const m of text.matchAll(re)) add(`${m[1]}@${m[2].replace(new RegExp(DOT, 'gi'), '.')}`);
  }
  return [...found];
}

function contactLinks(html, origin) {
  const links = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1]; const label = m[2].replace(/<[^>]+>/g, ' ');
    if (!/contact|about|location|store-info|reach/i.test(href + ' ' + label)) continue;
    try {
      const u = new URL(href, origin);
      if (u.origin === origin && !links.includes(u.href)) links.push(u.href);
    } catch { /* skip */ }
  }
  return links.sort((a, b) => (/contact/i.test(b) ? 1 : 0) - (/contact/i.test(a) ? 1 : 0)).slice(0, args.pass2 ? 3 : 1);
}

// Pass 2 reads "name [at] domain" text, which can match normal words. Keep real-looking addresses only.
const REAL_TLD = /\.(com|net|org|us|biz|info|co|store|shop|io|me|pro|services|appliances|repair|email)$/;
export function plausibleEmail(e) {
  const [local, domain] = String(e).split('@');
  if (!local || !domain || /^www\./.test(domain) || !REAL_TLD.test(domain)) return false;
  return domain.split('.').every(l => l && !/^\d+(-\d+)*$/.test(l));
}

function bestEmail(emails, origin) {
  emails = emails.filter(plausibleEmail);
  const host = new URL(origin).hostname.replace(/^www\./, '');
  const base = host.split('.').slice(-2).join('.');
  const score = e => {
    let s = 0;
    if (e.endsWith('@' + host) || e.endsWith('.' + base) || e.endsWith('@' + base)) s += 10;
    if (/^(info|sales|contact|hello|office|store|service)@/.test(e)) s += 3;
    if (/^(noreply|no-reply|donotreply|privacy|careers|jobs|hr|webmaster|admin|support@wix|abuse)@/.test(e)) s -= 8;
    return s;
  };
  return [...emails].sort((a, b) => score(b) - score(a))[0] || '';
}

async function collect() {
  const out = args.out;
  if (!out) throw new Error('--out <csv path outside the repo> is required');
  if (path.resolve(out).startsWith(ROOT)) throw new Error('--out must be outside the repo');
  const progressFile = out + '.progress.json';
  const progress = fs.existsSync(progressFile) ? JSON.parse(fs.readFileSync(progressFile, 'utf8')) : {};

  const shops = await loadShops();
  const byOrigin = new Map();
  for (const s of shops) {
    const o = siteOrigin(s.w);
    if (!o) continue;
    if (!byOrigin.has(o)) byOrigin.set(o, []);
    byOrigin.get(o).push(s);
  }
  const origins = [...byOrigin.keys()];
  const limit = args.limit ? Number(args.limit) : origins.length;
  console.log(`[${SITE}] shops ${shops.length}, with website ${shops.filter(s => s.w).length}, unique sites ${origins.length}, this run ${Math.min(limit, origins.length)}`);

  let done = 0;
  for (const origin of origins.slice(0, limit)) {
    if (progress[origin]) { done++; continue; }
    let result = { emails: [], source: '', note: '' };
    if (!(await robotsAllows(origin))) {
      result.note = 'robots-block';
    } else {
      const home = await politeFetch(origin + '/');
      if (!home.text) {
        result.note = `home-${home.status || home.error}`;
      } else {
        result.emails = extractEmails(home.text);
        result.source = origin + '/';
        if (!result.emails.length) {
          for (const link of contactLinks(home.text, new URL(home.finalUrl || origin).origin)) {
            const page = await politeFetch(link);
            const emails = page.text ? extractEmails(page.text) : [];
            if (emails.length) { result.emails = emails; result.source = link; break; }
          }
        }
        if (!result.emails.length) result.note = 'no-email';
      }
    }
    progress[origin] = result;
    done++;
    if (done % 10 === 0) {
      fs.writeFileSync(progressFile, JSON.stringify(progress));
      const withEmail = Object.values(progress).filter(r => r.emails.length).length;
      console.log(`[${SITE}] ${done}/${Math.min(limit, origins.length)} sites, ${withEmail} with email`);
    }
  }
  fs.writeFileSync(progressFile, JSON.stringify(progress));

  const lines = ['id,name,city,state,email,source_page,all_emails'];
  let shopsWithEmail = 0;
  const notes = {};
  for (const [origin, list] of byOrigin) {
    const r = progress[origin];
    if (!r) continue;
    if (r.note) notes[r.note.replace(/-\d+$/, '')] = (notes[r.note.replace(/-\d+$/, '')] || 0) + 1;
    if (!r.emails.length) continue;
    const email = bestEmail(r.emails, origin);
    for (const s of list) {
      shopsWithEmail++;
      lines.push([s.i, s.n, s.c, s.s, email, r.source, r.emails.join(' ')].map(csvCell).join(','));
    }
  }
  fs.writeFileSync(out, lines.join('\n') + '\n');
  const sitesWithEmail = Object.values(progress).filter(r => r.emails.length).length;
  console.log(`[${SITE}] DONE. sites checked ${Object.keys(progress).length}, sites with email ${sitesWithEmail}, shops with email ${shopsWithEmail} of ${shops.filter(s => s.w).length} with website. Notes: ${JSON.stringify(notes)}`);
  console.log(`[${SITE}] CSV: ${out}`);
}

/**
 * Second pass (N4): only sites where pass 1 loaded the home page but found no email.
 * Reads up to 3 contact/about/location links plus common paths, footer mailto and
 * "name [at] domain" text. Same politeness rules. Writes ONLY new shops to --out.
 *   node scripts/collect-shop-emails.mjs --site sad --pass2 --from C:/Users/idolu/dev/shop-contacts-sad.csv --out C:/Users/idolu/dev/shop-contacts-sad-pass2.csv
 */
async function collectPass2() {
  const out = args.out;
  const from = args.from;
  if (!out || !from) throw new Error('--from <pass 1 csv> and --out <new csv> are required');
  if (path.resolve(out).startsWith(ROOT)) throw new Error('--out must be outside the repo');
  const p1 = JSON.parse(fs.readFileSync(from + '.progress.json', 'utf8'));
  const progressFile = out + '.progress.json';
  const progress = fs.existsSync(progressFile) ? JSON.parse(fs.readFileSync(progressFile, 'utf8')) : {};
  const shops = await loadShops();
  const byOrigin = new Map();
  for (const s of shops) {
    const o = siteOrigin(s.w);
    if (!o) continue;
    if (!byOrigin.has(o)) byOrigin.set(o, []);
    byOrigin.get(o).push(s);
  }
  // pass 1 never saw these sites (new stores) or saw them without an email
  const todo = [...byOrigin.keys()].filter(o => !p1[o] || (!p1[o].emails.length && !/robots-block/.test(p1[o].note || '')));
  console.log(`[${SITE}] pass 2: ${todo.length} sites to check`);
  let done = 0;
  for (const origin of todo) {
    if (progress[origin]) { done++; continue; }
    let result = { emails: [], source: '', note: '' };
    if (!(await robotsAllows(origin))) result.note = 'robots-block';
    else {
      const home = await politeFetch(origin + '/');
      const base = home.text ? new URL(home.finalUrl || origin).origin : origin;
      const pages = [];
      if (home.text) {
        result.emails = extractEmails(home.text);
        result.source = origin + '/';
        pages.push(...contactLinks(home.text, base));
      }
      for (const p of ['/contact', '/contact-us', '/about', '/about-us']) {
        const u = base + p;
        if (!pages.some(x => x.replace(/\/$/, '') === u)) pages.push(u);
      }
      for (const link of pages.slice(0, 5)) {
        if (result.emails.length) break;
        const page = await politeFetch(link);
        const emails = page.text ? extractEmails(page.text) : [];
        if (emails.length) { result.emails = emails; result.source = link; }
      }
      if (!result.emails.length) result.note = home.text ? 'no-email' : `home-${home.status || home.error}`;
    }
    progress[origin] = result;
    done++;
    if (done % 10 === 0) {
      fs.writeFileSync(progressFile, JSON.stringify(progress));
      console.log(`[${SITE}] pass 2: ${done}/${todo.length} sites, ${Object.values(progress).filter(r => r.emails.length).length} with email`);
    }
  }
  fs.writeFileSync(progressFile, JSON.stringify(progress));
  const lines = ['id,name,city,state,email,source_page,all_emails'];
  let n = 0;
  for (const origin of todo) {
    const r = progress[origin];
    if (!r?.emails.length) continue;
    const email = bestEmail(r.emails, origin);
    if (!email) continue;
    for (const s of byOrigin.get(origin)) { n++; lines.push([s.i, s.n, s.c, s.s, email, r.source, r.emails.join(' ')].map(csvCell).join(',')); }
  }
  fs.writeFileSync(out, lines.join('\n') + '\n');
  console.log(`[${SITE}] pass 2 DONE. sites ${todo.length}, sites with new email ${Object.values(progress).filter(r => r.emails.length).length}, shops with new email ${n}. CSV: ${out}`);
}

async function load() {
  const csv = args.load;
  if (!args.env) throw new Error('--env <file> is required');
  for (const line of fs.readFileSync(args.env, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
  const { kv } = await import('@vercel/kv');
  const rows = parseCsv(fs.readFileSync(csv, 'utf8')).slice(1).filter(r => r.length >= 5 && r[4]);
  let n = 0;
  for (const [id, , , , email, source] of rows) {
    const key = `contact:${SITE}:${id}`;
    const existing = await kv.get(key);
    if (existing?.source === 'claim') continue; // never overwrite an owner-verified email
    await kv.set(key, { email, source: 'website', page: source, at: new Date().toISOString() });
    n++;
  }
  console.log(`[${SITE}] loaded ${n} contact keys (contact:${SITE}:{id})`);
}

(args.load ? load() : args.pass2 ? collectPass2() : collect()).catch(err => { console.error(err.message || err); process.exit(1); });
