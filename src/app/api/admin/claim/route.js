import { NextResponse } from 'next/server';
import { getKvClient } from '@/lib/kv';
import { findStoreById } from '@/lib/storeLookup';

/**
 * Approve or remove a free claim (growth plan G11). Protected by ADMIN_SECRET.
 * POST {secret, shopId, action: "approve" | "reject" | "remove" | "get"}
 * approve -> claim status "approved" and contact:{site}:{id} = owner email (source "claim")
 */
const SITE = 'sad';

export async function POST(request) {
  try {
    const { secret, shopId, action = 'get' } = await request.json();
    if (!secret || secret !== process.env.ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const shop = findStoreById(shopId);
    if (!shop) return NextResponse.json({ error: 'unknown shopId' }, { status: 400 });
    const kv = getKvClient();
    const claimKey = `claim:${SITE}:${shop.i}`;
    const contactKey = `contact:${SITE}:${shop.i}`;
    const claim = await kv.get(claimKey);
    if (action === 'get') return NextResponse.json({ claim, contact: await kv.get(contactKey) });
    if (!claim) return NextResponse.json({ error: 'no claim for this shop' }, { status: 404 });
    if (action === 'approve') {
      await kv.set(claimKey, { ...claim, status: 'approved', approvedAt: new Date().toISOString() });
      await kv.set(contactKey, { email: claim.email, source: 'claim', at: new Date().toISOString() });
      return NextResponse.json({ success: true, action: 'approved', shopId: shop.i });
    }
    if (action === 'reject') {
      await kv.set(claimKey, { ...claim, status: 'rejected', rejectedAt: new Date().toISOString() });
      return NextResponse.json({ success: true, action: 'rejected', shopId: shop.i });
    }
    if (action === 'remove') {
      const contact = await kv.get(contactKey);
      await kv.del(claimKey);
      if (contact?.source === 'claim') await kv.del(contactKey);
      return NextResponse.json({ success: true, action: 'removed', shopId: shop.i });
    }
    return NextResponse.json({ error: 'unknown action' }, { status: 400 });
  } catch (err) {
    console.error('[admin/claim] error:', err?.message || err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
