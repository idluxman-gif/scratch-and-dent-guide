import { addStop, stopToken } from '@/lib/mail';

/**
 * One-click unsubscribe for emails to shops (growth plan G9, G15).
 * GET /api/unsubscribe?e={email}&t={token}
 */
function page(message) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Scratch &amp; Dent Guide</title></head>` +
    `<body style="font-family:system-ui,sans-serif;max-width:520px;margin:60px auto;padding:0 20px;color:#0F172A"><h1 style="font-size:22px">Scratch &amp; Dent Guide</h1><p style="font-size:16px;line-height:1.6">${message}</p><p><a href="/" style="color:#10B981">Back to the directory</a></p></body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

async function handle(request) {
  const url = new URL(request.url);
  const email = (url.searchParams.get('e') || '').toLowerCase();
  const token = url.searchParams.get('t') || '';
  if (!email || !process.env.ADMIN_SECRET || token !== stopToken(email)) {
    return page('This link is not valid. Reply STOP to our email and we will remove you by hand.');
  }
  try {
    await addStop(email, 'unsubscribe-link');
  } catch {
    return page('Something went wrong. Reply STOP to our email and we will remove you by hand.');
  }
  return page('Done. You will get no more email from us.');
}

export const GET = handle;
export const POST = handle;
