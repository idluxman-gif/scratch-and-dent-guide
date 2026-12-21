import Link from 'next/link';
import { stores, stateNames, getStatePath, getCityPath } from '@/data/stores';

/**
 * "Find stores" block for appliance guides (2026-12-21). Server component, built from stores.js,
 * so the counts and links stay current. Links: every state page + the 15 cities with the most stores.
 */
export default function StoreFinder({ what = 'appliances' }) {
  const byState = {};
  const byCity = {};
  for (const s of stores) {
    byState[s.s] = (byState[s.s] || 0) + 1;
    const k = `${s.c}|${s.s}`;
    byCity[k] ??= { city: s.c, state: s.s, n: 0 };
    byCity[k].n += 1;
  }
  const states = Object.keys(byState).sort((a, b) => (stateNames[a] || a).localeCompare(stateNames[b] || b));
  const cities = Object.values(byCity).sort((a, b) => b.n - a.n || a.city.localeCompare(b.city)).slice(0, 15);
  const cell = { padding: '7px 10px', background: '#fff', border: '1px solid #E5E7EB', borderRadius: 7, textDecoration: 'none', display: 'block' };
  return (
    <section style={{ marginTop: 32 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, color: '#0F172A', margin: '0 0 10px' }}>Find stores that sell scratch and dent {what}</h2>
      <p style={{ fontSize: 15, color: '#374151', lineHeight: 1.8, margin: '0 0 14px' }}>
        Our directory lists {stores.length} scratch and dent and discount appliance stores in {states.length} states.
        We do not know what each store has in stock today, so call before you drive there.
      </p>
      <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', margin: '0 0 8px' }}>By state</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 6, marginBottom: 18 }}>
        {states.map(st => (
          <Link key={st} href={getStatePath(st)} style={cell}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{stateNames[st] || st}</div>
            <div style={{ fontSize: 11, color: '#64748B' }}>{byState[st]} {byState[st] === 1 ? 'store' : 'stores'}</div>
          </Link>
        ))}
      </div>
      <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', margin: '0 0 8px' }}>Cities with the most stores</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 6 }}>
        {cities.map(c => (
          <Link key={c.city + c.state} href={getCityPath(c.state, c.city)} style={cell}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{c.city}, {c.state}</div>
            <div style={{ fontSize: 11, color: '#64748B' }}>{c.n} stores</div>
          </Link>
        ))}
      </div>
    </section>
  );
}
