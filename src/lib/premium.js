/**
 * Premium shop state helpers using Vercel KV.
 * Key pattern: premium:sad:{shopId}
 * Value: { subscriptionId, email, ownerEmail, since, expiresAt, active }
 *
 * Gumroad doesn't have native recurring billing tracking on our end, so we track a 32-day
 * expiry. When the listing expires the upgrade CTA reappears so the owner
 * can renew for another month.
 *
 * ownerEmail: optional store owner email used to forward leads directly.
 */

const KV_PREFIX = 'premium:sad';
const PREMIUM_DAYS = 32; // slight buffer over 30 days

async function getKv() {
  const { getKvClient } = await import('@/lib/kv');
  return getKvClient();
}

export async function isPremium(shopId) {
  try {
    const store = await getKv();
    const record = await store.get(`${KV_PREFIX}:${shopId}`);
    if (!record?.active) return false;
    if (record.expiresAt && new Date(record.expiresAt) < new Date()) return false;
    return true;
  } catch {
    return false;
  }
}

export async function getPremiumIds() {
  try {
    const store = await getKv();
    const keys = await store.keys(`${KV_PREFIX}:*`);
    if (!keys.length) return [];
    const records = await store.mget(...keys);
    const now = new Date();
    return keys
      .filter((k, i) => records[i]?.active && !(records[i].expiresAt && new Date(records[i].expiresAt) < now))
      .map(k => k.slice(KV_PREFIX.length + 1));
  } catch {
    return [];
  }
}

/** Free claim record (growth plan G11): { name, role, email, phone, status, at } */
export async function getClaim(shopId) {
  try {
    const store = await getKv();
    return await store.get(`claim:sad:${shopId}`);
  } catch {
    return null;
  }
}

export async function setPremium(shopId, { paymentId, email, ownerEmail }) {
  const store = await getKv();
  const since = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PREMIUM_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await store.set(`${KV_PREFIX}:${shopId}`, {
    paymentId,
    email,
    ...(ownerEmail ? { ownerEmail } : {}),
    since,
    expiresAt,
    active: true,
  });
}

export async function revokePremium(shopId) {
  try {
    const store = await getKv();
    const existing = await store.get(`${KV_PREFIX}:${shopId}`);
    if (existing) {
      await store.set(`${KV_PREFIX}:${shopId}`, { ...existing, active: false });
    }
  } catch (err) {
    console.error('[premium] revoke error:', err);
  }
}

export async function getPremiumRecord(shopId) {
  try {
    const store = await getKv();
    return await store.get(`${KV_PREFIX}:${shopId}`);
  } catch {
    return null;
  }
}
