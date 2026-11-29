#!/usr/bin/env node
/**
 * Monthly shop report (growth plan G12). Run on day 1 of each month.
 *
 * For each claimed (approved) or premium store: last month's views, phone clicks,
 * website clicks, customer requests, and the store's place in its city list.
 * One button: "Get the top place: $29/month".
 *
 *   node scripts/send-shop-reports.mjs --env <file> --dry-run              print only
 *   node scripts/send-shop-reports.mjs --env <file> --dry-run --ids 12,40  print any stores (preview)
 *   node scripts/send-shop-reports.mjs --env <file> --to-ido               every report goes to LEAD_NOTIFICATION_EMAIL_SAD
 *   node scripts/send-shop-reports.mjs --env <file> --send --yes           real send to the stores
 *   --month YYYYMM   (default: last month)
 *
 * The env file needs KV_REST_API_URL, KV_REST_API_TOKEN, RESEND_API_KEY, ADMIN_SECRET,
 * LEAD_NOTIFICATION_EMAIL_SAD, MAIL_POSTAL_ADDRESS. Never commit that file.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.scratchanddentguide.com';
const FROM = 'Scratch & Dent Guide <reports@scratchanddentguide.com>';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next && !next.startsWith('--')) { args[a.slice(2)] = next; i++; } else args[a.slice(2)] = true;
}
if (!args.env) { console.error('--env <file> is required'); process.exit(1); }
for (const line of fs.readFileSync(args.env, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const mode = args.send ? 'send' : args['to-ido'] ? 'to-ido' : 'dry-run';
if (mode === 'send' && !args.yes) { console.error('Real send needs --yes as well.'); process.exit(1); }
if (mode !== 'dry-run' && !process.env.MAIL_POSTAL_ADDRESS) { console.error('MAIL_POSTAL_ADDRESS is missing in the env file.'); process.exit(1); }

function lastMonthKey() {
  const d = new Date();
  const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  return p.toISOString().slice(0, 7).replace('-', '');
}
const MONTH = String(args.month || lastMonthKey());
const monthLabel = new Date(Date.UTC(+MONTH.slice(0, 4), +MONTH.slice(4) - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stopToken = e => crypto.createHmac('sha256', process.env.ADMIN_SECRET || '').update(e.toLowerCase()).digest('hex').slice(0, 32);
const unsubscribeUrl = e => `${SITE}/api/unsubscribe?e=${encodeURIComponent(e.toLowerCase())}&t=${stopToken(e)}`;

const { kv } = await import('@vercel/kv');
const data = await import(pathToFileURL(path.join(ROOT, 'src/data/stores.js')).href);
const { stores, stateNames, getStorePath } = data;

// Who gets a report.
const premiumKeys = await kv.keys('premium:sad:*');
const premiumRecs = premiumKeys.length ? await kv.mget(...premiumKeys) : [];
const premium = new Map();
premiumKeys.forEach((k, i) => { const r = premiumRecs[i]; if (r?.active) premium.set(Number(k.split(':')[2]), r); });
const claimKeys = await kv.keys('claim:sad:*');
const claimRecs = claimKeys.length ? await kv.mget(...claimKeys) : [];
const claimed = new Map();
claimKeys.forEach((k, i) => { const parts = k.split(':'); if (parts.length === 3 && claimRecs[i]?.status === 'approved') claimed.set(Number(parts[2]), claimRecs[i]); });

let ids = args.ids ? String(args.ids).split(',').map(Number) : [...new Set([...premium.keys(), ...claimed.keys()])];
if (args.ids && mode === 'send') { console.error('--ids is for previews only.'); process.exit(1); }
const list = ids.map(id => stores.find(s => s.i === id)).filter(Boolean);
if (!list.length) console.log(`No claimed or premium stores. Nothing to report for ${monthLabel}.`);
else await run();

async function run() {

const KINDS = ['view', 'call', 'web', 'lead', 'fwd'];
const keys = list.flatMap(s => KINDS.map(k => `stat:sad:${s.i}:${MONTH}:${k}`));
const vals = await kv.mget(...keys);
const stat = {};
list.forEach((s, i) => { stat[s.i] = Object.fromEntries(KINDS.map((k, j) => [k, Number(vals[i * KINDS.length + j] || 0)])); });

function cityPlace(store) {
  const city = stores.filter(s => s.s === store.s && s.c === store.c).sort((a, b) => {
    const ap = premium.has(a.i) ? 1 : 0, bp = premium.has(b.i) ? 1 : 0;
    return bp - ap || b.v - a.v;
  });
  return { place: city.findIndex(s => s.i === store.i) + 1, of: city.length };
}

function reportHtml(store, st, place, toEmail) {
  const isPremium = premium.has(store.i);
  const requests = st.lead + st.fwd;
  const row = (label, n) => `<tr><td style="padding:6px 16px 6px 0">${label}</td><td style="padding:6px 0;font-weight:700;font-size:18px">${n}</td></tr>`;
  return `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">
    <p>Hi,</p>
    <p>Here are the numbers for <strong>${esc(store.n)}</strong> on Scratch &amp; Dent Guide in ${esc(monthLabel)}:</p>
    <table cellpadding="0" cellspacing="0">
      ${row('People who opened your page', st.view)}
      ${row('Phone clicks', st.call)}
      ${row('Website clicks', st.web)}
      ${row('Customer requests', requests)}
    </table>
    <p>Your place in the ${esc(store.c)} list: <strong>${place.place} of ${place.of}</strong>.</p>
    ${isPremium
      ? '<p>Your Premium listing keeps you at the top. Thank you.</p>'
      : `<p><a href="${SITE}/upgrade?shopId=${store.i}" style="display:inline-block;background:#10B981;color:#fff;padding:12px 20px;border-radius:8px;font-weight:700;text-decoration:none">Get the top place: $29/month</a></p>`}
    <p>Your listing: <a href="${SITE}${getStorePath(store)}">${esc((SITE + getStorePath(store)).replace('https://', ''))}</a></p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
    <p style="font-size:12px;color:#6b7280;line-height:1.5;margin:0">Scratch &amp; Dent Guide<br>${esc(process.env.MAIL_POSTAL_ADDRESS || '[postal address]')}<br>
    You get this monthly report because you claimed your listing. Reply STOP to get no more email, or <a href="${unsubscribeUrl(toEmail)}" style="color:#6b7280">unsubscribe here</a>.</p>
  </div>`;
}

async function send(to, subject, html, unsubFor) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM, to: [to], subject, html, reply_to: process.env.LEAD_NOTIFICATION_EMAIL_SAD,
      headers: { 'List-Unsubscribe': `<${unsubscribeUrl(unsubFor)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  });
  const j = await res.json().catch(() => ({}));
  return res.ok ? { ok: true } : { ok: false, error: j.message || res.status };
}

console.log(`Shop reports for ${monthLabel} (${MONTH}), mode ${mode}, ${list.length} store(s)`);
console.log('id | store | city | views | calls | web | requests | place | type');
let sent = 0;
for (const s of list) {
  const st = stat[s.i];
  const place = cityPlace(s);
  const type = premium.has(s.i) ? 'premium' : claimed.has(s.i) ? 'claimed' : 'preview';
  console.log(`${s.i} | ${s.n} | ${s.c}, ${s.s} | ${st.view} | ${st.call} | ${st.web} | ${st.lead + st.fwd} | ${place.place}/${place.of} | ${type}`);
  if (mode === 'dry-run') continue;
  const owner = String(premium.get(s.i)?.ownerEmail || claimed.get(s.i)?.email || '').toLowerCase();
  if (mode === 'send') {
    if (!owner) { console.log('   skip: no owner email'); continue; }
    if (await kv.get(`stop:${owner}`)) { console.log('   skip: on stop list'); continue; }
    if (await kv.get(`report:sad:${s.i}:${MONTH}`)) { console.log('   skip: already sent'); continue; }
  }
  const to = mode === 'send' ? owner : process.env.LEAD_NOTIFICATION_EMAIL_SAD;
  const unsubFor = owner || to;
  const subject = `${mode === 'to-ido' ? '[TEST] ' : ''}${s.n}: your ${monthLabel} numbers on Scratch & Dent Guide`;
  const r = await send(to, subject, reportHtml(s, st, place, unsubFor), unsubFor);
  console.log(`   ${r.ok ? 'sent' : 'FAILED ' + r.error}${mode === 'to-ido' ? ' (to Ido)' : ''}`);
  if (r.ok) { sent++; if (mode === 'send') await kv.set(`report:sad:${s.i}:${MONTH}`, new Date().toISOString()); }
  await new Promise(r2 => setTimeout(r2, 600));
}
console.log(`Done. ${mode === 'dry-run' ? 'Nothing sent.' : `${sent} sent.`}`);
}
