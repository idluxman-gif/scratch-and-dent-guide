'use client';

import { useEffect, useState } from 'react';
import { countStat, trackEvent } from '@/components/TrackingLinks';

/**
 * Box for store owners who come from our claim emails (?ref=claim-email or ?ref=claim-followup).
 * Normal visitors see nothing: the box renders only in the browser, after the ref check.
 * The ref is removed from the address bar, so shared links stay clean (the canonical is the clean URL).
 * Counters: stat:sad:{id}:{YYYYMM}:ownerview / ownerclick (+ stat:sad:all:{YYYYMM}:...).
 */
const REFS = new Set(['claim-email', 'claim-followup']);

export default function OwnerClaimBox({ storeId, storeName }) {
  const [ref, setRef] = useState(null);

  useEffect(() => {
    let r = null;
    try { r = new URLSearchParams(window.location.search).get('ref'); } catch { /* ignore */ }
    if (!REFS.has(r)) return;
    setRef(r);
    let seen = false;
    try {
      const k = `ownerbox:${storeId}`;
      seen = !!window.sessionStorage.getItem(k);
      window.sessionStorage.setItem(k, '1');
    } catch { /* private mode: count anyway */ }
    if (!seen) {
      countStat(storeId, 'ownerview');
      trackEvent('owner_box_view', { store_id: String(storeId), ref: r });
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('ref');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
  }, [storeId]);

  if (!ref) return null;

  const onClick = () => {
    countStat(storeId, 'ownerclick');
    trackEvent('claim_click', { store_id: String(storeId), source: 'owner_box', ref });
  };

  return (
    <div role="region" aria-label="Claim this listing"
      style={{ background: '#ECFDF5', border: '2px solid #10B981', borderRadius: 14, padding: '18px 20px', marginBottom: 20 }}>
      <p style={{ margin: '0 0 4px', fontSize: 19, fontWeight: 800, color: '#064E3B' }}>Is this your store? Claim it free, 2 minutes</p>
      <p style={{ margin: '0 0 14px', fontSize: 14, color: '#065F46', lineHeight: 1.5 }}>
        Correct the details for {storeName}, show &ldquo;Owner verified&rdquo; on this page, and get customer requests sent straight to you.
      </p>
      <a href={`/claim?shopId=${storeId}`} onClick={onClick}
        style={{ display: 'inline-block', background: '#047857', color: '#fff', fontWeight: 700, fontSize: 16, padding: '12px 22px', borderRadius: 10, textDecoration: 'none' }}>
        Claim this listing
      </a>
    </div>
  );
}
