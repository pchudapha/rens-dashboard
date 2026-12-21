/* Password for the whole site (Vercel Routing Middleware, runs before every file is served).
   Works like the EV dashboard: one shared password, a signed session cookie for 12 hours.

   Set these in Vercel → Project → Settings → Environment Variables (Production), then redeploy:
     DASHBOARD_PASSWORD  the password everyone types
     SESSION_SECRET      a long random string (at least 16 characters) that signs the session cookie;
                         changing it, or the password, signs everyone out

   Until both are set the login page says so and the dashboard stays locked.
   Phones and tablets are always refused the page: their browsers say so in the user agent.
   An iPad asking for the desktop site looks like a Mac here; the check in index.html catches it. */

export const config = { matcher: '/:path*' };

const COOKIE = 'rens_session';
const HOURS = 12;
const PUBLIC = new Set(['/logo.webp']);
const MOBILE = /iPhone|iPod|iPad|Android|Windows Phone|BlackBerry|Opera Mini|IEMobile|Mobile|Tablet|Silk|Kindle|PlayBook/i;

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
// compare two strings without leaking where they differ
async function same(secret, a, b) {
  const [x, y] = await Promise.all([hmac(secret, 'cmp:' + a), hmac(secret, 'cmp:' + b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0 && x.length === y.length;
}
// the cookie is "expiry.signature"; the signature also covers the password, so changing it signs everyone out
const signKey = (secret, pw) => `${secret}|${pw}`;
async function makeToken(secret, pw) {
  const exp = String(Math.floor(Date.now() / 1000) + HOURS * 3600);
  return `${exp}.${await hmac(signKey(secret, pw), exp)}`;
}
async function validToken(secret, pw, token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !(+exp > Date.now() / 1000)) return false;
  return same(secret, sig, await hmac(signKey(secret, pw), exp));
}
const getCookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.slice(1).join('=');
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) && !n.startsWith('/login') ? n : '/');
const redirect = (to, extra = {}) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...extra } });
const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

export default async function middleware(req) {
  const url = new URL(req.url), path = url.pathname;
  const wantsPage = path === '/' || path.endsWith('.html') || path === '/login' || (req.headers.get('accept') || '').includes('text/html');
  if (wantsPage && MOBILE.test(req.headers.get('user-agent') || '')) return page('computer');
  if (PUBLIC.has(path)) return pass();

  const secret = process.env.SESSION_SECRET || '', pw = process.env.DASHBOARD_PASSWORD || '';
  const ready = secret.length >= 16 && pw.length > 0;

  if (path === '/logout') return redirect('/login', { 'set-cookie': cookie('', 0) });
  if (path === '/login') {
    if (!ready) return page('setup');
    if (req.method === 'POST') {
      const form = await req.formData().catch(() => null);
      const typed = String((form && form.get('password')) || '');
      if (!typed || !(await same(secret, typed, pw))) {
        await new Promise((r) => setTimeout(r, 700));
        return page('wrong', form && form.get('next'));
      }
      return redirect(safeNext(form.get('next')), { 'set-cookie': cookie(await makeToken(secret, pw), HOURS * 3600) });
    }
    if (await validToken(secret, pw, getCookie(req, COOKIE))) return redirect(safeNext(url.searchParams.get('next')));
    return page('', url.searchParams.get('next'));
  }

  if (ready && (await validToken(secret, pw, getCookie(req, COOKIE)))) return pass();
  // not signed in: pages go to the login form, anything else (scripts, data) is refused
  if (wantsPage) return redirect('/login' + (path !== '/' ? '?next=' + encodeURIComponent(path + url.search) : ''));
  return new Response('Sign in required', { status: 401, headers: { 'cache-control': 'no-store' } });
}

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(state, next) {
  const msg = state === 'wrong' ? '<p class="err" role="alert">Wrong password · 密码错误</p>'
    : state === 'setup' ? '<p class="err" role="alert">The password is not set up yet · 尚未设置密码</p>' : '';
  const body = state === 'computer'
    ? '<p class="note">This dashboard is available on a computer only.</p><p class="note zh">此仪表板仅限在电脑上使用。</p>'
    : `<div class="card">
      <h1>Sign in <span>· 登录</span></h1>
      <p class="sub">Enter the password to open the dashboard · 请输入密码以打开仪表板</p>
      ${msg}
      ${state === 'setup' ? '' : `<form method="post" action="/login">
        <input type="hidden" name="next" value="${esc(safeNext(next))}">
        <label for="pw">Password · 密码</label>
        <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
        <button type="submit">Sign in · 登录</button>
      </form>`}
    </div>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#12281c"><title>Sign in · Rens Cafe &amp; Bistro</title>
<link rel="icon" href="/logo.webp" type="image/webp">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#12281c;color:#f1efd6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  main{width:100%;max-width:380px;display:flex;flex-direction:column;align-items:center;gap:24px;text-align:center}
  img{width:220px;max-width:70%;height:auto;border-radius:8px}
  .card{width:100%;text-align:left;background:#fff;color:#14213d;border-radius:16px;padding:28px;box-shadow:0 10px 30px rgba(0,0,0,.25)}
  h1{margin:0;font-size:20px;font-weight:600} h1 span{color:#6b7280;font-weight:500}
  .sub{margin:4px 0 0;font-size:13px;color:#6b7280}
  form{margin-top:22px;display:flex;flex-direction:column}
  label{font-size:13px;font-weight:500;color:#374151;margin-bottom:6px}
  input[type=password]{font:inherit;font-size:14px;padding:10px 12px;border-radius:8px;border:1px solid #d1d5db;outline:none}
  input[type=password]:focus{border-color:#134074;box-shadow:0 0 0 1px #134074}
  button{font:inherit;font-size:14px;font-weight:600;margin-top:16px;padding:10px;border:0;border-radius:8px;background:#0b2545;color:#fff;cursor:pointer}
  button:hover{background:#134074}
  .err{margin:16px 0 0;padding:9px 12px;border-radius:8px;background:#fdecea;color:#b42318;font-size:13.5px}
  .note{margin:0;font-size:16px} .zh{font-size:15px;opacity:.8}
</style></head><body><main><img src="/logo.webp" alt="Rens Cafe &amp; Bistro" width="640" height="389">${body}</main></body></html>`;
  const status = state === 'wrong' ? 401 : state === 'setup' ? 503 : state === 'computer' ? 403 : 200;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
