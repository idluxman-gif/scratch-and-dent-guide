import { NextResponse } from 'next/server';
import { findStoreById } from '@/lib/storeLookup';
import { badgeHtml } from '@/lib/badge';
import { getKvClient } from '@/lib/kv';
import { confirmAllowed, sendConfirmEmail } from '@/lib/claimFlow';

/**
 * Free claim (growth plan G11 + N1).
 * Saves claim:sad:{id} as "unconfirmed" and sends the claimant ONE confirm link (7 days).
 * The confirm step decides: auto-approve, or Approve / Reject links to Ido. See src/lib/claimFlow.js.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const data = await request.json();
    // Bot trap (hidden field). hp_x7 is the current name; website is the old one (cached pages).
    if (data.hp_x7 || data.website) {
      console.log('[claim] sad bot trap filled, not saved');
      return NextResponse.json({ success: true });
    }
    const store = findStoreById(data.shopId);
    const name = String(data.name || '').trim().slice(0, 120);
    const email = String(data.email || '').trim().toLowerCase().slice(0, 200);
    if (!store) return NextResponse.json({ error: 'Store not found. Open your store page and press Claim.' }, { status: 400 });
    if (!name || !EMAIL_RE.test(email)) return NextResponse.json({ error: 'Please enter your name and a valid email.' }, { status: 400 });
    if (data.owner !== true) return NextResponse.json({ error: 'Please confirm you are the owner or a manager.' }, { status: 400 });

    const claim = {
      name,
      role: String(data.role || '').slice(0, 80),
      email,
      phone: String(data.phone || '').slice(0, 40),
      status: 'unconfirmed',
      at: new Date().toISOString(),
    };
    const kv = getKvClient();
    const key = `claim:sad:${store.i}`;
    const existing = await kv.get(key);
    const second = existing?.status === 'approved';
    await kv.set(second ? `${key}:second` : key, claim);

    let mailed = false;
    if (await confirmAllowed(email)) mailed = (await sendConfirmEmail(store, claim)).ok;
    console.log(`[claim] sad store=${store.i} second=${second} confirmMail=${mailed}`);
    return NextResponse.json({ success: true, confirm: true, badge: badgeHtml(store) });
  } catch (err) {
    console.error('[claim] error:', err?.message || err);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
