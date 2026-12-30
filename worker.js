// worker.js — KAVO Grid server: static assets + a tiny sync API backed by
// Cloudflare D1. Every synced localStorage key is one row in `sync`
// (key, json, updated_at). Both the storefront and the admin console talk to
// this via lib/cloud-sync.js.
//
//   GET  /api/sync            -> [{key, updatedAt}]           (index, for polling)
//   GET  /api/sync/:key       -> {key, json, updatedAt} | 404
//   PUT  /api/sync/:key       -> body {json}                   (upsert)
//   POST /api/rec/:key        -> body {upserts:[], deletes:[]} (orders/clients/inquiries, per record)
//   POST /api/auth/signup|login|social -> client accounts (hashed passwords)
//   POST /api/visit           -> records a storefront visit (public)
//   GET  /api/visits?since=ms -> {count, last:[...]}            (admin)
//   GET  /api/health          -> {ok:true}
//
// SECURITY: set a secret named ADMIN_TOKEN in the Worker's Variables &
// Secrets (Settings → Variables & Secrets → Add → Secret). Once it is set:
//   · business records (staff accounts, quotations, deliveries, LPOs,
//     receipts, notifications, quotes) can only be READ or written with
//     header X-Admin-Token — the public website never sees them;
//   · catalogue / hero / rates / coming-soon can only be written by the admin;
//   · visitors can add or update their own orders, inquiries and sign-ups but
//     can never delete or wipe other records (server-side merge).
// The admin console asks for the token once (Settings → Cloud sync).

const PUBLIC_KEYS = new Set(['pps_hero_media', 'pps_products', 'pps_currency_rates', 'pps_coming_soon']);
const CUSTOMER_KEYS = new Set(['pps_orders', 'pps_inquiries', 'pps_clients']);
const PRIVATE_KEYS = new Set([
  'pps_quotes', 'pps_quotations', 'pps_seq_quotations', 'pps_seq_quote_files',
  'pps_deliveries', 'pps_lpos', 'pps_notifications', 'pps_users',
  'pps_receipts', 'pps_deliveries_seq', 'pps_lpos_seq',
  'pps_letters', 'pps_letters_seq', 'pps_letterhead',
  'pps_accounts', 'pps_accounts_cfg', 'pps_vouchers'
]);
const ALL_KEYS = new Set([...PUBLIC_KEYS, ...CUSTOMER_KEYS, ...PRIVATE_KEYS]);
const MAX_BYTES = 4 * 1024 * 1024;
const IMG_MAX = 1500000;
// v28: product / coming-soon photos are stored once in the imgs table and the
// catalogue keeps only short /api/img/<id> links, so the catalogue never hits
// the database's ~2 MB-per-value limit again.
const IMG_KEYS = new Set(['pps_products', 'pps_coming_soon']);
// v29: an order placed from the website is re-priced here from the live
// catalogue, so a customer can never change prices, totals or payment status
// in their browser. Imported / made-to-order items cannot be paid on delivery.
async function repriceOrders(db, list) {
  if (!Array.isArray(list)) return list;
  const row = await db.prepare('SELECT json FROM sync WHERE key = ?').bind('pps_products').first();
  let prods = []; try { prods = JSON.parse(row ? row.json : '[]'); } catch (e) {}
  const byId = new Map((Array.isArray(prods) ? prods : []).map((p) => [String(p && p.id), p]));
  return list.map((o) => {
    if (!o || typeof o !== 'object' || !Array.isArray(o.items)) return o;
    let special = false;
    const items = o.items.map((it) => {
      const p = byId.get(String(it && (it.productId || it.id)));
      const qty = Math.max(1, Math.min(100000, Math.floor(Number(it && it.qty) || 1)));
      if (!p) return { ...it, qty, price: 0, import_fee: 0, notInCatalogue: true };
      if (p.imported === true || p.featured === true) special = true;
      return { ...it, qty, name: p.name, sku: p.sku || '', price: Number(p.salePrice || p.regularPrice) || 0,
        import_fee: p.imported === true ? (Number(p.import_fee) || 0) : 0, imported: p.imported === true, home_bested: p.home_bested === true };
    });
    const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0);
    const importFees = items.reduce((s, it) => s + (it.import_fee || 0) * it.qty, 0);
    const pickup = o.paymentTerms === 'Pay in Store';
    const delivery = pickup ? 0 : Math.max(0, Math.min(200000, Number(o.deliveryFee != null ? o.deliveryFee : o.transportFee) || 0));
    const total = subtotal + importFees + delivery;
    let terms = ['On Delivery', 'Pay in Store', 'Advance Payment'].includes(o.paymentTerms) ? o.paymentTerms : 'Advance Payment';
    if (special && terms === 'On Delivery') terms = 'Advance Payment';
    const later = terms !== 'Advance Payment';
    const out = { ...o, items, total, importFees, transportFee: delivery, deliveryFee: delivery,
      totals: { ...(o.totals || {}), subtotal, importFees, deliveryFee: delivery, grandTotal: total },
      paymentTerms: terms, payOnDelivery: later, payInStore: terms === 'Pay in Store', awaitingArrival: terms === 'On Delivery',
      amountDueNow: later ? 0 : total, balanceDue: later ? total : 0, status: 'Pending',
      paymentStatus: terms === 'On Delivery' ? 'Payable on delivery' : terms === 'Pay in Store' ? 'Payable at our store' : 'Awaiting payment',
      source: 'storefront' };
    delete out.paymentVerifiedAt; delete out.paymentVerifiedBy;
    return out;
  });
}
async function shaHex(s) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function externalizeImages(db, value) {
  let data; try { data = JSON.parse(value); } catch (e) { return value; }
  let n = 0;
  const walk = async (v) => {
    if (typeof v === 'string') {
      const m = v.length > 200 && v.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
      if (!m || m[2].length > IMG_MAX) return v;
      const id = 'pi' + await shaHex(m[2]);
      await db.prepare('INSERT INTO imgs (id, mime, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING').bind(id, m[1], m[2], Date.now()).run();
      n++; return '/api/img/' + id;
    }
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = await walk(v[i]); return v; }
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = await walk(v[k]); return v; }
    return v;
  };
  data = await walk(data);
  return n ? JSON.stringify(data) : value;
}

const SEC_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'SAMEORIGIN',
};
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC_HEADERS };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || !b || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Admin = token matches. With no ADMIN_TOKEN configured everyone is treated as
// admin (open mode, as before) so nothing breaks until the secret is added.
const isAdmin = (req, env) => !env.ADMIN_TOKEN || safeEqual(req.headers.get('x-admin-token'), env.ADMIN_TOKEN);

// ── Staff sessions (v26) ──────────────────────────────────────────────────
// Employees sign in on ANY device with their own username + password. The
// server checks them against pps_users and issues a session token, so staff
// no longer need the master admin password to sync. Sessions end when the
// account is suspended, deleted, its password is changed, or the admin
// presses "Sign out everywhere" (user.sessionsRevokedAt).
const STAFF_TTL = 12 * 3600e3, STAFF_TTL_LONG = 30 * 864e5;
let usersCache = { at: 0, list: null };
async function readUsers(db, fresh) {
  if (!fresh && usersCache.list && Date.now() - usersCache.at < 8000) return usersCache.list;
  const row = await db.prepare("SELECT json FROM sync WHERE key = 'pps_users'").first();
  let l = []; try { l = row ? JSON.parse(row.json) : []; } catch (e) {} if (!Array.isArray(l)) l = [];
  usersCache = { at: Date.now(), list: l }; return l;
}
const publicUser = (u) => { const o = { ...u }; delete o.password; delete o._newPw; return o; };
async function sessionOf(req, env) {
  const t = String(req.headers.get('x-admin-token') || '');
  if (!/^st_[A-Za-z0-9_-]{20,}$/.test(t) || !env.DB) return null;
  await ensureTable(env.DB);
  const row = await env.DB.prepare('SELECT * FROM staff_sessions WHERE token = ?').bind(t).first();
  if (!row || row.expires_at < Date.now()) return null;
  const u = (await readUsers(env.DB)).find((x) => x && x.id === row.user_id);
  if (!u || u.isActive === false || (Number(u.sessionsRevokedAt) || 0) > row.created_at) return null;
  return { token: t, user: u, role: u.role === 'admin' ? 'admin' : 'staff', created: row.created_at };
}
// Full access = master token, or a signed-in employee/admin session.
async function accessOf(req, env) {
  if (isAdmin(req, env)) return { admin: true, role: 'admin', master: true, session: null };
  const s = await sessionOf(req, env);
  return s ? { admin: true, role: s.role, master: false, session: s } : { admin: false, role: null, master: false, session: null };
}
const newToken = () => { const b = new Uint8Array(24); crypto.getRandomValues(b); return 'st_' + btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

// Tiny user-agent reader for the visitor reports.
function uaInfo(ua) {
  ua = String(ua || '');
  const device = /ipad|tablet/i.test(ua) ? 'Tablet' : /mobile|android|iphone/i.test(ua) ? 'Mobile' : 'Desktop';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) && /Version\//.test(ua) ? 'Safari' : /bot|crawl|spider/i.test(ua) ? 'Bot' : 'Other';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  return { device, browser, os, bot: /bot|crawl|spider|slurp|preview|headless/i.test(ua) };
}
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);
const EAT = 3 * 3600e3; // Kampala time (UTC+3) for "today"
const dayStart = (t) => Math.floor((t + EAT) / 864e5) * 864e5 - EAT;

