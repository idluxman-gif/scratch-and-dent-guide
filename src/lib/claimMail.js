import { stores, stateNames } from '@/data/stores';
import { getKvClient } from '@/lib/kv';
import { getPremiumIds } from '@/lib/premium';
import { esc, sendEmail, addStop, unsubscribeUrl, unsubscribeHeaders, SITE_DOMAIN } from '@/lib/mail';
import { storeUrl } from '@/lib/storeLookup';
import { siteHost } from '@/lib/claimFlow';
import { getStats, previousMonthKey } from '@/lib/stats';
import dns from 'dns';

/**
 * "Claim your free listing" email to stores (growth plan G15). SAD only.
 *
 * Env:
 *   CLAIM_EMAIL=on            master switch for the daily job (default OFF)
 *   CLAIM_EMAIL_START=YYYY-MM-DD  first day the job may send (New York date)
 *   CLAIM_FROM                sender on a sub-domain, e.g. "Scratch & Dent Guide <hello@team.scratchanddentguide.com>"
 *   CLAIM_REPLY_TO            where replies go (default LEAD_NOTIFICATION_EMAIL_SAD; info@ bounces today)
 *   MAIL_POSTAL_ADDRESS       required (US CAN-SPAM)
 *
 * KV keys:
 *   claimmail:paused            {at, reason}  -> job does nothing until "resume"
 *   claimmail:stats             {sent, bounced, complained}  FIRST emails only (133/9/0 on 2026-12-15)
 *   claimmail:fstats            {sent, bounced, complained}  FOLLOW-UPS only (from 2026-12-15)
 *   claimmail:pending           [{id, email, store, at}]  sends still being checked for bounces
 *   claimmail:sent:{email}      {id, store, at}  each address once
 *   claimmail:store:{storeId}   {email, at}      store was emailed (to count claims later)
 *   claimmail:run:{YYYY-MM-DD}  {count, states}  one run per day
 *   claimmail:bad:{email}       {reason, at}     address failed the check (no mail server / placeholder): never sent
 *
 * CLAIM_BOUNCE_RULE=literal (default OFF): pause at the 6th bounce while under 100 sent, then over 5 in 100.
 */

export const DAILY_MAX = 30;
export const STATE_ORDER = ['MN', 'MI', 'WI', 'MO', 'KY', 'CA', 'OH', 'GA'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function nyDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); // YYYY-MM-DD
}
export function nyWeekday(d = new Date()) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(d);
}

export function claimSender() {
  const from = process.env.CLAIM_FROM || '';
  if (!from || /leads@/i.test(from)) return null;
  return from;
}

/**
 * Reply-To for claim emails and follow-ups. When the inbound webhook runs (RESEND_INBOUND_SECRET set),
 * replies go to hello@scratchanddentguide.com: the webhook applies "Reply STOP" and forwards the rest
 * to the lead mailbox with reply-to = the shop. Without the webhook: CLAIM_REPLY_TO / lead mailbox as before.
 */
export const INBOUND_REPLY_TO = 'hello@scratchanddentguide.com';
export function claimReplyTo() {
  if (process.env.RESEND_INBOUND_SECRET) return INBOUND_REPLY_TO;
  return process.env.CLAIM_REPLY_TO || process.env.LEAD_NOTIFICATION_EMAIL_SAD || undefined;
}

export function claimUrl(store) {
  return `${SITE_DOMAIN}/claim?shopId=${store.i}`;
}

