import crypto from 'crypto';
import { getKvClient } from '@/lib/kv';
import { esc, sendEmail, shopFooter, LEADS_FROM, ALERTS_FROM, SITE_DOMAIN } from '@/lib/mail';
import { storeUrl } from '@/lib/storeLookup';
import { badgeHtml } from '@/lib/badge';
import { stateNames } from '@/data/stores';

/**
 * Claim flow without manual work (growth plan N1).
 *
 * 1. Claim form -> claim:sad:{id} = {status:"unconfirmed", ...} and ONE confirm link to the claimant (7 days).
 * 2. Claimant confirms -> auto-approve when the email domain = store website domain,
 *    or the email = contact:sad:{id}. Then the welcome email goes out.
 * 3. Any other claim -> status "pending" and Ido gets signed one-click Approve / Reject links.
 *
 * Links are signed with ADMIN_SECRET (HMAC). GET shows a page with one button, POST does the action,
 * so mail scanners that open links cannot approve anything.
 */

const DAY = 24 * 3600 * 1000;
export const CONFIRM_DAYS = 7;
export const DECIDE_DAYS = 30;

// Domains that never prove ownership of a store website.
const SHARED_DOMAINS = /(^|\.)(gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|aol|icloud|me|mac|comcast|att|sbcglobal|verizon|charter|spectrum|cox|earthlink|protonmail|proton|gmx|mail|zoho|yandex|frontier|windstream|centurylink|bellsouth|q|juno|netzero)\.(com|net|me|org)$|(^|\.)(facebook\.com|google\.com|business\.site|wixsite\.com|square\.site|godaddysites\.com|weebly\.com|wordpress\.com|squarespace\.com|blogspot\.com|yelp\.com)$/i;

function sign(parts) {
  return crypto.createHmac('sha256', process.env.ADMIN_SECRET || '').update(parts.join('|')).digest('hex').slice(0, 40);
}

