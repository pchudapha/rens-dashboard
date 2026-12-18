/* Owner-only access (Vercel Routing Middleware, runs before every file is served).

   While CLOSED is true, the dashboard and all its files (including config.js, which holds the sheet link)
   are refused to everyone except the owner. Only the "closed" notice and the logo are public.

   The owner gets in by opening /owner?key=<owner key> once in each browser. That sets a cookie for a year.
   Only a SHA-256 hash of the key is stored here, so the key cannot be read from the code.
   /owner/out removes the cookie from that browser.

   To open the dashboard to everyone again: set CLOSED = false and push.

   Phones and tablets are always refused the page (open or closed): their browsers say so in the user agent.
   An iPad asking for the desktop site looks like a Mac here; the check in index.html catches it. */

const CLOSED = false;
const OWNER_KEY_SHA256 = '6b0a6173b8e532941ebed0bb14c48a29fe6fb0466bdd1bbea877da331d8d7324';

export const config = { matcher: '/:path*' };

const COOKIE = 'rens_owner';
const YEAR = 365 * 86400;
const PUBLIC = new Set(['/logo.webp']);

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// constant-time compare of two hex strings of the same length
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const isOwnerKey = async (key) => !!key && same(await sha256(key), OWNER_KEY_SHA256);
const getCookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.slice(1).join('=');
const setCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const redirect = (to, cookie) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', 'set-cookie': cookie } });
const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

const MOBILE = /iPhone|iPod|iPad|Android|Windows Phone|BlackBerry|Opera Mini|IEMobile|Mobile|Tablet|Silk|Kindle|PlayBook/i;

export default async function middleware(req) {
  const url = new URL(req.url), path = url.pathname;
  const wantsPage = path === '/' || path.endsWith('.html') || (req.headers.get('accept') || '').includes('text/html');
  if (wantsPage && MOBILE.test(req.headers.get('user-agent') || '')) return closed(403, 'computer');
  if (!CLOSED) return pass();

  if (path === '/owner') {
    const key = url.searchParams.get('key') || '';
    if (await isOwnerKey(key)) return redirect('/', setCookie(encodeURIComponent(key), YEAR));
    await new Promise((r) => setTimeout(r, 700));
    return closed(403);
  }
  if (path === '/owner/out') return redirect('/', setCookie('', 0));
  if (PUBLIC.has(path)) return pass();
  if (await isOwnerKey(decodeURIComponent(getCookie(req, COOKIE) || ''))) return pass();

  return wantsPage ? closed(503) : new Response('Not available', { status: 403, headers: { 'cache-control': 'no-store' } });
}

function closed(status, why) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#12281c"><title>Rens Cafe &amp; Bistro</title>
<link rel="icon" href="/logo.webp" type="image/webp">
<style>
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:32px 24px;text-align:center;
    background:#12281c;color:#f1efd6;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  img{width:240px;max-width:70%;height:auto;border-radius:8px;margin-bottom:8px}
  p{margin:0} .zh{font-size:15px;opacity:.8}
</style></head><body>
<img src="/logo.webp" alt="Rens Cafe &amp; Bistro" width="640" height="389">
${why === 'computer' ? '<p>This dashboard is available on a computer only.</p><p class="zh">此仪表板仅限在电脑上使用。</p>' : '<p>This dashboard is not open yet.</p><p class="zh">此仪表板暂未开放。</p>'}
</body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