/** Subject + bodies. Plain and short on purpose. */
export function claimEmail(store, toEmail, { test = false } = {}) {
  const address = process.env.MAIL_POSTAL_ADDRESS || (test ? '[POSTAL ADDRESS: set MAIL_POSTAL_ADDRESS]' : '');
  if (!address) return null;
  const state = stateNames[store.s] || store.s;
  const listing = storeUrl(store);
  const claim = claimUrl(store);
  const stop = unsubscribeUrl(toEmail);
  const subject = `${store.n} is listed on Scratch & Dent Guide`;
  const text = [
    'Hi,',
    '',
    `${store.n} in ${store.c} is listed on Scratch & Dent Guide, a free directory of scratch and dent appliance stores. Shoppers in ${state} use it to find stores like yours and call them.`,
    '',
    'You can claim your listing for free. Then you can correct your details, show "Owner verified" on your page, and get customer requests sent straight to you.',
    '',
    `Your listing: ${listing}`,
    `Claim it free: ${claim}`,
    '',
    'Thank you,',
    'Scratch & Dent Guide',
    '',
    '--',
    'Scratch & Dent Guide',
    address,
    `Reply STOP to get no more email, or unsubscribe here: ${stop}`,
  ].join('\n');
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">
    <p>Hi,</p>
    <p>${esc(store.n)} in ${esc(store.c)} is listed on Scratch &amp; Dent Guide, a free directory of scratch and dent appliance stores. Shoppers in ${esc(state)} use it to find stores like yours and call them.</p>
    <p>You can claim your listing for free. Then you can correct your details, show &ldquo;Owner verified&rdquo; on your page, and get customer requests sent straight to you.</p>
    <p>Your listing: <a href="${listing}?ref=claim-email">${esc(listing.replace('https://', ''))}</a><br>
    Claim it free: <a href="${claim}">${esc(claim.replace('https://', ''))}</a></p>
    <p>Thank you,<br>Scratch &amp; Dent Guide</p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
    <p style="font-size:12px;color:#6b7280;line-height:1.5;margin:0">Scratch &amp; Dent Guide<br>${esc(address)}<br>
    Reply STOP to get no more email, or <a href="${stop}" style="color:#6b7280">unsubscribe here</a>.</p>
  </div>`;
  return { subject, text, html };
}

export async function sendClaimEmail(store, toEmail, { test = false, testTo = '' } = {}) {
  const from = claimSender();
  if (!from) return { ok: false, error: 'CLAIM_FROM not set (or uses leads@)' };
  const mail = claimEmail(store, toEmail, { test });
  if (!mail) return { ok: false, error: 'no MAIL_POSTAL_ADDRESS' };
  return sendEmail({
    from,
    to: test ? testTo : toEmail,
    replyTo: claimReplyTo(),
    subject: `${test ? '[TEST] ' : ''}${mail.subject}`,
    html: mail.html,
    text: mail.text,
    headers: unsubscribeHeaders(toEmail),
  });
}

/** Stores to email next, in G15 order. Each address once; skips stop list, claimed and premium stores. */
export async function nextCandidates(limit = DAILY_MAX) {
  const kv = getKvClient();
  const ids = stores.map(s => s.i);
  const contacts = await kv.mget(...ids.map(i => `contact:sad:${i}`));
  let pool = [];
  stores.forEach((s, k) => {
    const rec = contacts[k];
    const email = String((typeof rec === 'string' ? rec : rec?.email) || '').toLowerCase();
    if (!EMAIL_RE.test(email)) return;
    if (rec && typeof rec === 'object' && rec.source === 'claim') return;
    pool.push({ store: s, email });
  });
  if (!pool.length) return [];
  const premium = new Set((await getPremiumIds()).map(String));
  const [claims, emailed, sentTo, stopped, bad] = await Promise.all([
    kv.mget(...pool.map(p => `claim:sad:${p.store.i}`)),
    kv.mget(...pool.map(p => `claimmail:store:${p.store.i}`)),
    kv.mget(...pool.map(p => `claimmail:sent:${p.email}`)),
    kv.mget(...pool.map(p => `stop:${p.email}`)),
    kv.mget(...pool.map(p => `claimmail:bad:${p.email}`)),
  ]);
  pool = pool.filter((p, k) => !claims[k] && !emailed[k] && !sentTo[k] && !stopped[k] && !bad[k] && !premium.has(String(p.store.i)));
  pool.forEach(p => { p.offDomain = offDomain(p.store, p.email); });

  const perState = {};
  pool.forEach(p => { perState[p.store.s] = (perState[p.store.s] || 0) + 1; });
  const rank = s => {
    const k = STATE_ORDER.indexOf(s);
    return k >= 0 ? k : STATE_ORDER.length + 1000 - (perState[s] || 0);
  };
  // Addresses on another domain than the store website go last (one of the first two bounces).
  pool.sort((a, b) => (a.offDomain - b.offDomain) || rank(a.store.s) - rank(b.store.s) || b.store.v - a.store.v);

  const seen = new Set();
  const out = [];
  for (const p of pool) {
    if (seen.has(p.email)) continue; // chains share one address: email it once
    seen.add(p.email);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

const FINAL_AGE_MS = 3 * 24 * 3600 * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Check recent sends for bounces / complaints (Resend email status). Returns updated stats. */
export async function checkHealth({ maxChecks = 90 } = {}) {
  const kv = getKvClient();
  const key = process.env.RESEND_API_KEY;
  const stats = (await kv.get('claimmail:stats')) || { sent: 0, bounced: 0, complained: 0 };
  const fstats = (await kv.get('claimmail:fstats')) || { sent: 0, bounced: 0, complained: 0 };
  const pending = (await kv.get('claimmail:pending')) || [];
  const keep = [];
  let checks = 0;
  for (const p of pending) {
    if (checks >= maxChecks) { keep.push(p); continue; }
    checks += 1;
    let ev = '';
    try {
      const res = await fetch(`https://api.resend.com/emails/${p.id}`, { headers: { Authorization: `Bearer ${key}` } });
      if (res.status === 429) { keep.push(p); checks = maxChecks; continue; }
      ev = (await res.json().catch(() => ({})))?.last_event || '';
    } catch { keep.push(p); continue; }
    const st = p.kind === 'followup' ? fstats : stats; // each phase has its own count
    if (ev === 'bounced') { st.bounced += 1; await addStop(p.email, 'bounce'); continue; }
    if (ev === 'complained') { st.complained += 1; await addStop(p.email, 'complaint'); continue; }
    if (Date.now() - Date.parse(p.at) < FINAL_AGE_MS) keep.push(p);
    await sleep(600); // Resend rate limit is shared with other projects
  }
  await kv.set('claimmail:pending', keep);
  await kv.set('claimmail:stats', stats);
  await kv.set('claimmail:fstats', fstats);
  return { stats, fstats };
}

