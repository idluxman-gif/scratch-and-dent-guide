import Link from 'next/link';
import { MapPin, Phone } from 'lucide-react';

/**
 * Store card in the city list (shared by the city page and the /upgrade preview, 2026-12-15).
 * premium: green border, dark green header, "FEATURED LISTING" badge (same look as before).
 * href: null renders a plain box (used for the invented example on /upgrade).
 * ratingSource: label after the rating; real stores use "Google, Mar 2026".
 */
export default function StoreCard({ store, href, premium = false, topRated = false, ratingSource = 'Google, Mar 2026' }) {
  const style = {
    background: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
    textDecoration: 'none',
    color: 'inherit',
    border: premium ? '2px solid #10B981' : '1px solid #E2E8F0',
    display: 'block',
  };
  const body = (
    <>
      <div style={{ background: premium ? 'linear-gradient(135deg, #064E3B 0%, #065F46 100%)' : '#F0FDF4', height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <svg width="28" height="42" viewBox="0 0 36 52" fill="none">
          <rect x="2" y="2" width="32" height="48" rx="4" stroke="#10B981" strokeWidth="2.5" fill="none"/>
          <line x1="2" y1="20" x2="34" y2="20" stroke="#10B981" strokeWidth="2"/>
          <rect x="9" y="11" width="9" height="2.5" rx="1.25" fill="#10B981"/>
          <rect x="9" y="33" width="9" height="2.5" rx="1.25" fill="#10B981"/>
        </svg>
        {premium && (
          <span style={{ position: 'absolute', top: 8, left: 8, background: '#10B981', color: '#fff', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 700 }}>
            ★ FEATURED LISTING
          </span>
        )}
        {!premium && topRated && (
          <span style={{ position: 'absolute', top: 8, left: 8, background: '#10B981', color: '#fff', padding: '2px 7px', borderRadius: 10, fontSize: 10, fontWeight: 700 }}>★ Top Rated</span>
        )}
      </div>
      <div style={{ padding: '14px 16px 18px' }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: '#0F172A' }}>{store.n}</h3>
        <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 4 }}><MapPin size={12} color="#64748B"/>{store.a}</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, marginBottom: 6 }}>
          {store.v > 0 ? (<>
          <span style={{ color: '#F59E0B' }}>{'★'.repeat(Math.round(store.r))}</span>
          <span style={{ color: '#64748B' }}>{store.r} ({store.v.toLocaleString()}) · {ratingSource}</span>
          </>) : <span style={{ color: '#64748B' }}>No rating yet</span>}
        </div>
        {store.p && <p style={{ fontSize: 13, color: '#64748B', margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}><Phone size={12} color="#64748B"/>{store.p}</p>}
      </div>
    </>
  );
  return href ? <Link href={href} style={style}>{body}</Link> : <div style={style}>{body}</div>;
}
