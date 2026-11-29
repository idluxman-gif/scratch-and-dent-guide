import { NextResponse } from 'next/server';
import { getStats, monthKey, SITE_KEY } from '@/lib/stats';

/**
 * Read own counters (growth plan G3). Protected by ADMIN_SECRET.
 * POST {secret, ids: [1,2], months: ["202612"]}
 * POST {secret, ids: ["state:MN"]} also works for state totals.
 */
export async function POST(request) {
  try {
    const { secret, ids, months } = await request.json();
    if (!secret || secret !== process.env.ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!Array.isArray(ids) || !ids.length || ids.length > 200) {
      return NextResponse.json({ error: 'ids (1-200) required' }, { status: 400 });
    }
    const m = Array.isArray(months) && months.length ? months.slice(0, 12) : [monthKey()];
    const stats = await getStats(ids, m);
    return NextResponse.json({ site: SITE_KEY, months: m, stats });
  } catch (err) {
    console.error('[admin/stats] error:', err?.message || err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