/**
 * Stop rule for the follow-up phase (2026-12-15, strict). Follow-ups go only to addresses that took the first email,
 * so they have their own count. Pause on any complaint (first or follow-up), on 3 follow-up bounces before 50 sent,
 * or on more than 5 in 100 after that.
 */
export function shouldPauseFollowup(fstats, stats = { complained: 0 }) {
  const complaints = (fstats.complained || 0) + (stats.complained || 0);
  if (complaints > 0) return `complaint (${complaints})`;
  if (fstats.sent < 50) return fstats.bounced >= 3 ? `follow-up bounces ${fstats.bounced} of ${fstats.sent} (3 or more before 50 sent)` : null;
  return fstats.bounced * 100 > 5 * fstats.sent ? `follow-up bounces ${fstats.bounced} of ${fstats.sent} (over 5 in 100)` : null;
}

/** The stop rule from G15 (FIRST emails). CLAIM_BOUNCE_RULE=literal = option B (OFF until Ido says yes). */
export function shouldPause(stats) {
  if (stats.complained > 0) return `complaint (${stats.complained})`;
  if (String(process.env.CLAIM_BOUNCE_RULE || '').toLowerCase() === 'literal') {
    if (stats.sent < 100) return stats.bounced >= 6 ? `bounces ${stats.bounced} of ${stats.sent} (6 or more before 100 sent)` : null;
    return stats.bounced * 100 > 5 * stats.sent ? `bounces ${stats.bounced} of ${stats.sent} (over 5 in 100)` : null;
  }
  if (stats.bounced >= 2 && stats.bounced * 100 > 5 * Math.max(stats.sent, 1)) return `bounces ${stats.bounced} of ${stats.sent} (over 5 in 100)`;
  return null;
}

