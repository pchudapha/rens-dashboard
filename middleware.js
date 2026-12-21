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
  const msg = state === 'wrong' ? '<p class="err" role="alert">Wrong password. Please try again.</p>'
    : state === 'setup' ? '<p class="err" role="alert">The password is not set up yet.</p>' : '';
  const eye = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const body = state === 'computer'
    ? `<div class="card"><img class="logo" src="/logo.webp" alt="Rens Cafe &amp; Bistro" width="640" height="389"><div class="rule"><i></i></div>
       <p class="note">This dashboard is available on a computer only.</p><p class="note zh">此仪表板仅限在电脑上使用。</p></div>`
    : `<div class="card">
      <img class="logo" src="/logo.webp" alt="Rens Cafe &amp; Bistro" width="640" height="389">
      <div class="rule"><i></i></div>
      <h1>Management Dashboard</h1>
      <p class="sub">Enter the password to continue</p>
      ${msg}
      ${state === 'setup' ? '' : `<form method="post" action="/login">
        <input type="hidden" name="next" value="${esc(safeNext(next))}">
        <label for="pw">Password</label>
        <div class="field">
          <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
          <button type="button" class="eye" aria-label="Show password" onclick="var i=document.getElementById('pw');var show=i.type==='password';i.type=show?'text':'password';this.setAttribute('aria-label',show?'Hide password':'Show password');this.classList.toggle('on',show);i.focus()">${eye}</button>
        </div>
        <button type="submit" class="go">Sign in</button>
      </form>`}
    </div>
    <p class="foot">Rens Cafe &amp; Bistro · Ren Robot</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#12281c"><title>Sign in · Rens Cafe &amp; Bistro</title>
<link rel="icon" href="/logo.webp" type="image/webp">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Geist:wght@400;500;600&display=swap">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px;color:#f1efd6;
    font:15px/1.5 Geist,system-ui,-apple-system,"Segoe UI",sans-serif;
    background:radial-gradient(ellipse 80% 60% at 50% 35%,#1f3d2b 0%,#14291d 55%,#0d1d14 100%)}
  main{width:100%;max-width:400px;display:flex;flex-direction:column;align-items:center;gap:18px}
  .card{position:relative;width:100%;padding:36px 34px 32px;text-align:center;border-radius:14px;
    background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02));
    border:1px solid rgba(201,162,79,.55);box-shadow:0 24px 60px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(6px)}
  .card::before{content:"";position:absolute;inset:7px;border:1px solid rgba(201,162,79,.22);border-radius:9px;pointer-events:none}
  .logo{display:block;width:190px;max-width:70%;height:auto;margin:0 auto;border-radius:6px}
  .rule{display:flex;align-items:center;justify-content:center;margin:22px 0 18px}
  .rule::before,.rule::after{content:"";height:1px;width:64px;background:linear-gradient(90deg,transparent,rgba(201,162,79,.8))}
  .rule::after{transform:scaleX(-1)}
  .rule i{width:6px;height:6px;margin:0 10px;background:#c9a24f;transform:rotate(45deg)}
  h1{margin:0;font:600 26px/1.2 "Cormorant Garamond",Georgia,serif;letter-spacing:.02em;color:#f4e7c3}
  .sub{margin:6px 0 0;font-size:13.5px;color:#a9b29a}
  form{margin-top:24px;display:flex;flex-direction:column;text-align:left}
  label{font-size:12px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:#c9b98a;margin-bottom:8px}
  .field{position:relative}
  .field input{width:100%;font:inherit;font-size:15px;letter-spacing:.04em;padding:12px 44px 12px 14px;border-radius:9px;color:#f1efd6;
    background:rgba(0,0,0,.28);border:1px solid rgba(241,239,214,.18);outline:none;transition:border-color .15s,box-shadow .15s}
  .field input:focus{border-color:#c9a24f;box-shadow:0 0 0 3px rgba(201,162,79,.18)}
  .eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:7px;background:transparent;color:#a9b29a;cursor:pointer}
  .eye:hover,.eye.on{color:#f1efd6} .eye svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .go{font:inherit;font-size:15px;font-weight:600;letter-spacing:.03em;margin-top:18px;padding:12px;border:0;border-radius:9px;cursor:pointer;color:#14291d;
    background:linear-gradient(180deg,#dcbc6c,#c49a45);box-shadow:0 6px 18px rgba(201,162,79,.25),inset 0 1px 0 rgba(255,255,255,.35);transition:filter .15s,transform .05s}
  .go:hover{filter:brightness(1.07)} .go:active{transform:translateY(1px)}
  .err{margin:18px 0 0;padding:10px 12px;border-radius:9px;font-size:13.5px;color:#ffc9c2;background:rgba(220,80,64,.14);border:1px solid rgba(220,80,64,.35)}
  .note{margin:0;font-size:16px} .note.zh{margin-top:6px;font-size:15px;opacity:.8}
  .foot{margin:0;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:rgba(169,178,154,.6)}
</style></head><body><main>${body}</main></body></html>`;
  const status = state === 'wrong' ? 401 : state === 'setup' ? 503 : state === 'computer' ? 403 : 200;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