// Writes must come from this site (blocks other websites posting into the DB).
function sameOrigin(req, url) {
  const o = req.headers.get('origin');
  if (!o) return true;
  try { return new URL(o).host === url.host; } catch (e) { return false; }
}

// ── Customer-list merging (orders, clients, inquiries) ────────────────────
// Every browser numbers new records from its own copy, so two customers on
// different devices can both create "#KG-0007". The server detects that (same
// id, different customer) and gives the newcomer the next free number instead
// of overwriting. Visitors can only ADD records (and reply on inquiries); they
// can never change or remove existing ones. A stale admin write keeps any
// records that arrived after the admin's last refresh.
const ID_RULES = {
  pps_orders: { re: /^#(?:PPS|KG)-(\d+)$/, make: (n) => '#KG-' + String(n).padStart(4, '0'), who: (x) => [String(x.customerEmail || x.clientId || x.clientName || '').toLowerCase(), x.date || ''].join('|') },
  pps_clients: { re: /^client_(\d+)$/, make: (n) => 'client_' + String(n).padStart(3, '0'), who: (x) => String(x.email || '').trim().toLowerCase() },
  pps_inquiries: { re: /^#INQ-(\d+)$/, make: (n) => '#INQ-' + n, who: (x) => [String(x.email || '').toLowerCase(), x.subject || '', x.date || ''].join('|') },
};
const idOf = (x) => x && (x.id != null && x.id !== '' ? String(x.id) : (x.email ? 'e:' + String(x.email).toLowerCase() : null));
function mergeThreads(a, b) {
  const t = new Map();
  (a || []).forEach((m) => t.set(m && m.id != null ? String(m.id) : JSON.stringify(m), m));
  (b || []).forEach((m) => {
    const k = m && m.id != null ? String(m.id) : JSON.stringify(m), p = t.get(k);
    if (!p) { t.set(k, m); return; }
    const o = { ...p, ...m }; Object.keys(o).forEach((f) => { if (/^readBy/.test(f)) o[f] = !!(p[f] || m[f]); }); t.set(k, o);
  });
  return [...t.values()];
}
function mergeList(key, oldJson, newJson, mode) {
  let a, b;
  try { a = JSON.parse(oldJson); b = JSON.parse(newJson); } catch (e) { return null; }
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  const rule = ID_RULES[key];
  if (mode === 'admin') {
    const mine = new Set(b.map(idOf).filter(Boolean));
    const extra = a.filter((x) => { const k = idOf(x); return k && !mine.has(k); });
    return JSON.stringify(extra.concat(b));
  }
  const out = a.slice(), pos = new Map();
  out.forEach((x, i) => { const k = idOf(x); if (k) pos.set(k, i); });
  let max = 0;
  if (rule) out.concat(b).forEach((x) => { const m = x && rule.re.exec(String(x.id || '')); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  const fresh = [];
  b.forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const k = idOf(x); if (!k) return;
    const i = pos.get(k);
    if (i == null) { fresh.push(x); pos.set(k, -1); return; }
    if (i < 0) return;
    const prev = out[i];
    if (rule && rule.who(prev) !== rule.who(x)) {
      if (key === 'pps_clients' && out.some((c) => rule.who(c) === rule.who(x))) return;
      const nx = { ...x, id: rule.make(++max) }; fresh.push(nx); pos.set(nx.id, -1); return;
    }
    if (key === 'pps_inquiries' && Array.isArray(x.thread)) out[i] = { ...prev, thread: mergeThreads(prev.thread, x.thread) };
  });
  return JSON.stringify(fresh.concat(out));
}

function applyOps(key, list, ups, dels, admin, own) {
  const inq = key === 'pps_inquiries' && !admin;
  const stamp = (x) => { if (key === 'pps_inquiries' && admin) return { ...x, ak: x.ak || newAk() }; if (!inq) return x; const o = { ...x }; delete o._g; delete o.gh; delete o.ghs; o.ak = newAk(); delete o.meta; if (own && own.meta) o.meta = own.meta; if (own && own.gh) o.gh = own.gh; return o; };
  const rule = ID_RULES[key], out = list.slice(), pos = new Map(), renamed = {};
  out.forEach((x, i) => { const k = idOf(x); if (k) pos.set(k, i); });
  let max = 0;
  if (rule) out.concat(ups).forEach((x) => { const m = x && rule.re.exec(String(x.id || '')); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  const dupClient = (x) => key === 'pps_clients' && rule.who(x) && out.concat(fresh).some((c) => c !== x && rule.who(c) === rule.who(x));
  const fresh = [];
  ups.forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const k = idOf(x); if (!k) return;
    const i = pos.get(k);
    if (i == null) { if (!admin && dupClient(x)) return; fresh.push(stamp(x)); pos.set(k, -1); return; }
    if (i < 0) return;
    const prev = out[i];
    if (admin) {
      if (key === 'pps_inquiries') { const o = { ...x, thread: mergeThreads(prev.thread, x.thread) }; delete o._g; out[i] = keepInquirySecrets([prev], [o])[0]; } else out[i] = x;
      return;
    }
    if (rule && rule.who(prev) !== rule.who(x)) {
      if (dupClient(x)) return;
      const nid = rule.make(++max); renamed[x.id] = nid; fresh.push(stamp({ ...x, id: nid })); pos.set(nid, -1); return;
    }
    // v33: only the person who sent an inquiry (same signed-in email, or the
    // same guest browser) can add messages to it.
    if (inq && !ownsInquiry(prev, own)) return;
    if (key === 'pps_inquiries' && Array.isArray(x.thread)) out[i] = { ...prev, thread: mergeThreads(prev.thread, x.thread) };
  });
  let result = fresh.concat(out);
  if (dels.length) { const d = new Set(dels); result = result.filter((x) => !d.has(idOf(x))); }
  return { list: result, renamed };
}

let tableReady = false;
async function ensureTable(db) {
  if (tableReady) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS sync (key TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS imgs (id TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, path TEXT, ref TEXT, country TEXT, city TEXT, device TEXT, ip TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, client_id TEXT, hash TEXT, salt TEXT, provider TEXT, created_at INTEGER NOT NULL, last_login INTEGER, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0)').run();
  // v26: staff sessions, live presence, richer visit records
  await db.prepare('CREATE TABLE IF NOT EXISTS client_sessions (token TEXT PRIMARY KEY, email TEXT NOT NULL, client_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS staff_sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, ip TEXT, device TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS staff_logins (username TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS staff_seen (user_id TEXT PRIMARY KEY, name TEXT, last_at INTEGER, last_login INTEGER, city TEXT, country TEXT, device TEXT, browser TEXT, path TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS presence (sid TEXT PRIMARY KEY, vid TEXT, kind TEXT, user_id TEXT, name TEXT, email TEXT, path TEXT, country TEXT, city TEXT, device TEXT, browser TEXT, os TEXT, ip TEXT, first_at INTEGER, last_at INTEGER)').run();
  for (const col of ['vid TEXT', 'sid TEXT', 'kind TEXT', 'name TEXT', 'email TEXT', 'browser TEXT', 'os TEXT', 'lang TEXT', 'screen TEXT', 'region TEXT']) {
    try { await db.prepare('ALTER TABLE visits ADD COLUMN ' + col).run(); } catch (e) { /* already there */ }
  }
  tableReady = true;
}

// ── Client accounts ───────────────────────────────────────────────────────
// Passwords are never stored in pps_clients (which the website downloads).
// They live only in the accounts table as salted PBKDF2-SHA256 hashes.
// Older plaintext passwords are migrated automatically the first time the
// server sees them. 5 wrong passwords lock the account for 15 minutes.
const enc = new TextEncoder();
const toB64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPw(pw, saltB64) {
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const k = await crypto.subtle.importKey('raw', enc.encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, k, 256);
  return { hash: toB64(bits), salt: toB64(salt) };
}
const normEmail = (e) => String(e || '').trim().toLowerCase();
const publicClient = (c) => { if (!c) return c; const o = { ...c }; delete o.password; return o; };

// ── Customer sessions (v27) ───────────────────────────────────────────────
// Customer lists (clients, orders, inquiries) are private. A signed-in
// customer gets a cl_ token from /api/auth/* and can read ONLY their own
// records; visitors without a token get empty lists. Staff/admin see all.
const CLIENT_TTL = 60 * 24 * 3600 * 1000;
async function issueClientToken(db, email, clientId) {
  const token = 'cl_' + newToken().slice(3), now = Date.now();
  await db.prepare('INSERT INTO client_sessions (token, email, client_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(token, normEmail(email), clientId || null, now, now + CLIENT_TTL).run();
  await db.prepare('DELETE FROM client_sessions WHERE expires_at < ?').bind(now).run();
  return token;
}
async function clientOf(req, env) {
  const t = String(req.headers.get('x-client-token') || '');
  if (!/^cl_[A-Za-z0-9_-]{20,}$/.test(t)) return null;
  const row = await env.DB.prepare('SELECT * FROM client_sessions WHERE token = ?').bind(t).first();
  if (!row || row.expires_at < Date.now()) return null;
  return { token: t, email: row.email, clientId: row.client_id };
}
// v33: a visitor who is not signed in gets a random secret "guest key" kept in
// their browser (header x-guest-key). Only its SHA-256 is stored on the
// inquiry, so the same browser can read the KAVO team's replies without an
// account. IP addresses are NOT used: mobile networks put many people behind
// one IP and a phone's IP changes, so replies would leak or get lost.
async function guestOf(req) {
  const k = String(req.headers.get('x-guest-key') || '');
  if (!/^gk_[A-Za-z0-9_-]{32,64}$/.test(k)) return null;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)));
  let h = ''; for (let i = 0; i < 16; i++) h += d[i].toString(16).padStart(2, '0');
  return h;
}
const guestMatch = (q, gh) => !!(gh && q && (q.gh === gh || (Array.isArray(q.ghs) && q.ghs.includes(gh))));
const ownsInquiry = (q, own) => !!(q && own && ((own.email && normEmail(q.email) === own.email) || guestMatch(q, own.gh)));
// v37: private reply links. Every inquiry gets a secret access key (ak). The
// admin sends kavogrid.org/?inq=<ak> by WhatsApp or email; opening it on ANY
// phone or computer links that browser's guest key to the inquiry, so the
// client reads the reply there even if they sent the inquiry somewhere else.
const newAk = () => 'ak' + newToken().slice(3, 30);
function keepInquirySecrets(prevList, nextList) {
  const byId = new Map(); (prevList || []).forEach((q) => { if (q && q.id) byId.set(String(q.id), q); });
  return (nextList || []).map((q) => {
    const p = q && q.id ? byId.get(String(q.id)) : null; if (!p) return q;
    const o = { ...q };
    if (p.gh && !o.gh) o.gh = p.gh;
    if (p.ak) o.ak = p.ak;
    if (p.meta && !o.meta) o.meta = p.meta;
    if (Array.isArray(p.ghs)) o.ghs = Array.from(new Set([...(Array.isArray(o.ghs) ? o.ghs : []), ...p.ghs])).slice(-12);
    return o;
  });
}
function ownRecords(key, list, who, gh) {
  if (key === 'pps_inquiries') {
    const own = { email: who && who.email, gh };
    return list.filter((q) => ownsInquiry(q, own)).map((q) => { const o = { ...q }; delete o.gh; delete o.ghs; delete o.meta; if (guestMatch(q, gh)) o._g = 1; return o; });
  }
  if (!who || !who.email) return [];
  const e = who.email;
  if (key === 'pps_clients') return list.filter((c) => c && normEmail(c.email) === e).map(publicClient);
  if (key === 'pps_orders') return list.filter((o) => o && normEmail(o.customerEmail || o.email) === e);
  return [];
}
// Social sign-in must prove the email with a Firebase ID token (RS256 JWT).
let jwkCache = { at: 0, keys: null };
const b64uBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
// v52: the Firebase project id is public (it is in the website's config), so
// it has a built-in default; a FIREBASE_PROJECT_ID variable still overrides it.
const firebaseProject = (env) => String((env && env.FIREBASE_PROJECT_ID) || 'kavogrid-88c4e');
async function verifyFirebase(idToken, projectId) {
  try {
    const [h, p, sig] = String(idToken || '').split('.');
    if (!h || !p || !sig) return null;
    const head = JSON.parse(new TextDecoder().decode(b64uBytes(h))), pay = JSON.parse(new TextDecoder().decode(b64uBytes(p)));
    const now = Math.floor(Date.now() / 1000);
    if (head.alg !== 'RS256' || pay.aud !== projectId || pay.iss !== 'https://securetoken.google.com/' + projectId || !(pay.exp > now) || !(pay.iat <= now + 300) || !pay.sub) return null;
    if (!jwkCache.keys || Date.now() - jwkCache.at > 3600000) {
      const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      jwkCache = { at: Date.now(), keys: (await r.json()).keys || [] };
    }
    const jwk = jwkCache.keys.find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(sig), new TextEncoder().encode(h + '.' + p));
    if (!ok || !pay.email || pay.email_verified === false) return null;
    const fb = pay.firebase || {};
    return { email: normEmail(pay.email), uid: String(pay.sub).slice(0, 128), name: clip(pay.name, 120), picture: /^https:\/\//.test(pay.picture || '') ? clip(pay.picture, 500) : '',
      provider: fb.sign_in_provider === 'google.com' ? 'Google' : clip(fb.sign_in_provider || 'Social', 30) };
  } catch (e) { return null; }
}
async function casList(db, key, fn) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await db.prepare('SELECT json, updated_at FROM sync WHERE key = ?').bind(key).first();
    let list = []; if (row) { try { list = JSON.parse(row.json); } catch (e) {} if (!Array.isArray(list)) list = []; }
    const res = fn(list);
    if (!res || !res.list) return res ? res.out : undefined;
    const value = JSON.stringify(res.list);
    const now = Math.max(Date.now(), row ? row.updated_at + 1 : 0);
    const r = row
      ? await db.prepare('UPDATE sync SET json = ?, updated_at = ? WHERE key = ? AND updated_at = ?').bind(value, now, key, row.updated_at).run()
      : await db.prepare('INSERT OR IGNORE INTO sync (key, json, updated_at) VALUES (?, ?, ?)').bind(key, value, now).run();
    if (r && r.meta && r.meta.changes === 1) return res.out;
  }
  throw new Error('busy');
}
async function ensureAccount(db, email, password, clientId, provider) {
  email = normEmail(email); if (!email) return;
  const h = password ? await hashPw(password) : { hash: null, salt: null };
  await db.prepare('INSERT OR IGNORE INTO accounts (email, client_id, hash, salt, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(email, clientId || null, h.hash, h.salt, provider || null, Date.now()).run();
}
async function readClients(db) {
  const row = await db.prepare("SELECT json FROM sync WHERE key = 'pps_clients'").first();
  let l = []; if (row) { try { l = JSON.parse(row.json); } catch (e) {} } return Array.isArray(l) ? l : [];
}
// Move any plaintext passwords out of pps_clients into hashed accounts.
async function migratePasswords(db) {
  const list = await readClients(db);
  const withPw = list.filter((c) => c && typeof c.password === 'string' && c.password && c.email);
  for (const c of withPw) await ensureAccount(db, c.email, c.password, c.id, null);
  if (!list.some((c) => c && c.password != null)) return;
  await casList(db, 'pps_clients', (l) => (l.some((c) => c && c.password != null) ? { list: l.map(publicClient) } : null));
}
function nextClientId(list) {
  let max = 0; list.forEach((c) => { const m = /^client_(\d+)$/.exec(String(c && c.id || '')); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return 'client_' + String(max + 1).padStart(3, '0');
}
function newClient(list, b, provider) {
  const firstName = String(b.firstName || '').trim().slice(0, 60), lastName = String(b.lastName || '').trim().slice(0, 60), now = new Date();
  const email = String(b.email || '').trim().slice(0, 120);
  return {
    id: nextClientId(list), firstName, lastName,
    name: [firstName, lastName].filter(Boolean).join(' ') || email.split('@')[0] || 'Customer',
    email, phone: String(b.phone || '').trim().slice(0, 40), address: String(b.address || '').trim().slice(0, 200),
    registered: now.toISOString().slice(0, 10), registrationDate: now.toISOString(),
    socialProvider: provider || null, status: 'Active', source: provider || 'Website',
    lastLogin: now.toISOString(), loginCount: 1,
  };
}
// v52: where/how a client signed in, shown to the admin on the client record.
function loginMeta(request, method) {
  const cf = (request && request.cf) || {}, ui = uaInfo(request && request.headers.get('user-agent'));
  return { at: new Date().toISOString(), method: method || 'Email', city: clip(cf.city, 60), country: clip(cf.country, 4), device: ui.device, browser: ui.browser, os: ui.os };
}
async function touchLogin(db, email, extra) {
  const e = normEmail(email);
  return casList(db, 'pps_clients', (l) => {
    const i = l.findIndex((c) => c && normEmail(c.email) === e); if (i < 0) return { out: null };
    const c = { ...l[i], lastLogin: new Date().toISOString(), loginCount: (Number(l[i].loginCount) || 0) + 1 };
    if (extra && typeof extra === 'function') Object.assign(c, extra(c));
    else if (extra) Object.assign(c, extra);
    delete c.password; const nl = l.slice(); nl[i] = c; return { list: nl, out: c };
  });
}
async function handleAuth(path, request, env) {
  const db = env.DB;
  let b = {}; try { b = await request.json(); } catch (e) { return json({ code: 'bad_request' }, 400); }
  await migratePasswords(db);
  const now = Date.now();

  if (path === 'signup') {
    const email = normEmail(b.email), pw = String(b.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ code: 'bad_email' }, 400);
    if (pw.length < 4 || pw.length > 128) return json({ code: 'weak_password' }, 400);
    const list = await readClients(db);
    const acct = await db.prepare('SELECT email FROM accounts WHERE email = ?').bind(email).first();
    const hasClient = list.some((c) => c && normEmail(c.email) === email);
    if (hasClient) return json({ code: 'exists' }, 409);
    if (acct) await db.prepare('DELETE FROM accounts WHERE email = ?').bind(email).run(); // client was removed by admin
    const h = await hashPw(pw);
    const ins = await db.prepare('INSERT OR IGNORE INTO accounts (email, hash, salt, created_at, last_login) VALUES (?, ?, ?, ?, ?)').bind(email, h.hash, h.salt, now, now).run();
    if (!ins.meta || ins.meta.changes !== 1) return json({ code: 'exists' }, 409);
    const client = await casList(db, 'pps_clients', (l) => {
      if (l.some((c) => c && normEmail(c.email) === email)) return { out: null };
      const m = loginMeta(request, 'Email'); const c = { ...newClient(l, b, null), signupMethod: 'Email', providers: ['Email'], lastLoginMethod: 'Email', lastLoginInfo: m, loginHistory: [m] }; return { list: [c].concat(l), out: c };
    });
    if (!client) return json({ code: 'exists' }, 409);
    await db.prepare('UPDATE accounts SET client_id = ? WHERE email = ?').bind(client.id, email).run();
    return json({ client: publicClient(client), token: await issueClientToken(db, email, client.id) });
  }

  if (path === 'login') {
    const id = String(b.id || '').trim(), pw = String(b.password || '');
    if (!id || !pw) return json({ code: 'bad_request' }, 400);
    const list = await readClients(db);
    let email = id.includes('@') ? normEmail(id) : null;
    if (!email) {
      const lid = id.toLowerCase();
      const hits = list.filter((c) => c && ((c.name && String(c.name).trim().toLowerCase() === lid) || (c.username && String(c.username).toLowerCase() === lid)));
      if (hits.length === 1) email = normEmail(hits[0].email);
      else if (hits.length > 1) return json({ code: 'use_email' }, 409);
    }
    const client = email && list.find((c) => c && normEmail(c.email) === email);
    if (!client) return json({ code: 'no_account' }, 404);
    const acct = await db.prepare('SELECT * FROM accounts WHERE email = ?').bind(email).first();
    if (!acct || !acct.hash) return json({ code: client.socialProvider ? 'social' : 'no_password', provider: client.socialProvider || null }, 409);
    if (acct.locked_until > now) return json({ code: 'locked', retryIn: Math.ceil((acct.locked_until - now) / 60000) }, 429);
    const h = await hashPw(pw, acct.salt);
    if (h.hash !== acct.hash) {
      const fails = (acct.fails || 0) + 1;
      if (fails >= 5) { await db.prepare('UPDATE accounts SET fails = 0, locked_until = ? WHERE email = ?').bind(now + 15 * 60000, email).run(); return json({ code: 'locked', retryIn: 15 }, 429); }
      await db.prepare('UPDATE accounts SET fails = ? WHERE email = ?').bind(fails, email).run();
      return json({ code: 'wrong_password', left: 5 - fails }, 401);
    }
    await db.prepare('UPDATE accounts SET fails = 0, locked_until = 0, last_login = ? WHERE email = ?').bind(now, email).run();
    const meta = loginMeta(request, 'Email');
    const c = await touchLogin(db, email, (x) => ({ lastLoginMethod: 'Email', lastLoginInfo: meta, loginHistory: [meta].concat(Array.isArray(x.loginHistory) ? x.loginHistory : []).slice(0, 10) }));
    return json({ client: publicClient(c || client), token: await issueClientToken(db, email, (c || client).id) });
  }

  if (path === 'social') {
    // v52: "Continue with Google" signs a known customer in and creates the
    // account for a new one. Only details Google itself vouches for (in the
    // signed token) are stored: verified email, name, photo and Google user id.
    const proof = await verifyFirebase(b.idToken, firebaseProject(env));
    const email = proof && proof.email;
    if (!email) return json({ code: 'verify_failed' }, 401);
    const provider = proof.provider || 'Google';
    const meta = loginMeta(request, provider);
    const parts = (proof.name || '').trim().split(/\s+/).filter(Boolean);
    b.email = email; b.firstName = parts[0] || String(b.firstName || ''); b.lastName = parts.length ? parts.slice(1).join(' ') : String(b.lastName || '');
    const google = (x) => {
      const o = { emailVerified: true, lastLoginMethod: provider, lastLoginInfo: meta, loginHistory: [meta].concat(Array.isArray(x.loginHistory) ? x.loginHistory : []).slice(0, 10) };
      const provs = Array.isArray(x.providers) ? x.providers.slice() : [x.socialProvider || (x.signupMethod === 'Email' ? 'Email' : null)].filter(Boolean);
      if (!provs.includes(provider)) provs.push(provider);
      o.providers = provs;
      if (proof.picture) o.photoURL = proof.picture;
      if (provider === 'Google') o.googleUid = proof.uid;
      if (!x.firstName && b.firstName) { o.firstName = b.firstName; o.lastName = b.lastName; }
      if ((!x.name || x.name === String(x.email || '').split('@')[0]) && proof.name) o.name = proof.name;
      return o;
    };
    const list = await readClients(db);
    const existing = list.find((c) => c && normEmail(c.email) === email);
    if (existing) {
      const c = await touchLogin(db, email, google);
      await ensureAccount(db, email, null, existing.id, provider);
      return json({ client: publicClient(c || existing), token: await issueClientToken(db, email, (c || existing).id), isNew: false });
    }
    let created = false;
    const client = await casList(db, 'pps_clients', (l) => {
      const ex = l.find((c) => c && normEmail(c.email) === email); if (ex) return { out: ex };
      const c0 = newClient(l, b, provider); const c = { ...c0, signupMethod: provider, ...google(c0), loginCount: 1 };
      created = true; return { list: [c].concat(l), out: c };
    });
    await ensureAccount(db, email, null, client.id, provider);
    return json({ client: publicClient(client), token: await issueClientToken(db, email, client.id), isNew: created });
  }

  // v52: a signed-in customer adds their phone / delivery address (for example
  // right after signing up with Google, which does not share a phone number).
  if (path === 'profile') {
    const who = await clientOf(request, env);
    if (!who || !who.email) return json({ code: 'signed_out' }, 401);
    const phone = clip(String(b.phone || '').replace(/[^\d+ ]/g, '').trim(), 20), address = clip(String(b.address || '').trim(), 200);
    if (phone && phone.replace(/\D/g, '').length < 9) return json({ code: 'bad_phone' }, 400);
    const c = await casList(db, 'pps_clients', (l) => {
      const i = l.findIndex((x) => x && normEmail(x.email) === who.email); if (i < 0) return { out: null };
      const n = { ...l[i] }; if (phone) n.phone = phone; if (address) n.address = address; delete n.password;
      const nl = l.slice(); nl[i] = n; return { list: nl, out: n };
    });
    if (!c) return json({ code: 'no_account' }, 404);
    return json({ client: publicClient(c) });
  }

  if (path === 'logout') {
    const t = String(request.headers.get('x-client-token') || '');
    if (/^cl_/.test(t)) await db.prepare('DELETE FROM client_sessions WHERE token = ?').bind(t).run();
    return json({ ok: true });
  }

  if (path === 'exists') {
    const email = normEmail(b.email);
    const list = await readClients(db);
    return json({ exists: list.some((c) => c && normEmail(c.email) === email) });
  }
  return json({ code: 'not_found' }, 404);
}


// v56: product links (kavogrid.org/?p=SKU) get their own WhatsApp / Facebook
// preview card. Link previews do not run the site's JavaScript, so the share
// tags are written into the page here, from the live catalogue.
async function productShareCard(res, pq, url, env) {
  const row = await env.DB.prepare('SELECT json FROM sync WHERE key = ?').bind('pps_products').first();
  let list = []; try { list = JSON.parse(row ? row.json : '[]'); } catch (e) {}
  if (!Array.isArray(list)) return res;
  const want = String(pq).toLowerCase().replace(/\s+/g, '');
  const p = list.find((x) => x && String(x.id) === pq) || list.find((x) => x && String(x.sku || '').toLowerCase().replace(/\s+/g, '') === want);
  if (!p || p.hidden === true) return res;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const price = Number(p.salePrice || p.regularPrice) || 0;
  const priceTxt = price > 0 ? 'USh ' + Math.round(price).toLocaleString('en-US') : 'Price on request';
  const name = clean(p.name);
  const brand = clean(p.brand);
  const title = name + ' | KAVO Grid Uganda';
  const body = clean(p.description || p.spec || '');
  const desc = (priceTxt + ' · ' + (body || (brand ? brand + ' · ' : '') + 'Electrical & industrial supplies, Kampala')).slice(0, 190);
  let img = String(p.image || '');
  if (img.startsWith('/')) img = url.origin + img;
  else if (!/^https:\/\//.test(img) || /tronic/i.test(img)) img = url.origin + '/og-image-v56.jpg';
  const link = url.origin + '/?p=' + encodeURIComponent(String(p.sku || p.id));
  const isProductImg = !img.endsWith('/og-image-v56.jpg');
  const set = (v) => ({ element(el) { el.setAttribute('content', v); } });
  const drop = { element(el) { el.remove(); } };
  const out = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(desc))
    .on('meta[property="og:url"]', set(link))
    .on('meta[property="og:type"]', set('product'))
    .on('meta[property="og:image"]', set(img))
    .on('meta[property="og:image:alt"]', set(name))
    .on('meta[property="og:image:width"]', isProductImg ? drop : set('1200'))
    .on('meta[property="og:image:height"]', isProductImg ? drop : set('630'))
    .on('meta[property="og:image:type"]', isProductImg ? drop : set('image/jpeg'))
    .on('meta[name="twitter:card"]', set(isProductImg ? 'summary' : 'summary_large_image'))
    .on('meta[name="twitter:title"]', set(title))
    .on('meta[name="twitter:description"]', set(desc))
    .on('meta[name="twitter:image"]', set(img))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', link); } })
    .transform(res);
  const h = new Headers(out.headers); h.set('cache-control', 'no-store');
  return new Response(out.body, { status: out.status, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // v52: Google sign-in runs on kavogrid.org itself (Firebase's documented
    // reverse-proxy setup), so customers see "continue to kavogrid.org" and the
    // sign-in also works in Safari / browsers that block third-party storage.
    if (url.pathname.startsWith('/__/auth/') || url.pathname.startsWith('/__/firebase/')) {
      const target = 'https://' + firebaseProject(env) + '.firebaseapp.com' + url.pathname + url.search;
      const h = new Headers(request.headers); h.delete('host'); h.delete('cookie');
      const init = { method: request.method, headers: h, redirect: 'manual' };
      if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
      return fetch(target, init);
    }
    if (!url.pathname.startsWith('/api/')) {
      const res = await env.ASSETS.fetch(request);
      const pq = url.searchParams.get('p');
      if (!pq || request.method !== 'GET' || !env.DB || (url.pathname !== '/' && url.pathname !== '/index.html')) return res;
      if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;
      try { return await productShareCard(res, pq, url, env); } catch (e) { return env.ASSETS.fetch(request); }
    }

    if (url.pathname === '/api/health') {
      const acc = await accessOf(request, env).catch(() => ({ admin: isAdmin(request, env) }));
      const out = { ok: true, version: 'v58', db: !!env.DB, locked: !!env.ADMIN_TOKEN, admin: !!acc.admin, role: acc.role || null, now: Date.now() };
      if (env.DB) {
        try {
          await ensureTable(env.DB);
          const { results } = await env.DB.prepare("SELECT key, json, updated_at FROM sync WHERE key IN ('pps_orders','pps_clients','pps_inquiries')").all();
          out.records = {};
          results.forEach((r) => { let n = 0, last = null; try { const l = JSON.parse(r.json); n = Array.isArray(l) ? l.length : 0; last = n ? (l[0].id || null) : null; } catch (e) {} out.records[r.key] = { count: n, newest: last, updatedAt: r.updated_at }; });
          const v = await env.DB.prepare('SELECT COUNT(*) AS n FROM visits WHERE at > ?').bind(Date.now() - 864e5).first();
          out.visitsToday = v ? v.n : 0;
        } catch (e) { out.dbError = String(e && e.message || e); }
      }
      return json(out);
    }
    if (!env.DB) return json({ error: 'D1 database not bound. Add [[d1_databases]] to wrangler.toml.' }, 503);
    if (request.method !== 'GET' && request.method !== 'HEAD' && !sameOrigin(request, url)) return json({ error: 'Forbidden' }, 403);
    let access;
    try { await ensureTable(env.DB); access = await accessOf(request, env); } catch (e) { access = { admin: isAdmin(request, env), role: null }; }
    const admin = !!access.admin;

    try {
      await ensureTable(env.DB);

      // ── Live visitor feed ───────────────────────────────────────────────
      if (url.pathname === '/api/visit' && request.method === 'POST') {
        let b = {}; try { b = await request.json(); } catch (e) {}
        const cf = request.cf || {};
        const ip = request.headers.get('cf-connecting-ip') || '';
        const now = Date.now();
        // One visit per IP per 30 s (stops refresh spam filling the table).
        const dup = await env.DB.prepare('SELECT id FROM visits WHERE ip = ? AND at > ?').bind(ip, now - 30000).first();
        const ui = uaInfo(request.headers.get('user-agent'));
        if (!dup && !ui.bot) {
          const who = b.client && typeof b.client === 'object' ? b.client : {};
          await env.DB.prepare('INSERT INTO visits (at, path, ref, country, city, region, device, ip, vid, sid, kind, name, email, browser, os, lang, screen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(now, clip(b.path || '/', 200), clip(b.ref, 300), cf.country || '', cf.city || '', cf.region || '', ui.device, ip,
              clip(b.vid, 40), clip(b.sid, 40), who.email ? 'client' : 'visitor', clip(who.name, 80), clip(who.email, 120), ui.browser, ui.os, clip(b.lang, 20), clip(b.screen, 20)).run();
          await env.DB.prepare('DELETE FROM visits WHERE at < ?').bind(now - 90 * 864e5).run();
        }
        return json({ ok: true });
      }
      if (url.pathname === '/api/visits' && request.method === 'GET') {
        if (!admin) return json({ error: 'Admin token required' }, 401);
        const since = parseInt(url.searchParams.get('since') || '0', 10) || 0;
        const { results } = await env.DB.prepare('SELECT id, at, path, ref, country, city, device FROM visits WHERE at > ? ORDER BY at DESC LIMIT 50').bind(since).all();
        const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM visits WHERE at > ?').bind(Date.now() - 864e5).first();
        return json({ now: Date.now(), last: results, today: today ? today.n : 0 });
      }

      // ── v26: employee sign-in from any device ──────────────────────────────
      if (url.pathname === '/api/staff/login' && request.method === 'POST') {
        let b = {}; try { b = await request.json(); } catch (e) {}
        const uname = String(b.username || '').trim().toLowerCase(), pw = String(b.password || '');
        if (!uname || !pw) return json({ code: 'bad_request' }, 400);
        const now = Date.now();
        const lock = await env.DB.prepare('SELECT * FROM staff_logins WHERE username = ?').bind(uname).first();
        if (lock && lock.locked_until > now) return json({ code: 'locked', retryIn: Math.ceil((lock.locked_until - now) / 60000) }, 429);
        const u = (await readUsers(env.DB, true)).find((x) => x && String(x.username || '').toLowerCase() === uname);
        if (!u || !safeEqual(u.password, pw)) {
          const fails = ((lock && lock.fails) || 0) + 1;
          await env.DB.prepare('INSERT INTO staff_logins (username, fails, locked_until) VALUES (?, ?, ?) ON CONFLICT(username) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until')
            .bind(uname, fails >= 5 ? 0 : fails, fails >= 5 ? now + 15 * 60000 : 0).run();
          return json({ code: fails >= 5 ? 'locked' : 'wrong', retryIn: fails >= 5 ? 15 : undefined, left: Math.max(0, 5 - fails) }, fails >= 5 ? 429 : 401);
        }
        if (u.isActive === false) return json({ code: 'suspended' }, 403);
        await env.DB.prepare('DELETE FROM staff_logins WHERE username = ?').bind(uname).run();
        const token = newToken(), ui = uaInfo(request.headers.get('user-agent')), cf = request.cf || {};
        await env.DB.prepare('INSERT INTO staff_sessions (token, user_id, created_at, expires_at, ip, device) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(token, u.id, now, now + (b.remember ? STAFF_TTL_LONG : STAFF_TTL), request.headers.get('cf-connecting-ip') || '', ui.device + ' · ' + ui.browser).run();
        await env.DB.prepare('INSERT INTO staff_seen (user_id, name, last_at, last_login, city, country, device, browser, path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET name = excluded.name, last_at = excluded.last_at, last_login = excluded.last_login, city = excluded.city, country = excluded.country, device = excluded.device, browser = excluded.browser')
          .bind(u.id, clip(((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username, 80), now, now, cf.city || '', cf.country || '', ui.device, ui.browser, '/admin').run();
        await env.DB.prepare('DELETE FROM staff_sessions WHERE expires_at < ?').bind(now).run();
        return json({ ok: true, token, user: publicUser(u) });
      }
      if (url.pathname === '/api/staff/logout' && request.method === 'POST') {
        const t = String(request.headers.get('x-admin-token') || '');
        if (/^st_/.test(t)) await env.DB.prepare('DELETE FROM staff_sessions WHERE token = ?').bind(t).run();
        return json({ ok: true });
      }

      // ── v26: live presence (heartbeat every ~30 s from every open page) ────
      if (url.pathname === '/api/ping' && request.method === 'POST') {
        let b = {}; try { b = await request.json(); } catch (e) {}
        const sid = clip(b.sid, 40); if (!/^[A-Za-z0-9_-]{8,40}$/.test(sid)) return json({ ok: false }, 400);
        const ui = uaInfo(request.headers.get('user-agent')); if (ui.bot) return json({ ok: true });
        const cf = request.cf || {}, now = Date.now();
        let kind = b.kind === 'client' ? 'client' : 'visitor', name = clip(b.name, 80), email = clip(b.email, 120), uidv = clip(b.userId, 40);
        if (b.kind === 'staff') {
          if (access.session) { kind = 'staff'; uidv = access.session.user.id; const u = access.session.user; name = ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username; email = u.email || ''; }
          else if (access.master) { kind = 'staff'; }
          else kind = 'visitor';
        }
        await env.DB.prepare('INSERT INTO presence (sid, vid, kind, user_id, name, email, path, country, city, device, browser, os, ip, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid) DO UPDATE SET kind = excluded.kind, user_id = excluded.user_id, name = excluded.name, email = excluded.email, path = excluded.path, last_at = excluded.last_at')
          .bind(sid, clip(b.vid, 40), kind, uidv, name, email, clip(b.path || '/', 200), cf.country || '', cf.city || '', ui.device, ui.browser, ui.os, request.headers.get('cf-connecting-ip') || '', now, now).run();
        if (kind === 'staff' && uidv) {
          await env.DB.prepare('INSERT INTO staff_seen (user_id, name, last_at, city, country, device, browser, path) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET name = excluded.name, last_at = excluded.last_at, city = excluded.city, country = excluded.country, device = excluded.device, browser = excluded.browser, path = excluded.path')
            .bind(uidv, name, now, cf.city || '', cf.country || '', ui.device, ui.browser, clip(b.path, 200)).run();
        }
        if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM presence WHERE last_at < ?').bind(now - 864e5).run();
        return json({ ok: true });
      }
      // v31: best-selling product ids for the home page (quantities only, no customer data).
      if (url.pathname === '/api/top-products' && request.method === 'GET') {
        const row = await env.DB.prepare('SELECT json FROM sync WHERE key = ?').bind('pps_orders').first();
        let orders = []; try { orders = JSON.parse(row ? row.json : '[]'); } catch (e) {}
        const qty = {};
        (Array.isArray(orders) ? orders : []).forEach((o) => {
          if (!o || /cancel/i.test(String(o.status || ''))) return;
          (Array.isArray(o.items) ? o.items : []).forEach((it) => { const id = String(it && (it.productId || it.id) || ''); if (id) qty[id] = (qty[id] || 0) + (Number(it.qty) || 1); });
        });
        const top = Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([id, q]) => ({ id, qty: q }));
        return new Response(JSON.stringify({ top }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300', ...SEC_HEADERS } });
      }
      if (url.pathname === '/api/online' && request.method === 'GET') {
        if (!admin) return json({ error: 'Admin token required' }, 401);
        const now = Date.now();
        const { results } = await env.DB.prepare('SELECT sid, vid, kind, user_id, name, email, path, country, city, device, browser, os, first_at, last_at FROM presence WHERE last_at > ? ORDER BY last_at DESC LIMIT 300').bind(now - 75000).all();
        const seen = await env.DB.prepare('SELECT * FROM staff_seen').all();
        return json({ now, online: results, staff: seen.results || [] });
      }
      if (url.pathname === '/api/analytics' && request.method === 'GET') {
        if (!admin) return json({ error: 'Admin token required' }, 401);
        const now = Date.now(), days = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days') || '30', 10) || 30));
        const from = dayStart(now) - (days - 1) * 864e5, today = dayStart(now);
        const one = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).first()) || {};
        const all = async (sql, ...a) => ((await env.DB.prepare(sql).bind(...a).all()).results || []);
        const uniq = "COUNT(DISTINCT CASE WHEN vid IS NOT NULL AND vid <> '' THEN vid ELSE ip END)";
        const t = await one(`SELECT COUNT(*) AS v, ${uniq} AS u FROM visits WHERE at >= ?`, today);
        const w = await one(`SELECT COUNT(*) AS v, ${uniq} AS u FROM visits WHERE at >= ?`, today - 6 * 864e5);
        const p = await one(`SELECT COUNT(*) AS v, ${uniq} AS u FROM visits WHERE at >= ?`, from);
        const series = await all(`SELECT (at + ${EAT}) / 86400000 AS d, COUNT(*) AS v, ${uniq} AS u FROM visits WHERE at >= ? GROUP BY d ORDER BY d`, from);
        const top = (col) => all(`SELECT ${col} AS k, COUNT(*) AS n FROM visits WHERE at >= ? AND ${col} IS NOT NULL AND ${col} <> '' GROUP BY ${col} ORDER BY n DESC LIMIT 8`, from);
        const [pages, countries, cities, devices, browsers, oses, refs] = await Promise.all([top('path'), top('country'), top('city'), top('device'), top('browser'), top('os'), top('ref')]);
        const clients = await all('SELECT email, MAX(name) AS name, COUNT(*) AS n, MAX(at) AS last FROM visits WHERE at >= ? AND email IS NOT NULL AND email <> \'\' GROUP BY email ORDER BY last DESC LIMIT 50', from);
        const recent = await all('SELECT id, at, path, ref, country, city, region, device, browser, os, lang, screen, kind, name, email, vid FROM visits WHERE at >= ? ORDER BY at DESC LIMIT 300', from);
        return json({ now, days, from, today: { visits: t.v || 0, unique: t.u || 0 }, week: { visits: w.v || 0, unique: w.u || 0 }, period: { visits: p.v || 0, unique: p.u || 0 },
          series: series.map((r) => ({ day: r.d * 864e5 - EAT, visits: r.v, unique: r.u })), pages, countries, cities, devices, browsers, oses, refs, clients, recent });
      }

      // ── Record-level saves for orders / clients / inquiries ──────────────
      // Each device sends only the records it added or changed (and, for the
      // admin, the ones it deleted). The server applies them to the live list
      // atomically, so no device can ever overwrite another device's records.
      const am = url.pathname.match(/^\/api\/auth\/(signup|login|social|logout|profile)$/);
      if (am) {
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
        return await handleAuth(am[1], request, env);
      }

      // v39: is this email address able to receive mail? (domain has MX records)
      if (url.pathname === '/api/check-email' && request.method === 'POST') {
        let body; try { body = await request.json(); } catch (e) { return json({ ok: false, reason: 'Bad request' }, 400); }
        const em = String(body.email || '').trim().toLowerCase();
        const m = em.match(/^[^\s@]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})$/);
        if (!m) return json({ ok: false, reason: 'That is not a valid email address.' });
        const dom = m[1];
        if (/^(example|test|email|domain|mailinator|yopmail|guerrillamail|tempmail|10minutemail)\./.test(dom)) return json({ ok: false, reason: 'Please use your real email address, not a test or throw-away one.' });
        try {
          const q = async (t) => { const r = await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(dom) + '&type=' + t, { headers: { accept: 'application/dns-json' } }); return r.ok ? r.json() : null; };
          const mx = await q('MX');
          if (!mx) return json({ ok: true, unknown: true });
          const has = Array.isArray(mx.Answer) && mx.Answer.some((a) => a.type === 15 && !/^0\s+\.$/.test(String(a.data).trim()));
          if (has) return json({ ok: true });
          return json({ ok: false, reason: 'The email domain "' + dom + '" cannot receive mail. Check the spelling.' });
        } catch (e) { return json({ ok: true, unknown: true }); }
      }

      // v37: private reply links for inquiries
      if ((url.pathname === '/api/inq/link' || url.pathname === '/api/inq/claim') && request.method === 'POST') {
        let body; try { body = await request.json(); } catch (e) { return json({ error: 'Bad JSON' }, 400); }
        const isLink = url.pathname === '/api/inq/link';
        if (isLink && !admin) return json({ error: 'Admin token required' }, 401);
        const gh = isLink ? null : await guestOf(request);
        const ak = String(body.ak || '');
        if (!isLink && (!gh || !/^ak[A-Za-z0-9_-]{20,40}$/.test(ak))) return json({ error: 'Invalid link' }, 400);
        for (let attempt = 0; attempt < 8; attempt++) {
          const row = await env.DB.prepare('SELECT json, updated_at FROM sync WHERE key = ?').bind('pps_inquiries').first();
          let list = []; if (row) { try { list = JSON.parse(row.json); } catch (e) {} if (!Array.isArray(list)) list = []; }
          const i = isLink ? list.findIndex((q) => q && String(q.id) === String(body.id || '')) : list.findIndex((q) => q && q.ak === ak);
          if (i < 0) return json({ error: isLink ? 'Inquiry not found' : 'This link is no longer valid' }, 404);
          const q = { ...list[i] };
          if (isLink && q.ak) return json({ ak: q.ak, id: q.id });
          if (!isLink && guestMatch(q, gh)) return json({ id: q.id });
          if (isLink) q.ak = newAk(); else q.ghs = Array.from(new Set([...(Array.isArray(q.ghs) ? q.ghs : []), gh])).slice(-12);
          list[i] = q;
          const now = Math.max(Date.now(), row ? row.updated_at + 1 : 0);
          const r = await env.DB.prepare('UPDATE sync SET json = ?, updated_at = ? WHERE key = ? AND updated_at = ?').bind(JSON.stringify(list), now, 'pps_inquiries', row.updated_at).run();
          if (r && r.meta && r.meta.changes === 1) return json(isLink ? { ak: q.ak, id: q.id } : { id: q.id });
        }
        return json({ error: 'Busy, retry' }, 503);
      }

      const rm = url.pathname.match(/^\/api\/rec\/([a-z_]+)$/);
      if (rm) {
        const key = rm[1];
        if (!CUSTOMER_KEYS.has(key)) return json({ error: 'Unknown key' }, 404);
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
        let body; try { body = await request.json(); } catch (e) { return json({ error: 'Bad JSON' }, 400); }
        let ups = Array.isArray(body.upserts) ? body.upserts : [];
        if (key === 'pps_orders' && !admin) ups = await repriceOrders(env.DB, ups);
        const dels = admin && Array.isArray(body.deletes) ? body.deletes.map(String) : [];
        let own = null;
        if (!admin) { const who = await clientOf(request, env), cf = request.cf || {}, ui = uaInfo(request.headers.get('user-agent'));
          own = { email: who && who.email, gh: await guestOf(request), meta: { ip: request.headers.get('cf-connecting-ip') || '', city: cf.city || '', country: cf.country || '', device: ui.device, browser: ui.browser, os: ui.os, at: Date.now() } }; }
        if (key === 'pps_clients') {
          for (let i = 0; i < ups.length; i++) {
            const c = ups[i];
            if (c && typeof c === 'object' && c.password != null) {
              if (typeof c.password === 'string' && c.password && c.email) await ensureAccount(env.DB, c.email, c.password, c.id, null);
              ups[i] = publicClient(c);
            }
          }
          if (admin && dels.length) {
            const cur = await readClients(env.DB);
            for (const c of cur) if (c && dels.includes(String(c.id)) && c.email) await env.DB.prepare('DELETE FROM accounts WHERE email = ?').bind(normEmail(c.email)).run();
          }
        }
        for (let attempt = 0; attempt < 8; attempt++) {
          const row = await env.DB.prepare('SELECT json, updated_at FROM sync WHERE key = ?').bind(key).first();
          let list = []; if (row) { try { list = JSON.parse(row.json); } catch (e) {} if (!Array.isArray(list)) list = []; }
          const res = applyOps(key, list, ups, dels, admin, own);
          const value = JSON.stringify(res.list);
          if (value.length > 1900000) return json({ error: 'Too large for database' }, 413);
          const now = Math.max(Date.now(), row ? row.updated_at + 1 : 0);
          const r = row
            ? await env.DB.prepare('UPDATE sync SET json = ?, updated_at = ? WHERE key = ? AND updated_at = ?').bind(value, now, key, row.updated_at).run()
            : await env.DB.prepare('INSERT OR IGNORE INTO sync (key, json, updated_at) VALUES (?, ?, ?)').bind(key, value, now).run();
          if (r && r.meta && r.meta.changes === 1) return json({ key, updatedAt: now, renamed: res.renamed });
        }
        return json({ error: 'Busy, retry' }, 503);
      }

      // ── Images ──────────────────────────────────────────────────────────
      const im = url.pathname.match(/^\/api\/img\/([a-z0-9_]+)$/);
      if (im) {
        if (request.method === 'GET') {
          const row = await env.DB.prepare('SELECT mime, data FROM imgs WHERE id = ?').bind(im[1]).first();
          if (!row) return new Response('Not found', { status: 404 });
          const bin = atob(row.data), bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return new Response(bytes, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', ...SEC_HEADERS } });
        }
        if (request.method === 'PUT' || request.method === 'POST') {
          if (!admin) return json({ error: 'Admin token required' }, 401);
          let body; try { body = await request.json(); } catch (e) { return json({ error: 'Bad JSON' }, 400); }
          const mm = typeof body.data === 'string' && body.data.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
          if (!mm) return json({ error: 'data must be a base64 image data URL' }, 400);
          if (mm[2].length > IMG_MAX) return json({ error: 'Image too large' }, 413);
          await env.DB.prepare('INSERT INTO imgs (id, mime, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at')
            .bind(im[1], mm[1], mm[2], Date.now()).run();
          return json({ url: '/api/img/' + im[1] });
        }
        return json({ error: 'Method not allowed' }, 405);
      }

      // ── Sync ────────────────────────────────────────────────────────────
      const m = url.pathname.match(/^\/api\/sync(?:\/([a-z0-9_]+))?$/);
      if (!m) return json({ error: 'Not found' }, 404);
      const key = m[1];

      if (request.method === 'GET' && !key) {
        const { results } = await env.DB.prepare('SELECT key, updated_at FROM sync').all();
        return json(results.filter(r => admin || !PRIVATE_KEYS.has(r.key)).map(r => ({ key: r.key, updatedAt: r.updated_at })));
      }
      if (!key || !ALL_KEYS.has(key)) return json({ error: 'Unknown key' }, 404);
      if (PRIVATE_KEYS.has(key) && !admin) return json({ error: 'Admin token required' }, 401);

      if (request.method === 'GET') {
        if (key === 'pps_clients') await migratePasswords(env.DB);
        const row = await env.DB.prepare('SELECT key, json, updated_at FROM sync WHERE key = ?').bind(key).first();
        if (!row) return json({ error: 'Empty' }, 404);
        // v27: customers only ever receive their own records; visitors get none.
        if (CUSTOMER_KEYS.has(key) && !admin) {
          let l = []; try { l = JSON.parse(row.json); } catch (e) {}
          const who = await clientOf(request, env), gh = key === 'pps_inquiries' ? await guestOf(request) : null;
          return json({ key: row.key, json: JSON.stringify(ownRecords(key, Array.isArray(l) ? l : [], who, gh)), updatedAt: row.updated_at });
        }
        // Staff (non-admin) sessions never receive other people's passwords.
        if (key === 'pps_users' && access.role === 'staff') {
          let l = []; try { l = JSON.parse(row.json); } catch (e) {}
          return json({ key: row.key, json: JSON.stringify((Array.isArray(l) ? l : []).map(publicUser)), updatedAt: row.updated_at });
        }
        return json({ key: row.key, json: row.json, updatedAt: row.updated_at });
      }

      if (request.method === 'PUT' || request.method === 'POST') {
        if (PUBLIC_KEYS.has(key) && !admin) return json({ error: 'Admin token required' }, 401);
        // v33: visitors save inquiries record by record (/api/rec), never as a whole list.
        if (key === 'pps_inquiries' && !admin) return json({ error: 'Use /api/rec/pps_inquiries' }, 403);
        // Only administrators may change employee accounts.
        if (key === 'pps_users' && access.role !== 'admin') return json({ error: 'Only an administrator can change employee accounts' }, 403);
        let body;
        try { body = await request.json(); } catch (e) { return json({ error: 'Bad JSON' }, 400); }
        if (typeof body.json !== 'string') return json({ error: 'json must be a string' }, 400);
        if (body.json.length > MAX_BYTES) return json({ error: 'Too large' }, 413);
        let value = body.json, merged = false;
        if (CUSTOMER_KEYS.has(key)) {
          const row = await env.DB.prepare('SELECT json, updated_at FROM sync WHERE key = ?').bind(key).first();
          const stale = admin && row && body.base != null && Number(body.base) !== row.updated_at;
          if (row && (!admin || stale)) {
            let incoming = body.json;
            if (key === 'pps_orders' && !admin) { try { incoming = JSON.stringify(await repriceOrders(env.DB, JSON.parse(body.json))); } catch (e) { return json({ error: 'Bad list' }, 400); } }
            const mj = mergeList(key, row.json, incoming, admin ? 'admin' : 'customer');
            if (mj == null) return json({ error: 'Bad list' }, 400);
            merged = mj !== body.json; value = mj;
          }
        }
        // Employee list safety net: never lose the main admin account, and never
        // blank or replace a password with a placeholder sent by a device that
        // only had a partial copy.
        if (key === 'pps_users') {
          let inc = null; try { inc = JSON.parse(value); } catch (e) {}
          if (!Array.isArray(inc)) return json({ error: 'Bad list' }, 400);
          const cur = await readUsers(env.DB, true), byId = {}; cur.forEach((u) => { if (u && u.id) byId[u.id] = u; });
          inc = inc.filter((u) => u && u.id).map((u) => {
            const old = byId[u.id];
            if (old && (!u.password || /^seed_/.test(String(u.password)))) return { ...u, password: old.password };
            return u;
          }).filter((u) => u.password && !/^seed_/.test(String(u.password)));
          if (byId.u_admin && !inc.some((u) => u.id === 'u_admin')) inc.unshift(byId.u_admin);
          if (!inc.some((u) => u.role === 'admin' && u.isActive !== false)) return json({ error: 'At least one active administrator is required' }, 400);
          value = JSON.stringify(inc); merged = true;
        }
        if (key === 'pps_inquiries' && admin) {
          const row0 = await env.DB.prepare('SELECT json FROM sync WHERE key = ?').bind(key).first();
          if (row0) { try { const kept = JSON.stringify(keepInquirySecrets(JSON.parse(row0.json), JSON.parse(value))); if (kept !== value) { value = kept; merged = true; } } catch (e) {} }
        }
        if (IMG_KEYS.has(key)) { const slim = await externalizeImages(env.DB, value); if (slim !== value) { value = slim; merged = true; } }
        if (value.length > 1900000) return json({ error: 'Too large for database' }, 413);
        const now = Date.now();
        await env.DB.prepare('INSERT INTO sync (key, json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at')
          .bind(key, value, now).run();
        if (key === 'pps_clients') { await migratePasswords(env.DB); merged = true; }
        if (key === 'pps_users') usersCache = { at: 0, list: null };
        return json({ key, updatedAt: now, merged });
      }
      return json({ error: 'Method not allowed' }, 405);
    } catch (e) {
      return json({ error: 'Server error' }, 500);
    }
  }
};