/* ---------- Address check before send (no email is sent by these) ---------- */

const PUBLIC_MAIL = /(^|\.)(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|aol|icloud|me|mac|comcast|att|sbcglobal|verizon|charter|spectrum|cox|earthlink|bellsouth|frontier|windstream|centurylink|protonmail|proton|gmx|mail|zoho|yandex|juno|netzero|optonline|roadrunner|rr|twc|mchsi|embarqmail|q|suddenlink|ptd|tds|midco|hughes|wowway)\.(com|net|org|me)$/i;
const PLACEHOLDER = /(^|\.)(example\.(com|org|net)|domain\.com|yourdomain\.com|email\.com|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|wix\.com|wixsite\.com|squarespace\.com|weebly\.com|godaddy\.com|godaddysites\.com|mysite\.com|company\.com|website\.com|site\.com|test\.com)$|\.(png|jpe?g|gif|webp|svg|css|js)$/i;

/** 1 when the address is on another domain than the store website (public mail services do not count). */
export function offDomain(store, email) {
  const domain = String(email).split('@')[1] || '';
  const host = siteHost(store);
  if (!host || PUBLIC_MAIL.test(domain)) return 0;
  const base = h => h.split('.').slice(-2).join('.');
  return base(domain) === base(host) ? 0 : 1;
}

const domainCache = new Map();
/** Does the domain accept mail? MX record, or an A record as fallback. Placeholders fail. */
export async function checkAddress(email) {
  const domain = String(email).split('@')[1]?.toLowerCase() || '';
  if (!domain || PLACEHOLDER.test(domain)) return { ok: false, reason: 'placeholder domain' };
  if (domainCache.has(domain)) return domainCache.get(domain);
  let res;
  try {
    const mx = await dns.promises.resolveMx(domain);
    res = mx.some(m => m.exchange && m.exchange !== '.') ? { ok: true } : { ok: false, reason: 'null MX' };
  } catch (err) {
    if (err?.code === 'ENOTFOUND' || err?.code === 'ENODATA') {
      try {
        const a = await dns.promises.resolve4(domain);
        res = a.length ? { ok: true, note: 'A record only' } : { ok: false, reason: 'no MX, no A' };
      } catch { res = { ok: false, reason: 'no MX, no A' }; }
    } else {
      res = { ok: true, note: 'dns error ' + (err?.code || '') }; // temporary DNS trouble: do not mark bad
    }
  }
  domainCache.set(domain, res);
  return res;
}

export async function markBad(email, reason) {
  await getKvClient().set(`claimmail:bad:${String(email).toLowerCase()}`, { reason, at: new Date().toISOString() });
}

export async function pause(reason) {
  const kv = getKvClient();
  await kv.set('claimmail:paused', { at: new Date().toISOString(), reason });
  const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
  if (to) {
    await sendEmail({
      from: 'Scratch & Dent Guide Alerts <alerts@scratchanddentguide.com>',
      to,
      subject: 'Claim emails PAUSED: ' + reason,
      html: `<p>The daily "claim your free listing" email job paused itself.</p><p><strong>Reason:</strong> ${esc(reason)}</p>
        <p>Nothing more is sent until you resume it:</p>
        <pre style="background:#f1f5f9;padding:10px;border-radius:6px">curl -X POST ${SITE_DOMAIN}/api/cron/claim-emails -H "Content-Type: application/json" -d '{"secret":"YOUR_ADMIN_SECRET","action":"resume"}'</pre>`,
    });
  }
}

