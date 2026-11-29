'use client';

import { useState } from 'react';
import { trackEvent, PageEvent } from '@/components/TrackingLinks';

export default function CheckoutButton({ shopId, shopName, state }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCheckout() {
    if (!shopId) {
      setError('No store selected. Please use the link on your store page.');
      return;
    }
    setLoading(true);
    setError('');
    trackEvent('checkout_click', { store_id: String(shopId), state: state || '' });
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopId, shopName }),
      });
      const data = await res.json();
      if (data.success && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        setError(data.error || 'Failed to start checkout. Please try again.');
        setLoading(false);
      }
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  }

  return (
    <>
      <PageEvent name="upgrade_page_view" storeId={shopId || undefined} state={state || undefined} />
      {error && (
        <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 6, padding: 10, marginBottom: 14, color: '#DC2626', fontSize: 13 }}>
          {error}
        </div>
      )}
      <button
        onClick={handleCheckout}
        disabled={loading || !shopId}
        style={{
          width: '100%',
          background: loading ? '#9CA3AF' : '#10B981',
          color: '#fff',
          border: 'none',
          borderRadius: 10,
          padding: '14px 24px',
          fontSize: 16,
          fontWeight: 700,
          cursor: loading || !shopId ? 'not-allowed' : 'pointer',
        }}
      >
        {loading ? 'Opening secure checkout...' : 'Get the top place — $29/month →'}
      </button>
      <p style={{ fontSize: 12, color: '#64748B', textAlign: 'center', margin: '10px 0 0' }}>
        Secure payment by Gumroad · Cancel any time
      </p>
    </>
  );
}
