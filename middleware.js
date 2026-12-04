/* Login for the whole site (Vercel Routing Middleware, runs before every file is served).

   Set these in Vercel → Project → Settings → Environment Variables, then redeploy:
     AUTH_USERS   one "username:password" per line (or separated by commas), e.g.
                    ploy:some-long-password
                    manager:another-password
     AUTH_SECRET  a long random string used to sign the login cookie; changing it logs everyone out

   Until both are set the site stays locked. Only the login page and the logo are public. */

export const config = { matcher: '/:path*' };

const COOKIE = 'rens_session';
const DAYS = 7;
const PUBLIC = new Set(['/login', '/logo.webp']);

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s) => b64url(enc.encode(s));
const unb64urlText = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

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
function users() {
  // one per line; commas also separate users when the value is on a single line
  const raw = String(process.env.AUTH_USERS || '');
  return raw.split(raw.includes('\n') ? /\n/ : /,/).map((s) => s.trim()).filter(Boolean)
    .map((s) => { const i = s.indexOf(':'); return i > 0 ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : null; })
    .filter((u) => u && u[0] && u[1]);
}
async function makeToken(secret, user) {
  const exp = Math.floor(Date.now() / 1000) + DAYS * 86400, body = `${b64urlText(user)}.${exp}`;
  return `${body}.${await hmac(secret, body)}`;
}
async function readToken(secret, token) {
  const [u, exp, sig] = String(token || '').split('.');
  if (!u || !exp || !sig || +exp < Date.now() / 1000) return null;
  if (!(await same(secret, sig, await hmac(secret, `${u}.${exp}`)))) return null;
  try { const name = unb64urlText(u); return users().some(([n]) => n === name) ? name : null; } catch (e) { return null; }
}
const getCookie = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === name)?.slice(1).join('=');
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)/.test(n) && !n.startsWith('/login') ? n : '/');
const redirect = (to, extra = {}) => new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...extra } });
const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

export default async function middleware(req) {
  const url = new URL(req.url), path = url.pathname;
  const secret = process.env.AUTH_SECRET || '';
  const ready = secret.length >= 16 && users().length > 0;

  if (path === '/logout') return redirect('/login', { 'set-cookie': cookie('', 0) });

  if (path === '/login') {
    if (!ready) return page('setup');
    if (req.method === 'POST') {
      const form = await req.formData(), name = String(form.get('username') || '').trim(), pw = String(form.get('password') || '');
      let ok = false;
      for (const [n, p] of users()) if (n === name && (await same(secret, pw, p))) ok = true;
      if (!ok) { await new Promise((r) => setTimeout(r, 700)); return page('wrong', form.get('next')); }
      return redirect(safeNext(form.get('next')), { 'set-cookie': cookie(await makeToken(secret, name), DAYS * 86400) });
    }
    if (await readToken(secret, getCookie(req, COOKIE))) return redirect(safeNext(url.searchParams.get('next')));
    return page('', url.searchParams.get('next'));
  }

  if (PUBLIC.has(path)) return pass();
  if (ready && (await readToken(secret, getCookie(req, COOKIE)))) return pass();
  // not signed in: pages go to the login form, anything else (scripts, data) is refused
  const wantsPage = path === '/' || path.endsWith('.html') || (req.headers.get('accept') || '').includes('text/html');
  if (wantsPage) return redirect('/login' + (path !== '/' ? '?next=' + encodeURIComponent(path + url.search) : ''));
  return new Response('Sign in required', { status: 401, headers: { 'cache-control': 'no-store' } });
}

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(state, next) {
  const msg = state === 'wrong' ? '<p class="err" role="alert">Wrong username or password · 用户名或密码错误</p>'
    : state === 'setup' ? '<p class="err" role="alert">Login is not set up yet: add AUTH_USERS and AUTH_SECRET in Vercel, then redeploy.</p>' : '';
  const form = state === 'setup' ? '' : `<form method="post" action="/login">
      <input type="hidden" name="next" value="${esc(safeNext(next))}">
      <label>Username · 用户名<input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus></label>
      <label>Password · 密码<input name="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in · 登录</button>
    </form>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta name="theme-color" content="#12281c"><title>Sign in · Rens Cafe &amp; Bistro</title>
<link rel="icon" href="/logo.webp" type="image/webp">
<style>
  *{box-sizing:border-box} body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#12281c;color:#f1efd6;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
  .box{width:100%;max-width:360px;display:flex;flex-direction:column;align-items:center;gap:22px}
  img{width:220px;height:auto;border-radius:8px}
  form{width:100%;display:flex;flex-direction:column;gap:14px}
  label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:#cfcbb0}
  input{font:inherit;padding:11px 12px;border-radius:8px;border:1px solid rgba(241,239,214,.25);background:rgba(255,255,255,.06);color:#f1efd6}
  input:focus{outline:2px solid #c9a24a;outline-offset:1px;border-color:transparent}
  button{font:inherit;font-weight:600;margin-top:6px;padding:11px;border:0;border-radius:8px;background:#c9a24a;color:#12281c;cursor:pointer}
  button:hover{background:#d8b45e}
  .err{margin:0;width:100%;padding:10px 12px;border-radius:8px;background:rgba(236,106,95,.15);color:#ffb4ab;font-size:13.5px;text-align:center}
</style></head><body><main class="box"><img src="/logo.webp" alt="Rens Cafe &amp; Bistro" width="640" height="389">${msg}${form}</main></body></html>`;
  return new Response(html, { status: state === 'wrong' ? 401 : state === 'setup' ? 503 : 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
