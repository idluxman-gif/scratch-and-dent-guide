import { createClient } from '@vercel/kv';

/**
 * One KV client with cache: 'no-store'.
 * The default @vercel/kv client uses fetch cache "default", so Next.js page
 * renders kept old answers (a paid listing never showed as premium).
 */
let client;

export function getKvClient() {
  if (!client) {
    client = createClient({
      url: process.env.KV_REST_API_URL,
      token: process.env.KV_REST_API_TOKEN,
      cache: 'no-store',
    });
  }
  return client;
}
