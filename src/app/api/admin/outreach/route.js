import { NextResponse } from 'next/server';
import { getKvClient } from '@/lib/kv';
import { esc, sendEmail, addStop, isStopped, shopFooter, shopFooterText, unsubscribeHeaders } from '@/lib/mail';
import { claimSender, checkAddress, nyDate, INBOUND_REPLY_TO } from '@/lib/claimMail';

/**
 * Link-request emails to other site owners (2026-12-21). One mail per call, written by hand. Nothing automatic.
 * POST { secret: ADMIN_SECRET, action: "send" | "status", to, subject, text, test }
 *   send:   from the claim sender (CLAIM_FROM), Reply-To hello@scratchanddentguide.com (inbound webhook: STOP + forward),
 *           footer with postal address + "Reply STOP" + unsubscribe link, List-Unsubscribe headers.
 *           test: true -> goes to LEAD_NOTIFICATION_EMAIL_SAD only, subject "[TEST] ...", not counted, not recorded.
 *   status: checks earlier sends for bounces / complaints, returns counts only (never addresses).
 * Guards (real sends): 10 a day (New York date), each address once ever, no address on the stop list,
 *   address domain must accept mail, and any complaint pauses all further sends.
 * KV: outreach:sent:{email} {id, at} | outreach:stats {sent, bounced, complained} | outreach:pending [{id, email, at}]
 *     outreach:day:{YYYY-MM-DD} count | outreach:paused {at, reason}
 * Logs: results only, never addresses or text.
 */
export const dynamic = 'force-dynamic';

const DAILY_CAP = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ZERO = { sent: 0, bounced: 0, complained: 0 };
const FINAL_AGE_MS = 3 * 24 * 3600 * 1000;

function bodyHtml(text) {
  return esc(text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('\n');
}

async function checkSends(kv) {
  const stats = (await kv.get('outreach:stats')) || { ...ZERO };
  const pending = (await kv.get('outreach:pending')) || [];
  const keep = [];
  for (const p of pending) {
    let ev = '';
    try {
      const res = await fetch(`https://api.resend.com/emails/${p.id}`, { headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` } });
      ev = (await res.json().catch(() => ({})))?.last_event || '';
    } catch { keep.push(p); continue; }
    if (ev === 'bounced') { stats.bounced += 1; await addStop(p.email, 'bounce'); continue; }
    if (ev === 'complained') {
      stats.complained += 1;
      await addStop(p.email, 'complaint');
      await kv.set('outreach:paused', { at: new Date().toISOString(), reason: 'complaint' });
      continue;
    }
    if (Date.now() - Date.parse(p.at) < FINAL_AGE_MS) keep.push(p);
  }
  await kv.set('outreach:pending', keep);
  await kv.set('outreach:stats', stats);
  return stats;
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (!process.env.ADMIN_SECRET || body.secret !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const kv = getKvClient();
  const action = body.action || 'status';
  const today = nyDate();

  if (action === 'status') {
    const stats = await checkSends(kv);
    const [paused, day] = await Promise.all([kv.get('outreach:paused'), kv.get(`outreach:day:${today}`)]);
    return NextResponse.json({
      sent: stats.sent,
      addresses: stats.sent, // each address gets one mail at most
      bounced: stats.bounced,
      complained: stats.complained,
      today: Number(day || 0),
      dailyCap: DAILY_CAP,
      paused: paused || null,
    });
  }

  if (action !== 'send') return NextResponse.json({ error: 'unknown action' }, { status: 400 });

  const test = body.test === true;
  const to = String(body.to || '').trim().toLowerCase();
  const subject = String(body.subject || '').trim();
  const text = String(body.text || '').replace(/\r\n/g, '\n').trim();
  if (!subject || subject.length > 150) return NextResponse.json({ error: 'subject: 1-150 characters' }, { status: 400 });
  if (!text || text.length > 5000) return NextResponse.json({ error: 'text: 1-5000 characters' }, { status: 400 });
  if (!test && !EMAIL_RE.test(to)) return NextResponse.json({ error: 'to: one valid address' }, { status: 400 });

  const from = claimSender();
  if (!from) return NextResponse.json({ error: 'CLAIM_FROM not set' }, { status: 503 });
  const footerFor = test ? (to || 'example@example.com') : to;
  const footer = shopFooter(footerFor, { test });
  const footerText = shopFooterText(footerFor, { test });
  if (!footer || !footerText) return NextResponse.json({ error: 'MAIL_POSTAL_ADDRESS not set' }, { status: 503 });

  const mail = {
    from,
    replyTo: INBOUND_REPLY_TO,
    subject: test ? `[TEST] ${subject}` : subject,
    text: `${text}\n\n${footerText}`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#0F172A;font-size:15px;line-height:1.6">${bodyHtml(text)}${footer}</div>`,
    headers: unsubscribeHeaders(footerFor),
  };

  if (test) {
    const lead = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
    if (!lead) return NextResponse.json({ error: 'no lead mailbox set' }, { status: 503 });
    const r = await sendEmail({ ...mail, to: lead });
    console.log(`outreach: test ${r.ok ? 'sent' : 'failed'}`);
    return NextResponse.json({ test: true, sent: r.ok, ...(r.ok ? {} : { error: r.error }) });
  }

  // Guards, in order. Nothing is sent when one fails.
  const stats = await checkSends(kv);
  if (stats.complained > 0 || await kv.get('outreach:paused')) return NextResponse.json({ sent: false, reason: 'paused (complaint)' }, { status: 409 });
  if (await kv.get(`outreach:sent:${to}`)) return NextResponse.json({ sent: false, reason: 'already sent to this address' }, { status: 409 });
  if (await isStopped(to)) return NextResponse.json({ sent: false, reason: 'address is on the stop list' }, { status: 409 });
  const chk = await checkAddress(to);
  if (!chk.ok) return NextResponse.json({ sent: false, reason: `address check failed (${chk.reason})` }, { status: 409 });
  const dayKey = `outreach:day:${today}`;
  const n = await kv.incr(dayKey);
  if (n === 1) await kv.expire(dayKey, 3 * 24 * 3600);
  if (n > DAILY_CAP) { await kv.decr(dayKey); return NextResponse.json({ sent: false, reason: `daily cap ${DAILY_CAP} reached` }, { status: 429 }); }

  const r = await sendEmail({ ...mail, to });
  if (!r.ok) {
    await kv.decr(dayKey);
    console.log('outreach: send failed');
    return NextResponse.json({ sent: false, reason: 'send failed', error: r.error }, { status: 502 });
  }
  const at = new Date().toISOString();
  await kv.set(`outreach:sent:${to}`, { id: r.id, at });
  const pending = (await kv.get('outreach:pending')) || [];
  pending.push({ id: r.id, email: to, at });
  await kv.set('outreach:pending', pending);
  stats.sent += 1;
  await kv.set('outreach:stats', stats);
  console.log('outreach: sent');
  return NextResponse.json({ sent: true, today: n, dailyCap: DAILY_CAP });
}
