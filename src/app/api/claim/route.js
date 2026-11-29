import { NextResponse } from 'next/server';
import { esc, sendEmail, ALERTS_FROM } from '@/lib/mail';
import { findStoreById, storeUrl } from '@/lib/storeLookup';
import { badgeHtml } from '@/lib/badge';
import { getKvClient } from '@/lib/kv';
import { stateNames } from '@/data/stores';

/**
 * Free claim (growth plan G11). Saves claim:sad:{id} as "pending" and emails Ido.
 * Ido checks it, then approves with POST /api/admin/claim {secret, shopId, action:"approve"}.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  try {
    const data = await request.json();
    if (data.website) return NextResponse.json({ success: true });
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
      status: 'pending',
      at: new Date().toISOString(),
    };
    const kv = getKvClient();
    const key = `claim:sad:${store.i}`;
    const existing = await kv.get(key);
    const second = existing?.status === 'approved';
    await kv.set(second ? `${key}:second` : key, claim);

    const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
    if (to) {
      await sendEmail({
        from: ALERTS_FROM,
        to,
        subject: `${second ? 'SECOND claim (already approved)' : 'New claim'}: ${store.n} (${store.c}, ${store.s})`,
        html: `<p>${second ? 'A second person claims a listing that is already approved.' : 'New free claim on Scratch &amp; Dent Guide.'}</p>
          <p><strong>${esc(store.n)}</strong>, ${esc(store.c)}, ${esc(stateNames[store.s] || store.s)} (id ${store.i})<br><a href="${storeUrl(store)}">${storeUrl(store)}</a><br>Listing phone: ${esc(store.p || '—')}</p>
          <p>Name: ${esc(claim.name)}<br>Role: ${esc(claim.role || '—')}<br>Email: ${esc(claim.email)}<br>Phone: ${esc(claim.phone || '—')}</p>
          <p>Check it (call the listing phone, or check that the email domain matches the store website), then approve:<br>
          <code>POST https://www.scratchanddentguide.com/api/admin/claim {"secret":"&lt;ADMIN_SECRET&gt;","shopId":"${store.i}","action":"approve"}</code></p>`,
      });
    }
    console.log(`[claim] sad store=${store.i} second=${second}`);
    return NextResponse.json({ success: true, badge: badgeHtml(store) });
  } catch (err) {
    console.error('[claim] error:', err?.message || err);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