/** Record one real send. */
export async function recordSend(p, id) {
  const kv = getKvClient();
  const at = new Date().toISOString();
  await kv.set(`claimmail:sent:${p.email}`, { id, store: p.store.i, at });
  await kv.set(`claimmail:store:${p.store.i}`, { email: p.email, at });
  const pending = (await kv.get('claimmail:pending')) || [];
  pending.push({ id, email: p.email, store: p.store.i, at });
  await kv.set('claimmail:pending', pending);
  const stats = (await kv.get('claimmail:stats')) || { sent: 0, bounced: 0, complained: 0 };
  stats.sent += 1;
  await kv.set('claimmail:stats', stats);
}

/* ---------- N8: ONE follow-up, 7 days after the claim email (flag CLAIM_FOLLOWUP, default OFF) ---------- */

export const FOLLOWUP_DAYS = 7;

/** Shown in the follow-up only when the store page had this many opens last month (own counter, robots not counted). */
export const FOLLOWUP_MIN_VIEWS = 5;

function monthLabel(key) {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(4)) - 1, 1));
  return d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
}

/**
 * Follow-up v2 (2026-12-15). One clear action: claim. Only true statements:
 * the four free things are what the claim flow gives today (claim page + welcome email);
 * the premium line is what the code does (first in the city list and on the state page).
 * views = { n, month } from our own counter, or null. No other numbers.
 */
