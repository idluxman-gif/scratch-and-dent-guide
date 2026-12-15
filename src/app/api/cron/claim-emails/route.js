import { NextResponse } from 'next/server';
import { getKvClient } from '@/lib/kv';
import { esc, flagOn, sendEmail, addStop } from '@/lib/mail';
import {
  DAILY_MAX, nyDate, nyWeekday, claimSender, nextCandidates, sendClaimEmail,
  checkHealth, shouldPause, pause, recordSend,
  followupCandidates, sendFollowup, recordFollowup, checkAddress, markBad,
} from '@/lib/claimMail';
import { inboundToday } from '@/lib/inboundMail';
import { getOwnerTotals } from '@/lib/stats';

/**
 * Daily "claim your free listing" email job (growth plan G15). Runs without the PC.
 * GET  = Vercel cron (Authorization: Bearer CRON_SECRET), weekdays, see vercel.json.
 * POST = admin: { secret: ADMIN_SECRET, action: "status" | "test" | "testfollowup" | "pause" | "resume" | "check" | "stop" | "validate" }
 *        "validate" checks every queued address (MX / A record, placeholders) and marks failures. Sends nothing.
 *        "stop" + emails: [..] puts addresses on the stop list (STOP replies found in the lead mailbox).
 *        "test" / "testfollowup" send ONE example to LEAD_NOTIFICATION_EMAIL_SAD only.
 * CLAIM_FOLLOWUP=on (default OFF) adds ONE follow-up per store, 7 days after the claim email.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function summary(kv) {
  const [paused, stats] = await Promise.all([kv.get('claimmail:paused'), kv.get('claimmail:stats')]);
  return {
    on: flagOn('CLAIM_EMAIL'),
    start: process.env.CLAIM_EMAIL_START || null,
    sender: claimSender() ? 'set' : 'MISSING',
    postalAddress: process.env.MAIL_POSTAL_ADDRESS ? 'set' : 'MISSING',
    followup: flagOn('CLAIM_FOLLOWUP'),
    paused: paused || null,
    stats: stats || { sent: 0, bounced: 0, complained: 0 },
  };
}

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const kv = getKvClient();
  const today = nyDate();
  const day = nyWeekday();
  const skip = reason => NextResponse.json({ ran: false, reason });

  if (!flagOn('CLAIM_EMAIL')) return skip('CLAIM_EMAIL is off');
  if (process.env.CLAIM_EMAIL_START && today < process.env.CLAIM_EMAIL_START) return skip(`starts ${process.env.CLAIM_EMAIL_START}`);
  if (day === 'Sat' || day === 'Sun') return skip('weekend');
  if (!claimSender()) return skip('CLAIM_FROM not set');
  if (!process.env.MAIL_POSTAL_ADDRESS) return skip('MAIL_POSTAL_ADDRESS not set');
  if (await kv.get('claimmail:paused')) return skip('paused');
  if (await kv.get(`claimmail:run:${today}`)) return skip('already ran today');
  await kv.set(`claimmail:run:${today}`, { startedAt: new Date().toISOString(), count: 0 });

  // 1. Stop rule first: look at earlier sends.
  let stats = await checkHealth();
  let why = shouldPause(stats);
  if (why) { await pause(why); return skip('paused: ' + why); }

  // 2. Send today's batch.
  const batch = await nextCandidates(DAILY_MAX * 3);
  let sent = 0;
  let skipped = 0;
  const errors = [];
  const states = {};
  for (const p of batch) {
    if (sent >= DAILY_MAX) break;
    const chk = await checkAddress(p.email);
    if (!chk.ok) { await markBad(p.email, chk.reason); skipped += 1; continue; } // not a send
    const r = await sendClaimEmail(p.store, p.email);
    if (r.ok) {
      await recordSend(p, r.id);
      sent += 1;
      states[p.store.s] = (states[p.store.s] || 0) + 1;
    } else {
      errors.push(`${p.store.i}: ${r.error}`);
      if (errors.length >= 3) { await pause(`send errors: ${errors.join('; ')}`); break; }
    }
    await sleep(600);
  }
  // 2b. N8 follow-up (OFF unless CLAIM_FOLLOWUP=on). Same sender, footer and stop rule.
  let followups = 0;
  if (flagOn('CLAIM_FOLLOWUP') && errors.length < 3) {
    for (const p of await followupCandidates(DAILY_MAX)) {
      const chk = await checkAddress(p.email);
      if (!chk.ok) { await markBad(p.email, chk.reason); skipped += 1; continue; }
      const r = await sendFollowup(p.store, p.email);
      if (r.ok) { await recordFollowup(p, r.id); followups += 1; }
      else {
        errors.push(`follow-up ${p.store.i}: ${r.error}`);
        if (errors.length >= 3) { await pause(`send errors: ${errors.join('; ')}`); break; }
      }
      await sleep(600);
    }
  }
  await kv.set(`claimmail:run:${today}`, { at: new Date().toISOString(), count: sent, followups, skipped, states });

  // 3. Short report to Ido.
  stats = (await kv.get('claimmail:stats')) || stats;
  const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
  if (to) {
    await sendEmail({
      from: 'Scratch & Dent Guide Alerts <alerts@scratchanddentguide.com>',
      to,
      subject: `Claim emails ${today}: ${sent} sent${followups ? ` + ${followups} follow-ups` : ''}`,
      html: `<p>Sent today: <strong>${sent}</strong> (${esc(Object.entries(states).map(([s, n]) => `${s} ${n}`).join(', ') || 'none')}).</p>
        <p>All time: sent ${stats.sent}, bounced ${stats.bounced}, complaints ${stats.complained}.</p>
        ${batch.length === 0 ? '<p>No stores left to email.</p>' : ''}
        ${errors.length ? `<p>Errors: ${esc(errors.join('; '))}</p>` : ''}`,
    });
  }
  return NextResponse.json({ ran: true, sent, followups, states, errors: errors.length });
}

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (!process.env.ADMIN_SECRET || body.secret !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const kv = getKvClient();
  const action = body.action || 'status';

  if (action === 'status') {
    const next = await nextCandidates(DAILY_MAX);
    const states = {};
    next.forEach(p => { states[p.store.s] = (states[p.store.s] || 0) + 1; });
    const st = (await kv.get('claimmail:stats')) || { sent: 0, bounced: 0, complained: 0 };
    return NextResponse.json({ ...(await summary(kv)), bounceRule: process.env.CLAIM_BOUNCE_RULE || 'as built', nextRunWouldPause: shouldPause(st), inboundToday: await inboundToday().catch(() => null), ownerBox: await getOwnerTotals().catch(() => null), nextBatch: next.length, nextStates: states, left: (await nextCandidates(10000)).length });
  }
  if (action === 'test') {
    const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
    const [p] = await nextCandidates(1);
    if (!p || !to) return NextResponse.json({ error: 'no candidate or no notify email' }, { status: 400 });
    const r = await sendClaimEmail(p.store, p.email, { test: true, testTo: to });
    return NextResponse.json({ test: r.ok ? 'sent to Ido only' : 'FAILED ' + r.error, store: p.store.i });
  }
  if (action === 'testfollowup') {
    const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
    // All first emails are sent, so take a real follow-up candidate (the test still goes to Ido only).
    const [p] = (await followupCandidates(1)).concat(await nextCandidates(1));
    if (!p || !to) return NextResponse.json({ error: 'no candidate or no notify email' }, { status: 400 });
    const r = await sendFollowup(p.store, p.email, { test: true, testTo: to });
    return NextResponse.json({ test: r.ok ? 'sent to Ido only' : 'FAILED ' + r.error, store: p.store.i });
  }
  if (action === 'validate') {
    const all = await nextCandidates(10000);
    let passed = 0, failed = 0, off = 0;
    const reasons = {};
    for (const p of all) {
      const chk = await checkAddress(p.email);
      if (chk.ok) { passed += 1; if (p.offDomain) off += 1; }
      else { failed += 1; reasons[chk.reason] = (reasons[chk.reason] || 0) + 1; await markBad(p.email, chk.reason); }
    }
    return NextResponse.json({ checked: all.length, passed, failed, reasons, offDomainFlagged: off, left: (await nextCandidates(10000)).length });
  }
  if (action === 'stop') {
    const list = (Array.isArray(body.emails) ? body.emails : [body.email]).map(e => String(e || '').trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
    for (const e of list) await addStop(e, 'reply STOP');
    return NextResponse.json({ stopped: list.length });
  }
  if (action === 'pause') { await kv.set('claimmail:paused', { at: new Date().toISOString(), reason: 'manual' }); return NextResponse.json({ paused: true }); }
  if (action === 'resume') { await kv.del('claimmail:paused'); return NextResponse.json({ paused: false }); }
  if (action === 'check') {
    const stats = await checkHealth();
    return NextResponse.json({ stats, pauseReason: shouldPause(stats) });
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400 });
}
