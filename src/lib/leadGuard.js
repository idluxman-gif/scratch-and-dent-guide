import crypto from 'crypto';
import { getKvClient } from '@/lib/kv';

/**
 * Bot check and safety caps for the lead route (server side only, no page change).
 *
 * A flagged lead gets NO autoreply, NO forward to shops and NO lead counters.
 * It still goes to the sheet and to the lead mailbox with [SPAM?], so false positives stay visible.
 * The client gets the same answer as for a normal lead.
 *
 * KV keys:
 *   leadip:{site}:{ip hash}:{UTC hour}  leads from one IP in one hour (kept 2 hours, IP is hashed)
 *   autoreply:{site}:{YYYY-MM-DD}       customer autoreplies sent on that New York day (kept 3 days)
 */

export const IP_MAX_PER_HOUR = 6;
export const AUTOREPLY_MAX_PER_DAY = 15;

function nyDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); // YYYY-MM-DD
}

/** Message with no letters that is only a number (the bot types a 10-digit number). */
function onlyNumber(message) {
  const s = String(message || '').replace(/[\s+().\-]/g, '');
  return s.length >= 7 && /^\d+$/.test(s);
}

/** A name word of 4+ Latin letters with no vowel (a e i o u y), e.g. random letters. */
function vowelFreeWord(name) {
  return String(name || '')
    .split(/[\s\-'.,]+/)
    .some((w) => w.length >= 4 && /^[A-Za-z]+$/.test(w) && !/[aeiouy]/i.test(w));
}

/** A word of 8+ letters that switches from lower to UPPER case 3+ times, e.g. "aBcdEfgHij" (older bot shape). */
function randomCase(text) {
  return String(text || '')
    .split(/\s+/)
    .some((w) => /^[A-Za-z]{8,}$/.test(w) && (w.match(/[a-z][A-Z]/g) || []).length >= 3);
}

/** Email with 4+ dots before the @ (the bot uses dotted Gmail variants like a.b.c.d.e@). */
function manyDots(email) {
  const local = String(email || '').split('@')[0];
  return (local.match(/\./g) || []).length >= 4;
}

function clientIp(request) {
  const fwd = request.headers.get('x-forwarded-for') || '';
  return (fwd.split(',')[0] || request.headers.get('x-real-ip') || '').trim();
}

/** Count this lead for its IP. true when this IP sent more than IP_MAX_PER_HOUR leads this hour. */
async function ipBurst(request, site) {
  const ip = clientIp(request);
  if (!ip) return false;
  try {
    const hash = crypto.createHash('sha256').update(`${site}:${ip}`).digest('hex').slice(0, 16);
    const hour = new Date().toISOString().slice(0, 13);
    const key = `leadip:${site}:${hash}:${hour}`;
    const kv = getKvClient();
    const n = await kv.incr(key);
    if (n === 1) await kv.expire(key, 2 * 3600);
    return n > IP_MAX_PER_HOUR;
  } catch {
    return false; // KV down: never block a real lead
  }
}

/**
 * Returns the reasons this lead looks like a bot ([] = looks real).
 * In test mode the IP counter is not used (tests come from one IP).
 */
export async function botReasons(lead, request, site, { test = false } = {}) {
  const reasons = [];
  if (onlyNumber(lead.message)) reasons.push('message is only a number');
  if (vowelFreeWord(lead.name)) reasons.push('name word has no vowels');
  if (randomCase(lead.name) || randomCase(lead.message)) reasons.push('random upper/lower case letters');
  if (manyDots(lead.email)) reasons.push('email has 4+ dots before the @');
  if (!test && await ipBurst(request, site)) reasons.push(`more than ${IP_MAX_PER_HOUR} leads from one IP in an hour`);
  return reasons;
}

/** Reserve one customer autoreply for today. false when the daily cap is used up. */
export async function takeAutoreplySlot(site) {
  try {
    const kv = getKvClient();
    const key = `autoreply:${site}:${nyDate()}`;
    const n = await kv.incr(key);
    if (n === 1) await kv.expire(key, 3 * 24 * 3600);
    return n <= AUTOREPLY_MAX_PER_DAY;
  } catch {
    return true; // KV down: behave as before
  }
}