export function checkSig(parts, token) {
  if (!process.env.ADMIN_SECRET || !token) return false;
  const a = Buffer.from(sign(parts));
  const b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function confirmUrl(storeId, email) {
  const x = Date.now() + CONFIRM_DAYS * DAY;
  const e = String(email).toLowerCase();
  const q = new URLSearchParams({ s: String(storeId), e, x: String(x), t: sign(['confirm', storeId, e, x]) });
  return `${SITE_DOMAIN}/api/claim/confirm?${q}`;
}

export function decideUrl(storeId, action, which = 'main') {
  const x = Date.now() + DECIDE_DAYS * DAY;
  const q = new URLSearchParams({ s: String(storeId), a: action, w: which, x: String(x), t: sign(['decide', storeId, action, which, x]) });
  return `${SITE_DOMAIN}/api/claim/decide?${q}`;
}

export function siteHost(store) {
  if (!store?.w) return '';
  try {
    let u = String(store.w).trim();
    try { u = decodeURIComponent(u); } catch { /* keep */ }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return new URL(u).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Why a claim may be auto-approved, or '' when it may not. */
export function autoApproveReason(store, email, contact) {
  const e = String(email || '').toLowerCase();
  const domain = e.split('@')[1] || '';
  const contactEmail = String((typeof contact === 'string' ? contact : contact?.email) || '').toLowerCase();
  if (contactEmail && e === contactEmail) return 'email matches the public store email';
  const host = siteHost(store);
  if (!domain || !host || SHARED_DOMAINS.test(domain) || SHARED_DOMAINS.test(host)) return '';
  if (domain === host || host.endsWith('.' + domain) || domain.endsWith('.' + host)) return `email domain ${domain} matches the store website`;
  return '';
}

/** At most 3 confirm emails per address per day (stops abuse of the form). */
export async function confirmAllowed(email) {
  const kv = getKvClient();
  const key = `claimconfirm:${String(email).toLowerCase()}:${new Date().toISOString().slice(0, 10)}`;
  const n = await kv.incr(key);
  if (n === 1) await kv.expire(key, 2 * 24 * 3600);
  return n <= 3;
}

export async function sendConfirmEmail(store, claim) {
  const link = confirmUrl(store.i, claim.email);
  return sendEmail({
    from: LEADS_FROM,
    to: claim.email,
    replyTo: process.env.LEAD_NOTIFICATION_EMAIL_SAD || undefined,
    subject: `Confirm your claim for ${store.n}`,
    text: `Hi ${claim.name},\n\nYou asked to claim ${store.n} in ${store.c} on Scratch & Dent Guide.\n\nConfirm your claim here: ${link}\n\nThe link works for ${CONFIRM_DAYS} days. If you did not ask for this, do nothing. We will not email you again about it.\n\nScratch & Dent Guide\n${SITE_DOMAIN.replace('https://', '')}`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">
      <p>Hi ${esc(claim.name)},</p>
      <p>You asked to claim <strong>${esc(store.n)}</strong> in ${esc(store.c)} on Scratch &amp; Dent Guide.</p>
      <p><a href="${link}" style="display:inline-block;background:#065F46;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px">Confirm my claim</a></p>
      <p style="font-size:13px;color:#64748b">The link works for ${CONFIRM_DAYS} days. If you did not ask for this, do nothing. We will not email you again about it.</p>
      <p>Scratch &amp; Dent Guide</p></div>`,
  });
}

export function welcomeEmail(store, claim) {
  const listing = storeUrl(store);
  const upgrade = `${SITE_DOMAIN}/upgrade?shopId=${store.i}&shopName=${encodeURIComponent(store.n)}`;
  const badge = badgeHtml(store);
  const subject = `${store.n} is now owner verified on Scratch & Dent Guide`;
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">
    <p>Hi ${esc(claim.name)},</p>
    <p>Your claim is approved. Your listing now shows <strong>&ldquo;Owner verified&rdquo;</strong>:<br><a href="${listing}">${esc(listing.replace('https://', ''))}</a></p>
    <p><strong>What you get for free:</strong></p>
    <ul style="padding-left:20px;margin:0 0 12px">
      <li>Customer requests for ${esc(store.n)} come straight to this email address.</li>
      <li>You can correct your details. Reply to this email with the changes.</li>
      <li>A free badge for your website. Paste this code on your site:</li>
    </ul>
    <pre style="background:#f1f5f9;padding:10px;border-radius:6px;white-space:pre-wrap;font-size:12px">${esc(badge)}</pre>
    <p>Thank you,<br>Scratch &amp; Dent Guide</p>
    <p style="font-size:13px;color:#64748b">Optional: Premium puts your store first in ${esc(store.c)} for $29 a month. <a href="${upgrade}" style="color:#64748b">Details</a>.</p>
    ${shopFooter(claim.email, { replyStop: false }) || ''}
  </div>`;
  return { subject, html };
}

export async function sendWelcome(store, claim) {
  const mail = welcomeEmail(store, claim);
  return sendEmail({
    from: LEADS_FROM,
    to: claim.email,
    replyTo: process.env.LEAD_NOTIFICATION_EMAIL_SAD || undefined,
    subject: mail.subject,
    html: mail.html,
  });
}

/** Approve: claim approved + owner email becomes the contact. which = "main" | "second". */
export async function approveClaim(store, which = 'main', how = 'manual') {
  const kv = getKvClient();
  const key = `claim:sad:${store.i}`;
  const claim = await kv.get(which === 'second' ? `${key}:second` : key);
  if (!claim) return { ok: false, error: 'no claim' };
  const approved = { ...claim, status: 'approved', approvedAt: new Date().toISOString(), approvedBy: how };
  await kv.set(key, approved);
  if (which === 'second') await kv.del(`${key}:second`);
  await kv.set(`contact:sad:${store.i}`, { email: claim.email, source: 'claim', at: new Date().toISOString() });
  const sent = await sendWelcome(store, claim);
  return { ok: true, claim: approved, welcome: sent.ok };
}

export async function rejectClaim(store, which = 'main') {
  const kv = getKvClient();
  const key = `claim:sad:${store.i}`;
  const k = which === 'second' ? `${key}:second` : key;
  const claim = await kv.get(k);
  if (!claim) return { ok: false, error: 'no claim' };
  if (which === 'second') await kv.del(k);
  else await kv.set(k, { ...claim, status: 'rejected', rejectedAt: new Date().toISOString() });
  return { ok: true };
}

export async function alertIdo(store, claim, { auto = '', which = 'main' } = {}) {
  const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
  if (!to) return;
  const head = auto
    ? `Claim AUTO-APPROVED: ${store.n} (${store.c}, ${store.s})`
    : `${which === 'second' ? 'SECOND claim (already approved)' : 'Claim to check'}: ${store.n} (${store.c}, ${store.s})`;
  const buttons = auto
    ? `<p>No action needed. Reason: ${esc(auto)}. The owner got the welcome email.</p>
       <p>Wrong? <a href="${decideUrl(store.i, 'reject', which)}">Reject this claim</a> (opens a page with one button).</p>`
    : `<p>The claimant confirmed the email address. Check it (call the listing phone, or look at the email domain), then press one:</p>
       <p><a href="${decideUrl(store.i, 'approve', which)}" style="display:inline-block;background:#065F46;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px;margin-right:8px">Approve</a>
       <a href="${decideUrl(store.i, 'reject', which)}" style="display:inline-block;background:#991B1B;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:8px">Reject</a></p>
       <p style="font-size:12px;color:#64748b">Each link opens a page with one button. Links work for ${DECIDE_DAYS} days.</p>`;
  await sendEmail({
    from: ALERTS_FROM,
    to,
    subject: head,
    html: `<p><strong>${esc(store.n)}</strong>, ${esc(store.c)}, ${esc(stateNames[store.s] || store.s)} (id ${store.i})<br>
      <a href="${storeUrl(store)}">${storeUrl(store)}</a><br>Listing phone: ${esc(store.p || '—')}<br>Website: ${esc(store.w ? siteHost(store) : '—')}</p>
      <p>Name: ${esc(claim.name)}<br>Role: ${esc(claim.role || '—')}<br>Email: ${esc(claim.email)}<br>Phone: ${esc(claim.phone || '—')}</p>
      ${buttons}`,
  });
}

/** Small HTML page for the confirm / decide links. */
export function page(title, body, status = 200) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | Scratch &amp; Dent Guide</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#F8FAFC;color:#0F172A;margin:0;padding:40px 16px">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:24px">
<h1 style="font-size:22px;margin:0 0 12px">${esc(title)}</h1>${body}
<p style="margin-top:24px;font-size:13px"><a href="${SITE_DOMAIN}" style="color:#065F46">Scratch &amp; Dent Guide</a></p></div></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export function button(label, color = '#065F46') {
  return `<form method="POST"><button type="submit" style="background:${color};color:#fff;border:none;border-radius:8px;padding:12px 20px;font-size:16px;font-weight:700;cursor:pointer">${esc(label)}</button></form>`;
}
