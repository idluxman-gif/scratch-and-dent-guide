'use client';

import { partnersFor } from '@/config/partners';
import { trackEvent } from '@/components/TrackingLinks';

/**
 * Partner block (growth plan G22). Renders nothing while src/config/partners.js is empty.
 * Places: city pages with 0-2 stores, the end of store pages, warranty / buying-guide posts.
 * Each link: rel="sponsored nofollow", marked "Paid link", fires partner_click.
 */
export default function PartnerOffer({ place, state, city }) {
  const offers = partnersFor(place).slice(0, 1);
  if (!offers.length) return null;
  return (
    <aside style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: '16px 18px', margin: '24px 0' }}>
      {offers.map(o => (
        <div key={o.id}>
          <div style={{ fontSize: 11, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Paid link</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', marginBottom: 4 }}>{o.title}</div>
          <p style={{ fontSize: 14, color: '#475569', margin: '0 0 10px' }}>{o.text}</p>
          <a href={o.url} target="_blank" rel="sponsored nofollow noopener"
            onClick={() => trackEvent('partner_click', { partner: o.id, place, state: state || '', city: city || '' })}
            style={{ color: '#047857', fontWeight: 700 }}>
            {o.cta} &rarr;
          </a>
        </div>
      ))}
    </aside>
  );
}