export function followupEmail(store, toEmail, { test = false, views = null } = {}) {
  const address = process.env.MAIL_POSTAL_ADDRESS || (test ? '[POSTAL ADDRESS: set MAIL_POSTAL_ADDRESS]' : '');
  if (!address) return null;
  const state = stateNames[store.s] || store.s;
  const listing = `${storeUrl(store)}?ref=claim-followup`;
  const claim = `${claimUrl(store)}&ref=claim-followup`;
  const upgrade = `${SITE_DOMAIN}/upgrade?shopId=${store.i}`;
  const stop = unsubscribeUrl(toEmail);
  const showViews = views && views.n >= FOLLOWUP_MIN_VIEWS;
  const viewsLine = showViews ? `Your listing was opened ${views.n} times in ${monthLabel(views.month)}.` : '';
  const subject = `Claim ${store.n} for free (1 minute)`;
  const gets = [
    'Customer requests for your store, sent to your email',
    '"Owner verified" on your listing',
    'A free badge for your website',
    'Fixes to your phone, website or address when you ask',
  ];
  const text = [
    'Hi,',
    '',
    `${store.n} has a free listing on Scratch & Dent Guide, where shoppers in ${state} look for scratch and dent stores. ${viewsLine}`.trim(),
    '',
    'Claim your listing. It is free and takes about one minute. You get:',
    ...gets.map(g => `- ${g}`),
    '',
    `Claim it free: ${claim}`,
    `See your listing: ${listing}`,
    '',
    'No card. No contract. This is our last email about it. If you do not want it, do nothing.',
    '',
    'Thank you,',
    'Scratch & Dent Guide',
    '',
    `P.S. Want more? Premium shows your store first in the ${store.c} list and on the ${state} page, for $29 a month: ${upgrade}`,
    '',
    '--',
    'Scratch & Dent Guide',
    address,
    `Reply STOP to get no more email, or unsubscribe here: ${stop}`,
  ].join('\n');
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">
    <p>Hi,</p>
    <p><strong>${esc(store.n)}</strong> has a free listing on Scratch &amp; Dent Guide, where shoppers in ${esc(state)} look for scratch and dent stores.${showViews ? ` <strong>${esc(viewsLine)}</strong>` : ''}</p>
    <p>Claim your listing. It is free and takes about one minute. You get:</p>
    <ul style="padding-left:20px;margin:0 0 16px">${gets.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
    <p style="margin:0 0 16px"><a href="${claim}" style="display:inline-block;background:#065F46;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">Claim ${esc(store.n)} free</a></p>
    <p style="margin:0 0 16px"><a href="${listing}" style="color:#047857">See your listing</a></p>
    <p>No card. No contract. This is our last email about it. If you do not want it, do nothing.</p>
    <p>Thank you,<br>Scratch &amp; Dent Guide</p>
    <p style="font-size:13px;color:#64748b">P.S. Want more? Premium shows your store first in the ${esc(store.c)} list and on the ${esc(state)} page, for $29 a month. <a href="${upgrade}" style="color:#64748b">Details</a>.</p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
    <p style="font-size:12px;color:#6b7280;line-height:1.5;margin:0">Scratch &amp; Dent Guide<br>${esc(address)}<br>
    Reply STOP to get no more email, or <a href="${stop}" style="color:#6b7280">unsubscribe here</a>.</p>
  </div>`;
  return { subject, text, html };
}

/** Opens of the store page last month, from our own counter. null when the counter cannot be read. */
export async function lastMonthViews(store) {
  try {
    const month = previousMonthKey();
    const s = await getStats([store.i], [month]);
    return { n: s?.[store.i]?.[month]?.view || 0, month };
  } catch {
    return null;
  }
}

export async function sendFollowup(store, toEmail, { test = false, testTo = '' } = {}) {
  const from = claimSender();
  if (!from) return { ok: false, error: 'CLAIM_FROM not set (or uses leads@)' };
  const mail = followupEmail(store, toEmail, { test, views: await lastMonthViews(store) });
  if (!mail) return { ok: false, error: 'no MAIL_POSTAL_ADDRESS' };
  return sendEmail({
    from,
    to: test ? testTo : toEmail,
    replyTo: claimReplyTo(),
    subject: `${test ? '[TEST] ' : ''}${mail.subject}`,
    html: mail.html,
    text: mail.text,
    headers: unsubscribeHeaders(toEmail),
  });
}

/** Stores that got the claim email 7+ days ago and did not claim, bounce or unsubscribe. One follow-up each. */
export async function followupCandidates(limit = DAILY_MAX) {
  const kv = getKvClient();
  const ids = stores.map(s => s.i);
  const mailed = await kv.mget(...ids.map(i => `claimmail:store:${i}`));
  const cutoff = Date.now() - FOLLOWUP_DAYS * 24 * 3600 * 1000;
  let pool = [];
  stores.forEach((s, k) => {
    const m = mailed[k];
    if (m?.email && Date.parse(m.at) <= cutoff) pool.push({ store: s, email: String(m.email).toLowerCase() });
  });
  if (!pool.length) return [];
  const premium = new Set((await getPremiumIds()).map(String));
  const [done, claims, stopped] = await Promise.all([
    kv.mget(...pool.map(p => `claimmail:followup:${p.store.i}`)),
    kv.mget(...pool.map(p => `claim:sad:${p.store.i}`)),
    kv.mget(...pool.map(p => `stop:${p.email}`)),
  ]);
  pool = pool.filter((p, k) => !done[k] && !claims[k] && !stopped[k] && !premium.has(String(p.store.i)));
  const seen = new Set();
  const out = [];
  for (const p of pool) {
    if (seen.has(p.email)) continue;
    seen.add(p.email);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

export async function recordFollowup(p, id) {
  const kv = getKvClient();
  const at = new Date().toISOString();
  await kv.set(`claimmail:followup:${p.store.i}`, { id, email: p.email, at });
  const pending = (await kv.get('claimmail:pending')) || [];
  pending.push({ id, email: p.email, store: p.store.i, at, kind: 'followup' });
  await kv.set('claimmail:pending', pending);
  const fstats = (await kv.get('claimmail:fstats')) || { sent: 0, bounced: 0, complained: 0 };
  fstats.sent += 1;
  await kv.set('claimmail:fstats', fstats);
}
