import { NextResponse } from 'next/server';
import { addStat, isBot } from '@/lib/stats';
import { findStoreById } from '@/lib/storeLookup';

/**
 * Own counters (growth plan G3). Called with navigator.sendBeacon from the
 * store page (view) and from TrackingLinks (call, web).
 * Body: {"id": 12, "k": "view" | "call" | "web" | "ownerview" | "ownerclick"}
 */
const ALLOWED = new Set(['view', 'call', 'web', 'ownerview', 'ownerclick']);

export async function POST(request) {
  try {
    if (isBot(request.headers.get('user-agent'))) return new NextResponse(null, { status: 204 });
    const raw = await request.text();
    const { id, k } = JSON.parse(raw || '{}');
    if (!ALLOWED.has(k)) return new NextResponse(null, { status: 204 });
    const store = findStoreById(id);
    if (!store) return new NextResponse(null, { status: 204 });
    await addStat(store.i, k, store.s);
  } catch {
    // never fail the visitor
  }
  return new NextResponse(null, { status: 204 });
}
