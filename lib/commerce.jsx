// commerce.jsx — interactivity layer for the Pinnacle storefront.
// Adds: global cart store, toast store, modal store, and the
// Catalogue / Cart / Inquiry modals + ToastHost. Purely additive —
// the existing home visuals are untouched; triggers are wired in home-a.jsx.
(function () {
  const { Icon, Stars, AnimatedPrice, ProductShot, PRODUCTS, CATEGORIES, productDetail, SAMPLE_ORDER } = window;
  const F = "'Plus Jakarta Sans', system-ui, sans-serif";
  // v52: Google / Instagram / Twitter sign-in only shows once Firebase is set up in lib/firebase-config.js.
  const SOCIAL_ON = (() => { try { const c = window.PPS_FIREBASE_CONFIG || {}; return !!(c.apiKey && c.projectId && !/YOUR_/.test(JSON.stringify(c))); } catch (e) { return false; } })();
  const T = {
    ink: '#0B1A33', sub: '#5A6B85', blue: '#1457E6', blueDk: '#0E3FB0',
    amber: '#FFB020', amberInk: '#5A3A00', surface: '#F4F7FC', line: '#E4E9F2',
    chip: '#EEF3FC', green: '#119C5B', red: '#E5484D',
  };

  // ── EmailJS admin notifications (new inquiries & orders) ──────────────────
  // All storefront notifications go to this inbox. Replace the four placeholders
  // below with the values from your EmailJS dashboard (https://dashboard.emailjs.com):
  //   • Public Key:   Account → General
  //   • Service ID:   Email Services → (your service)
  //   • Template IDs: Email Templates → create one for inquiries and one for orders.
  //                   Reference {{to_email}} as the recipient, plus the params each
  //                   helper sends below (client_name, message, order_id, …).
  // Until configured, each notification is logged to the console instead of sent —
  // the user flow is never blocked.
  const ADMIN_EMAIL = 'kavogrid@gmail.com';
  const ADMIN_DASHBOARD_LINK = (function () {
    try { return new URL('/admin', window.location.href).href; } catch (e) { return 'https://kavogrid.org/admin'; }
  })();
  const EMAILJS_PUBLIC_KEY           = 'YOUR_PUBLIC_KEY';
  const EMAILJS_SERVICE_ID           = 'YOUR_SERVICE_ID';
  const EMAILJS_INQUIRY_TEMPLATE_ID  = 'YOUR_INQUIRY_TEMPLATE_ID';
  const EMAILJS_ORDER_TEMPLATE_ID    = 'YOUR_ORDER_TEMPLATE_ID';
  const ejPlaceholder = (v) => !v || /^YOUR_/.test(v);
  const ejReady = (tpl) => typeof window.emailjs !== 'undefined'
    && !ejPlaceholder(EMAILJS_PUBLIC_KEY) && !ejPlaceholder(EMAILJS_SERVICE_ID) && !ejPlaceholder(tpl);
  try { if (typeof window.emailjs !== 'undefined' && !ejPlaceholder(EMAILJS_PUBLIC_KEY)) window.emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY }); } catch (e) {}
  // Fire-and-forget: never throws, never blocks the UI. Resolves once the send
  // settles (or immediately, when EmailJS isn't configured).
  function notifyAdmin(templateId, params) {
    const payload = { to_email: ADMIN_EMAIL, email: ADMIN_EMAIL, dashboard_link: ADMIN_DASHBOARD_LINK, ...params };
    if (ejReady(templateId)) {
      try {
        return window.emailjs.send(EMAILJS_SERVICE_ID, templateId, payload)
          .catch((err) => { console.warn('[PPS] EmailJS notification failed — not retried.', err); });
      } catch (err) {
        console.warn('[PPS] EmailJS notification threw — not retried.', err);
        return Promise.resolve();
      }
    }
    console.log('%c[PPS] Admin notification (EmailJS not configured — add your keys in lib/commerce.jsx):',
      'font-weight:bold;color:#1457E6', { to: ADMIN_EMAIL, template: templateId, ...payload });
    return Promise.resolve();
  }
  window.PPS_notifyAdmin = notifyAdmin;
  window.PPS_EMAILJS = { ADMIN_EMAIL, INQUIRY: EMAILJS_INQUIRY_TEMPLATE_ID, ORDER: EMAILJS_ORDER_TEMPLATE_ID };

  // ── Global cart store. Base prices live in UGX (see shared.jsx). ──
  const CartStore = (() => {
    let items = [];
    const subs = new Set();
    const emit = () => { items = items.slice(); subs.forEach((f) => f(items)); };
    const find = (id) => items.find((i) => i.id === id);
    return {
      get: () => items,
      count: () => items.reduce((n, i) => n + i.qty, 0),
      total: () => items.reduce((s, i) => { const p = PRODUCTS.find((x) => x.id === i.id); return s + (p ? p.ugx * i.qty : 0); }, 0),
      // Sum of product prices × qty (no fees).
      subtotal: () => items.reduce((s, i) => { const p = PRODUCTS.find((x) => x.id === i.id); return s + (p ? p.ugx * i.qty : 0); }, 0),
      // Per-product importation fee: import_fee × qty for each `imported` product.
      importFees: () => items.reduce((s, i) => { const p = PRODUCTS.find((x) => x.id === i.id); return s + (p && p.imported === true ? (Number(p.import_fee) || 0) * i.qty : 0); }, 0),
      // Flat 5,000 UGX added ONCE if any item is home_bested or imported.
      transportFee: () => (items.some((i) => { const p = PRODUCTS.find((x) => x.id === i.id); return !!(p && (p.home_bested === true || p.imported === true)); }) ? 5000 : 0),
      // Subtotal + import fees + transport fee.
      grandTotal: () => {
        const sub = items.reduce((s, i) => { const p = PRODUCTS.find((x) => x.id === i.id); return s + (p ? p.ugx * i.qty : 0); }, 0);
        const imp = items.reduce((s, i) => { const p = PRODUCTS.find((x) => x.id === i.id); return s + (p && p.imported === true ? (Number(p.import_fee) || 0) * i.qty : 0); }, 0);
        const trans = items.some((i) => { const p = PRODUCTS.find((x) => x.id === i.id); return !!(p && (p.home_bested === true || p.imported === true)); }) ? 5000 : 0;
        return sub + imp + trans;
      },
      has: (id) => !!find(id),
      qtyOf: (id) => (find(id)?.qty || 0),
      add: (id, n = 1) => { const pp = PRODUCTS.find((x) => x.id === id); if (pp && pp.priceOnRequest) { if (window.KG_askQuote) window.KG_askQuote(pp); return; } const e = find(id); if (e) e.qty += n; else items.push({ id, qty: n }); emit(); },
      setQty: (id, q) => { const e = find(id); if (!e) return; e.qty = Math.max(1, q); emit(); },
      remove: (id) => { items = items.filter((i) => i.id !== id); emit(); },
      clear: () => { items = []; emit(); },
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();
  function useCart() {
    const [, force] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => CartStore.sub(force), []);
    return CartStore;
  }

  // ── Client registry (pps_clients) + session (pps_session). ──
  // Shared with the admin dashboard. Clients are stored under `pps_clients`
  // in the admin's shape (id, name, email, phone, address, registered, status)
  // PLUS auth fields (firstName, lastName, password, registrationDate,
  // socialProvider) so that ONLY previously-registered clients can log in.
  const ClientStore = (() => {
    const KEY = 'pps_clients';
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
    const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };
    const nextId = (list) => {
      let max = 0;
      list.forEach((c) => { const m = /^client_(\d+)$/.exec(c.id || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); });
      return 'client_' + String(max + 1).padStart(3, '0');
    };
    const findByEmail = (email) => {
      if (!email) return null;
      const e = String(email).trim().toLowerCase();
      return read().find((c) => c.email && String(c.email).toLowerCase() === e) || null;
    };
    const add = (rec) => {
      const list = read();
      const firstName = (rec.firstName || '').trim();
      const lastName = (rec.lastName || '').trim();
      const now = new Date();
      const client = {
        id: nextId(list),
        firstName,
        lastName,
        name: [firstName, lastName].filter(Boolean).join(' ') || firstName || (rec.email ? String(rec.email).split('@')[0] : 'Customer'),
        email: (rec.email || '').trim(),
        password: rec.password != null ? rec.password : null,
        phone: rec.phone || '',
        address: rec.address || '',
        registered: now.toISOString().slice(0, 10),
        registrationDate: now.toISOString(),
        socialProvider: rec.socialProvider || null,
        status: 'Active',
        source: rec.socialProvider || 'Website',
      };
      list.unshift(client);
      write(list);
      return client;
    };
    // Save a client record returned by the server into the local list (no password).
    const put = (c) => {
      if (!c || !c.id) return c;
      const list = read().filter((x) => x.id !== c.id && !(x.email && c.email && String(x.email).toLowerCase() === String(c.email).toLowerCase()));
      const rec = { ...c }; delete rec.password;
      list.unshift(rec); write(list); return rec;
    };
    return { read, write, nextId, findByEmail, add, put };
  })();

  // ── Account server (worker.js /api/auth/*) ──
  // Resolves { status, data } from the server, or null when the account server
  // isn't available (local preview / older worker) so the local flow is used.
  // Resolves { offline: true } on a network failure.
  const authApi = (path, body) => {
    if (location.protocol === 'file:') return Promise.resolve(null);
    return fetch('/api/auth/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => r.json().then((d) => {
        // v27: keep the customer's private session token (lets this device read
        // only its own orders / inquiries / profile from the server).
        if (d && d.token) { try { localStorage.setItem('pps_client_token', d.token); window.dispatchEvent(new Event('pps-client-auth')); } catch (e) {} }
        return d && (d.client || d.code || d.exists != null) ? { status: r.status, data: d } : null;
      }, () => null))
      .catch(() => ({ offline: true }));
  };

  // ── Auth store (simulated session). Persisted to localStorage. ──
  const AuthStore = (() => {
    const KEY = 'pps_auth';
    let user = null;
    try { const raw = localStorage.getItem(KEY); if (raw) user = JSON.parse(raw); } catch (e) { user = null; }
    if (user && !user.email && /^(Google|Instagram|Twitter|Social)$/.test(user.firstName || '')) { user = null; try { localStorage.removeItem(KEY); localStorage.removeItem('pps_session'); } catch (e) {} }
    const subs = new Set();
    const syncSession = () => {
      try {
        if (user && user.isLoggedIn) {
          localStorage.setItem('pps_session', JSON.stringify({
            userId: user.userId || user.uid || null,
            email: user.email || '',
            firstName: user.firstName || '',
            lastName: user.lastName || '',
            isLoggedIn: true,
          }));
        } else {
          localStorage.removeItem('pps_session');
        }
      } catch (e) {}
    };
    const emit = () => { try { user ? localStorage.setItem(KEY, JSON.stringify(user)) : localStorage.removeItem(KEY); } catch (e) {} syncSession(); subs.forEach((f) => f(user)); };
    syncSession(); // mirror a restored session to pps_session on load
    return {
      get: () => user,
      isLoggedIn: () => !!(user && user.isLoggedIn),
      login: (u) => { user = { ...u, isLoggedIn: true }; emit(); },
      logout: () => {
        user = null;
        try {
          const t = localStorage.getItem('pps_client_token');
          if (t) fetch('/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-token': t }, body: '{}' }).catch(() => {});
          localStorage.removeItem('pps_client_token');
          window.dispatchEvent(new Event('pps-client-auth'));
          if (window.firebase && window.firebase.apps && window.firebase.apps.length) window.firebase.auth().signOut().catch(() => {});
        } catch (e) {}
        emit();
      },
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();
  function useAuth() {
    const [, force] = React.useReducer((x) => x + 1, 0);
    React.useEffect(() => AuthStore.sub(force), []);
    return AuthStore;
  }

  // ── Toast store ──
  const ToastStore = (() => {
    let list = []; let id = 0; const subs = new Set();
    const emit = () => { subs.forEach((f) => f(list)); };
    const dismiss = (tid) => { list = list.filter((t) => t.id !== tid); emit(); };
    const push = (msg, opts = {}) => {
      const t = { id: ++id, msg, title: opts.title, icon: opts.icon || 'check', tone: opts.tone || 'ok' };
      list = [...list, t]; emit();
      setTimeout(() => dismiss(t.id), 4000);
    };
    return { push, dismiss, get: () => list, sub: (f) => { subs.add(f); return () => subs.delete(f); } };
  })();
  function useToasts() {
    const [list, setList] = React.useState(ToastStore.get());
    React.useEffect(() => ToastStore.sub(setList), []);
    return list;
  }

  // ── Modal store (single active modal + optional payload) ──
  // Inline pages keep a back-stack so "Back" returns to the previous view
  // (e.g. Product → Catalogue) and finally to the page scroll position.
  const ModalStore = (() => {
    let cur = null; let data = null; let stack = []; let baseY = 0; const subs = new Set();
    const emit = () => subs.forEach((f) => f(cur));
    const restore = () => requestAnimationFrame(() => window.scrollTo(0, baseY));
    // v57: product page opens and closes with a short crossfade where the browser supports it.
    // v61: the tapped card's photo grows into the product page photo (and shrinks back on close).
    const shotOf = (card) => { try { const el = card && card.isConnected && card.querySelector('img, svg'); return el ? (el.closest('div') || el) : null; } catch (e) { return null; } };
    const vt = (involved, f, dir) => {
      try {
        if (involved && document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const card = window.__kgLastCard; let named = null;
          const name = (el) => { if (el) { el.style.viewTransitionName = 'kg-pd'; named = el; } };
          if (dir === 'open') name(shotOf(card));
          const t = document.startViewTransition(() => { if (named) { named.style.viewTransitionName = ''; named = null; } ReactDOM.flushSync(f); if (dir === 'close') name(shotOf(card)); });
          const clear = () => { if (named) named.style.viewTransitionName = ''; };
          t.finished.then(clear, clear);
          return;
        }
      } catch (e) {}
      f();
    };
    return {
      open: (k, d = null) => {
        if (cur == null) { baseY = window.scrollY; stack = []; }
        else if (cur !== 'checkout') stack.push({ k: cur, d: data, y: window.scrollY });
        const inv = k === 'productDetails' || cur === 'productDetails'; const dir = k === 'productDetails' && cur !== 'productDetails' ? 'open' : 'none'; cur = k; data = d; vt(inv, emit, dir);
      },
      close: () => { const was = cur; cur = null; data = null; stack = []; vt(was === 'productDetails', () => { emit(); if (was) window.scrollTo(0, baseY); }, 'close'); if (was) restore(); },
      back: () => {
        const prev = stack.pop();
        const was = cur;
        if (!prev) { cur = null; data = null; vt(was === 'productDetails', emit); restore(); return; }
        cur = prev.k; data = prev.d; vt(was === 'productDetails' || prev.k === 'productDetails', emit); requestAnimationFrame(() => window.scrollTo(0, prev.y));
      },
      get: () => cur, getData: () => data,
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();

  // v52: every product has its own address (kavogrid.org/?p=SKU) so it can be
  // shared on WhatsApp and found by Google. Opening a product updates the
  // address bar and page title; opening such a link shows that product.
  (() => {
    const BASE_TITLE = document.title;
    const descTag = document.querySelector('meta[name="description"]');
    const BASE_DESC = descTag ? descTag.content : '';
    const canon = document.querySelector('link[rel="canonical"]');
    const BASE_CANON = canon ? canon.href : '';
    const slug = (p) => encodeURIComponent(String(p.sku || p.id));
    const findBy = (v) => { const x = decodeURIComponent(String(v || '')).toLowerCase(); return PRODUCTS.find((p) => String(p.sku || '').toLowerCase() === x) || PRODUCTS.find((p) => String(p.id) === x); };
    let shown = null;
    ModalStore.sub((cur) => {
      try {
        const d = ModalStore.getData();
        const p = cur === 'productDetails' && d && PRODUCTS.find((x) => x.id === d.id);
        const url = new URL(location.href);
        if (p) {
          if (shown !== p.id) {
            url.searchParams.set('p', String(p.sku || p.id)); history.replaceState(null, '', url.pathname + url.search + url.hash);
            document.title = p.name + (p.sku ? ' (' + p.sku + ')' : '') + ' | KAVO Grid Uganda';
            if (descTag) descTag.content = (p.name + ' — ' + (p.description || p.spec || '')).slice(0, 155);
            if (canon) canon.href = location.origin + '/?p=' + slug(p);
          }
          shown = p.id;
        } else if (shown) {
          shown = null; url.searchParams.delete('p'); history.replaceState(null, '', url.pathname + url.search + url.hash);
          document.title = BASE_TITLE; if (descTag) descTag.content = BASE_DESC; if (canon) canon.href = BASE_CANON;
        }
      } catch (e) {}
    });
    const open = () => { try { const v = new URLSearchParams(location.search).get('p'); const p = v && findBy(v); if (p) ModalStore.open('productDetails', { id: p.id }); } catch (e) {} };
    window.KG_openFromUrl = open;
    window.KG_productUrl = (p) => location.origin + '/?p=' + slug(p);
  })();

  const tone = { ok: T.green, warn: T.amber, error: T.red, info: T.blue };

  // ── Shared modal shell ──
  const InlineCtx = React.createContext(false);
  function Overlay(props) {
    const host = document.getElementById('pps-inline-host');
    if (host && (props.width || 1040) > 440) return ReactDOM.createPortal(<InlinePage {...props} />, host);
    return <PopupOverlay {...props} />;
  }
  function InlinePage({ children, width = 1040 }) {
    React.useLayoutEffect(() => {
      document.body.classList.add('pps-inline-open');
      window.scrollTo(0, 0);
      return () => document.body.classList.remove('pps-inline-open');
    }, []);
    const full = width >= 1000;
    return (
      <InlineCtx.Provider value={true}>
        <div className="ka-gut" style={{ padding: '24px 40px 0' }}>
          <div style={{ maxWidth: full ? 'none' : width + 120, margin: '0 auto', display: 'flex', flexDirection: 'column', background: '#fff', border: `1px solid ${T.line}`, borderRadius: 16, overflow: 'hidden', fontFamily: F, color: T.ink, animation: 'ppsFade .16s ease' }}>
            {children}
          </div>
        </div>
      </InlineCtx.Provider>
    );
  }
  function PopupOverlay({ children, width = 1040, onClose }) {
    React.useEffect(() => {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }, []);
    return (
      <div onMouseDown={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(11,26,51,.55)', WebkitBackdropFilter: 'blur(3px)', backdropFilter: 'blur(3px)',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '48px 20px', overflowY: 'auto', animation: 'ppsFade .18s ease' }}>
        <div onMouseDown={(e) => e.stopPropagation()}
          style={{ width: '100%', maxWidth: width, maxHeight: 'calc(100vh - 96px)', display: 'flex', flexDirection: 'column',
            background: '#fff', borderRadius: 18, boxShadow: '0 28px 80px rgba(11,26,51,.42)', overflow: 'hidden', fontFamily: F, color: T.ink, animation: 'ppsPop .2s cubic-bezier(.2,.9,.3,1.2)' }}>
          {children}
        </div>
      </div>
    );
  }
  function ModalHead({ title, sub, children, onClose }) {
    const inline = React.useContext(InlineCtx);
    return (
      <div style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', flexWrap: inline ? 'wrap' : 'nowrap', gap: 16, padding: '18px 22px', borderBottom: `1px solid ${T.line}` }}>
        {inline && <button onClick={() => ModalStore.back()} title="Back" style={{ flexShrink: 0, height: 38, padding: '0 14px 0 10px', borderRadius: 10, border: `1px solid ${T.line}`, background: '#fff', color: T.sub, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontFamily: F, fontSize: 13.5, fontWeight: 700 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>Back</button>}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.4 }}>{title}</div>
          {sub && <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, marginTop: 2 }}>{sub}</div>}
        </div>
        <div style={{ flex: 1 }} />
        {children}
        {!inline && <button onClick={onClose} aria-label="Close" style={{ flexShrink: 0, width: 38, height: 38, borderRadius: 10, border: `1px solid ${T.line}`, background: '#fff', color: T.sub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>}
      </div>
    );
  }

  // v30: helpers for products without a price
  const WA_SHOP = '256764250125';
  const askQuote = (p) => ModalStore.open('inquiry', { service: `${p.name}${p.sku ? ' (SKU ' + p.sku + ')' : ''}` });
  const waAsk = (p) => 'https://wa.me/' + WA_SHOP + '?text=' + encodeURIComponent(`Hello KAVO Grid, please send me the price and availability of ${p.name}${p.sku ? ' (SKU ' + p.sku + ')' : ''}.`);
  window.KG_askQuote = askQuote;
  // v61: checkout progress — "Step 2 of 3" so a buyer always knows how far they are.
  function CheckoutSteps({ at }) {
    const steps = ['Cart', 'Details & payment', 'Done'];
    return (
      <div aria-label={`Step ${at} of 3: ${steps[at - 1]}`} role="group" style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 22px', borderBottom: `1px solid ${T.line}`, background: T.surface, fontFamily: F }}>
        {steps.map((t, i) => {
          const n = i + 1, done = n < at, on = n === at;
          return (
            <React.Fragment key={t}>
              {i > 0 && <span aria-hidden="true" style={{ flex: '1 1 18px', maxWidth: 48, height: 2, borderRadius: 2, background: n <= at ? T.blue : T.line }} />}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: on ? 800 : 700, color: on ? T.ink : T.sub, whiteSpace: 'nowrap' }}>
                <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, background: done || on ? T.blue : '#fff', color: done || on ? '#fff' : T.sub, border: `1.5px solid ${done || on ? T.blue : T.line}` }}>{done ? <Icon name="check" size={11} color="#fff" stroke={3} /> : n}</span>
                <span className={on ? undefined : 'kg-step-lbl'}>{t}</span>
              </span>
            </React.Fragment>
          );
        })}
        <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: T.sub, whiteSpace: 'nowrap' }}>Step {at} of 3</span>
      </div>
    );
  }
  function QuoteBtn({ p, full }) {
    return (
      <button onClick={(e) => { e.stopPropagation(); askQuote(p); }}
        style={{ width: full ? '100%' : 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, border: 'none', cursor: 'pointer', fontFamily: F,
          padding: '9px 14px', borderRadius: 10, fontSize: 13, fontWeight: 800, background: T.amber, color: T.amberInk }}>
        <Icon name="doc" size={16} color={T.amberInk} stroke={2.2} />Get price
      </button>
    );
  }
  function AddBtn({ p, full }) {
    if (p && p.priceOnRequest) return <QuoteBtn p={p} full={full} />;
    return <AddBtnCart p={p} full={full} />;
  }
  function AddBtnCart({ p, full }) {
    const cart = useCart();
    const inCart = cart.has(p.id);
    const onClick = (e) => { e.stopPropagation(); window.KG_pulse && window.KG_pulse(e.currentTarget); cart.add(p.id); ToastStore.push(p.name, { title: 'Added to cart', icon: 'cart', tone: 'ok' }); };
    return (
      <button onClick={onClick}
        style={{ width: full ? '100%' : 'auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, border: 'none', cursor: 'pointer', fontFamily: F,
          padding: '9px 14px', minHeight: 40, borderRadius: 10, fontSize: 13, fontWeight: 800, transition: 'background .15s',
          background: inCart ? '#E5F4EC' : T.blue, color: inCart ? T.green : '#fff', boxShadow: inCart ? 'none' : '0 4px 12px rgba(11,26,51,.14)' }}>
        <span key={inCart ? 'in' : 'add'} className={inCart ? 'kg-swap' : undefined} style={{ display: 'inline-flex' }}><Icon name={inCart ? 'check' : 'plus'} size={16} color={inCart ? T.green : '#fff'} stroke={2.4} /></span>
        {inCart ? `In Cart · ${cart.qtyOf(p.id)}` : 'Add'}
      </button>
    );
  }

  // ── Catalogue modal ──
  function CatalogueModal() {
    const initCat = ModalStore.getData()?.category || 'All';
    const [cat, setCat] = React.useState(initCat);
    const chipRef = React.useRef(null);
    const [q, setQ] = React.useState('');
    const cats = ['All', ...CATEGORIES.map((c) => c.name)];
    const [sort, setSort] = React.useState('new');
    const [brand, setBrand] = React.useState('All brands');
    const inCat = cat === 'All' ? PRODUCTS : PRODUCTS.filter((p) => p.cat === cat);
    const brands = ['All brands', ...Array.from(new Set(inCat.map((p) => p.brand).filter(Boolean))).sort((a, b) => a.localeCompare(b))];
    const priceOf = (p) => (p.priceOnRequest || !p.ugx ? Infinity : p.ugx);
    let list = window.KG_search(PRODUCTS, q.trim(), cat);
    if (brand !== 'All brands') list = list.filter((p) => p.brand === brand);
    if (sort === 'low') list = list.slice().sort((a, b) => priceOf(a) - priceOf(b));
    else if (sort === 'high') list = list.slice().sort((a, b) => (priceOf(b) === Infinity ? -1 : priceOf(b)) - (priceOf(a) === Infinity ? -1 : priceOf(a)));
    else if (sort === 'az') list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
    const selCss = { height: 38, border: `1.5px solid ${T.line}`, borderRadius: 10, padding: '0 10px', fontFamily: F, fontSize: 13, fontWeight: 700, color: T.ink, background: '#fff', cursor: 'pointer' };
    return (
      <Overlay width={1080} onClose={() => ModalStore.close()}>
        <ModalHead title="Catalogue" sub={`${PRODUCTS.length} products · pay at our store, on delivery or in advance`} onClose={() => ModalStore.close()}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 320, height: 42, border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '0 12px', background: '#fff' }}>
            <Icon name="search" size={18} color={T.sub} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, SKU or category…"
              style={{ flex: 1, border: 'none', outline: 'none', fontFamily: F, fontSize: 14, color: T.ink, background: 'transparent' }} />
            {q && <button onClick={() => setQ('')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: T.sub, padding: 0, display: 'flex' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>}
          </div>
        </ModalHead>

        <div ref={chipRef} style={{ position: 'relative', flex: '0 0 auto', display: 'flex', flexWrap: 'wrap', gap: 8, padding: '14px 22px', borderBottom: `1px solid ${T.line}` }}>
          <window.KG_GlideBg box={chipRef} dep={cat} />
          <div style={{ order: 99, flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 4 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>{list.length} {list.length === 1 ? 'product' : 'products'}</span>
            <div style={{ flex: 1 }} />
            {brands.length > 2 && <select aria-label="Filter by brand" value={brand} onChange={(e) => setBrand(e.target.value)} style={selCss}>{brands.map((b) => <option key={b}>{b}</option>)}</select>}
            <select aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)} style={selCss}>
              <option value="new">Newest first</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="az">Name: A to Z</option>
            </select>
          </div>
          {cats.map((c) => {
            const on = c === cat;
            return <button key={c} data-on={on ? '1' : '0'} onClick={() => { setCat(c); setBrand('All brands'); }}
              style={{ position: 'relative', border: `1.5px solid ${on ? 'transparent' : T.line}`, background: on ? 'transparent' : '#fff', color: on ? '#fff' : T.ink, cursor: 'pointer', fontFamily: F,
                padding: '8px 14px', borderRadius: 999, fontSize: 13, fontWeight: 700, transition: 'color .2s, border-color .2s' }}>{c}</button>;
          })}
        </div>

        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 20, background: T.surface }}>
          {PRODUCTS.length === 0 && !window.KG_synced() ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14 }}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <window.KG_SkelCard key={i} />)}</div>
          ) : PRODUCTS.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: T.sub }}>
              <Icon name="box" size={36} color={T.sub} style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 16, fontWeight: 700, color: T.ink }}>No products available.</div>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>Please check back later.</div>
            </div>
          ) : list.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '60px 20px', color: T.sub }}>
              <Icon name="search" size={36} color={T.sub} style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 16, fontWeight: 700, color: T.ink }}>No products match “{q}”.</div>
              <div style={{ fontSize: 13.5, marginTop: 4 }}>Try another keyword or category.</div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(196px, 1fr))', gap: 14 }}>
              {list.map((p) => (
                <div key={p.id} data-product-id={p.id} onClick={() => ModalStore.open('productDetails', { id: p.id })} style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', cursor: 'pointer' }}>
                  <div style={{ height: 116, background: T.surface, borderBottom: `1px solid ${T.line}` }}><ProductShot alt={p.name} icon={p.icon} img={p.image} bg={T.surface} tint="#A6B4CC" /></div>
                  <div style={{ padding: '12px 13px 13px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, letterSpacing: 0.3, textTransform: 'uppercase' }}>{p.brand || p.cat}</div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: T.ink, lineHeight: 1.32, margin: '4px 0 6px', minHeight: 35 }}>{p.name}</div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub, fontVariantNumeric: 'tabular-nums', marginBottom: 10 }}><span className="kg-sku">{p.sku}</span></div>
                    <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <AnimatedPrice ugx={p.ugx} style={{ fontSize: 16, fontWeight: 800, color: T.ink }} />
                      <AddBtn p={p} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Overlay>
    );
  }

  // ── Cart modal ──
  function QtyStep({ id, qty }) {
    const cart = useCart();
    const btn = { width: 30, height: 30, borderRadius: 8, border: `1px solid ${T.line}`, background: '#fff', color: T.ink, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' };
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <button style={btn} onClick={() => cart.setQty(id, qty - 1)} disabled={qty <= 1}><Icon name="minus" size={15} color={qty <= 1 ? T.line : T.ink} /></button>
        <span style={{ minWidth: 22, textAlign: 'center', fontSize: 14, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{qty}</span>
        <button style={btn} onClick={() => cart.add(id)}><Icon name="plus" size={15} color={T.ink} /></button>
      </div>
    );
  }
  function CartModal() {
    const cart = useCart();
    const rows = cart.get();
    const empty = rows.length === 0;
    return (
      <Overlay width={640} onClose={() => ModalStore.close()}>
        <ModalHead title="Your cart" sub={empty ? 'No items yet' : `${cart.count()} item${cart.count() === 1 ? '' : 's'}`} onClose={() => ModalStore.close()} />
        {!empty && <CheckoutSteps at={1} />}
        {empty ? (
          <div style={{ padding: '64px 24px', textAlign: 'center' }}>
            <div style={{ width: 64, height: 64, borderRadius: 999, background: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Icon name="cart" size={30} color={T.sub} /></div>
            <div style={{ fontSize: 17, fontWeight: 800 }}>Your cart is empty</div>
            <div style={{ fontSize: 13.5, color: T.sub, fontWeight: 600, margin: '6px 0 20px' }}>Add components from the catalogue to get a locked quote.</div>
            <button onClick={() => ModalStore.open('catalogue')} style={{ border: 'none', background: T.blue, color: '#fff', padding: '12px 22px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Browse catalogue</button>
          </div>
        ) : (
          <React.Fragment>
            <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '6px 22px' }}>
              {rows.map((r) => {
                const p = PRODUCTS.find((x) => x.id === r.id); if (!p) return null;
                return (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 0', borderBottom: `1px solid ${T.line}` }}>
                    <div style={{ width: 64, height: 64, borderRadius: 11, overflow: 'hidden', flexShrink: 0, border: `1px solid ${T.line}` }}><ProductShot alt={p.name} icon={p.icon} img={p.image} bg={T.surface} tint="#A6B4CC" pad={14} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub, margin: '3px 0 8px' }}><span className="kg-sku">{p.sku}</span></div>
                      {p.imported === true && (Number(p.import_fee) || 0) > 0 && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, fontWeight: 800, color: T.amberInk, background: '#FFF4DC', padding: '2px 8px', borderRadius: 6, marginBottom: 8 }}>
                          + <AnimatedPrice ugx={Number(p.import_fee)} style={{ fontSize: 11.5, fontWeight: 800, color: T.amberInk }} /> import fee /unit
                        </div>
                      )}
                      <QtyStep id={r.id} qty={r.qty} />
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <AnimatedPrice ugx={p.ugx * r.qty} style={{ fontSize: 15.5, fontWeight: 800, color: T.ink }} />
                      <div style={{ fontSize: 11.5, color: T.sub, fontWeight: 600, marginTop: 2 }}><AnimatedPrice ugx={p.ugx} style={{ fontSize: 11.5 }} /> ea</div>
                      <button onClick={() => { cart.remove(r.id); ToastStore.push(p.name, { title: 'Removed', icon: 'check', tone: 'warn' }); }}
                        style={{ marginTop: 6, border: 'none', background: 'none', color: T.sub, cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: F }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>Remove</button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '18px 22px', background: T.surface }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.sub }}>Subtotal · incl. VAT</span>
                <AnimatedPrice ugx={cart.subtotal()} style={{ fontSize: 15, fontWeight: 800, color: T.ink }} />
              </div>
              {cart.importFees() > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: T.sub }}>Import fees</span>
                  <AnimatedPrice ugx={cart.importFees()} style={{ fontSize: 15, fontWeight: 800, color: T.ink }} />
                </div>
              )}
              {cart.transportFee() > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: T.sub }}>Transport fee</span>
                  <AnimatedPrice ugx={cart.transportFee()} style={{ fontSize: 15, fontWeight: 800, color: T.ink }} />
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '12px 0 14px', paddingTop: 12, borderTop: `1px solid ${T.line}` }}>
                <span style={{ fontSize: 14.5, fontWeight: 800, color: T.ink }}>Grand total</span>
                <AnimatedPrice ugx={cart.grandTotal()} style={{ fontSize: 24, fontWeight: 800, color: T.ink }} />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <window.KG_HoldBtn doneLabel="Cleared" style={{ flex: '0 0 auto' }} onConfirm={() => { cart.clear(); ToastStore.push('All items removed from your cart.', { title: 'Cart cleared', icon: 'check', tone: 'warn' }); }}>Hold to clear cart</window.KG_HoldBtn>
                <button onClick={() => ModalStore.open('checkout')}
                  style={{ flex: 1, border: 'none', background: T.blue, color: '#fff', padding: '13px 18px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>Proceed to checkout</button>
              </div>
            </div>
          </React.Fragment>
        )}
      </Overlay>
    );
  }

  // ── Inquiry conversations (client portal) ──
  // Each inquiry in pps_inquiries can carry attachments [{ name, type, size, data }]
  // and a thread [{ id, from: 'client'|'admin', text, at, attachments,
  // readByClient, readByAdmin }]. The admin console replies into the same record;
  // cloud sync carries it to the client's browser, where it shows under
  // Account → My Inquiries with an unread badge and a toast.
  const INQ_KEY = 'pps_inquiries';
  const INQ_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.gif,.webp';
  const INQ_MAX_BYTES = 2 * 1024 * 1024;
  // v33: private random key that lets this browser read replies without an account.
  const guestKey = (create) => {
    try {
      let k = localStorage.getItem('kg_guest_key');
      if (!k && create && window.crypto && crypto.getRandomValues) {
        const b = new Uint8Array(24); crypto.getRandomValues(b);
        k = 'gk_' + btoa(String.fromCharCode.apply(null, b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        localStorage.setItem('kg_guest_key', k);
      }
      return k || '';
    } catch (e) { return ''; }
  };
  const InqStore = (() => {
    const subs = new Set();
    const read = () => { try { const r = JSON.parse(localStorage.getItem(INQ_KEY) || '[]'); return Array.isArray(r) ? r : []; } catch (e) { return []; } };
    const emit = () => subs.forEach((f) => f());
    window.addEventListener('pps-sync', (e) => { if (e.detail && e.detail.key === INQ_KEY) emit(); });
    window.addEventListener('storage', (e) => { if (e.key === INQ_KEY) emit(); });
    const norm = (v) => String(v || '').trim().toLowerCase();
    // v33: a signed-in client sees inquiries sent with their email; anyone
    // (signed in or not) also sees the ones sent from this browser (_g, set by
    // the server when the browser's private guest key matches).
    const mine = (email) => { const em = norm(email); return read().filter((q) => q && ((em && norm(q.email) === em) || q._g)); };
    const unread = (q) => (q.thread || []).filter((m) => m.from === 'admin' && !m.readByClient).length;
    return {
      read, mine, unread,
      unreadFor: (email) => mine(email).reduce((n, q) => n + unread(q), 0),
      update: (id, fn) => {
        const list = read(); const i = list.findIndex((q) => q.id === id);
        if (i < 0) return false;
        list[i] = fn({ ...list[i] });
        try { localStorage.setItem(INQ_KEY, JSON.stringify(list)); } catch (e) { return false; }
        emit(); return true;
      },
      emit, sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();
  function useInquiryInbox() {
    const auth = useAuth();
    const u = auth.get();
    const email = u && u.isLoggedIn ? u.email : '';
    const [, bump] = React.useState(0);
    React.useEffect(() => InqStore.sub(() => bump((n) => n + 1)), []);
    return { email, list: InqStore.mine(email), unread: InqStore.unreadFor(email) };
  }
  const inqFileOk = (f) => {
    if (!f) return false;
    if (!/\.(pdf|docx?|xlsx?|csv|jpe?g|png|gif|webp)$/i.test(f.name)) { ToastStore.push('Use a PDF, Word, Excel, JPG or PNG file.', { title: 'File type not supported', icon: 'doc', tone: 'error' }); return false; }
    if (f.size > INQ_MAX_BYTES) { ToastStore.push(`${f.name} is ${(f.size / 1048576).toFixed(1)} MB. Files must be 2 MB or smaller.`, { title: 'File too large', icon: 'doc', tone: 'error' }); return false; }
    return true;
  };
  const readAttachment = (f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res({ name: f.name, type: f.type || '', size: f.size, data: r.result }); r.onerror = () => res(null); r.readAsDataURL(f); });
  const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB');
  const downloadAttachment = (a) => { const l = document.createElement('a'); l.href = a.data; l.download = a.name || 'attachment'; document.body.appendChild(l); l.click(); l.remove(); };
  const fileBadge = (name) => {
    const e = String(name || '').split('.').pop().toLowerCase();
    if (/^docx?$/.test(e)) return ['DOC', '#2B579A'];
    if (/^(xlsx?|csv)$/.test(e)) return ['XLS', '#1D6F42'];
    if (e === 'pdf') return ['PDF', '#D93025'];
    return ['IMG', T.blue];
  };
  function AttachChip({ a, onRemove }) {
    const [lb, c] = fileBadge(a.name);
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#fff', border: `1px solid ${T.line}`, borderRadius: 10, padding: '7px 9px', maxWidth: '100%', minWidth: 0 }}>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: '#fff', background: c, borderRadius: 5, padding: '4px 5px', flexShrink: 0, letterSpacing: 0.3 }}>{lb}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
          {a.size ? <div style={{ fontSize: 11, fontWeight: 600, color: T.sub }}>{fmtBytes(a.size)}</div> : null}
        </div>
        {a.data && !onRemove && <button onClick={() => downloadAttachment(a)} title="Download" aria-label={'Download ' + a.name} style={{ border: 'none', background: T.chip, borderRadius: 8, width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><Icon name="download" size={15} color={T.blue} stroke={2.2} /></button>}
        {onRemove && <button onClick={onRemove} title="Remove" aria-label="Remove file" style={{ border: 'none', background: 'none', color: T.sub, cursor: 'pointer', display: 'flex', flexShrink: 0 }}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>}
      </div>
    );
  }
  const inqLastAt = (q) => { const t = q.thread || []; return new Date(t.length ? t[t.length - 1].at : q.date).getTime() || 0; };
  const inqWhen = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const inqLegacy = (msg) => { const m = /^\[Attachment: ([^\]]+)\]\s*/.exec(msg || ''); return m ? { name: m[1], rest: msg.slice(m[0].length) } : null; };

  function MyInquiriesModal() {
    const { email, list } = useInquiryInbox();
    const [openId, setOpenId] = React.useState((ModalStore.getData() || {}).id || null);
    const [text, setText] = React.useState('');
    const [files, setFiles] = React.useState([]);
    const [busy, setBusy] = React.useState(false);
    const fileRef = React.useRef(null);
    const scrollRef = React.useRef(null);
    React.useEffect(() => { const t = setInterval(() => { if (window.PPS_SYNC_NOW) window.PPS_SYNC_NOW(); }, 2500); return () => clearInterval(t); }, []);
    const sorted = list.slice().sort((a, b) => inqLastAt(b) - inqLastAt(a));
    const cur = openId ? list.find((q) => q.id === openId) : null;
    const threadLen = cur ? (cur.thread || []).length : 0;
    React.useEffect(() => {
      if (cur && InqStore.unread(cur) > 0) InqStore.update(cur.id, (q) => ({ ...q, thread: (q.thread || []).map((m) => (m.from === 'admin' ? { ...m, readByClient: true } : m)) }));
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }, [openId, threadLen]);
    const pick = (e) => {
      const fs = Array.from(e.target.files || []).filter(inqFileOk); e.target.value = '';
      setFiles((s) => [...s, ...fs].slice(0, 3));
    };
    const send = async () => {
      if (!cur || busy) return;
      if (!text.trim() && !files.length) { ToastStore.push('Write a message or attach a file.', { title: 'Empty message', icon: 'doc', tone: 'error' }); return; }
      setBusy(true);
      const atts = (await Promise.all(files.map(readAttachment))).filter(Boolean);
      const msg = { id: 'm_' + Date.now().toString(36), from: 'client', text: text.trim(), at: new Date().toISOString(), attachments: atts, readByAdmin: false };
      const ok = InqStore.update(cur.id, (q) => ({ ...q, thread: [...(q.thread || []), msg], status: q.status === 'Resolved' ? 'In Progress' : q.status }));
      setBusy(false);
      if (!ok) { ToastStore.push('Your browser storage is full. Try a smaller file.', { title: 'Could not send', icon: 'doc', tone: 'error' }); return; }
      notifyAdmin(EMAILJS_INQUIRY_TEMPLATE_ID, { subject: 'Client reply on ' + cur.id + ' · ' + cur.subject, client_name: cur.clientName, client_email: cur.email, client_phone: cur.phone || '—', message: msg.text || '(file attached)', inquiry_id: cur.id });
      setText(''); setFiles([]);
      ToastStore.push('Your message was sent to the KAVO team.', { title: 'Message sent', icon: 'check', tone: 'ok' });
    };
    const statusC = { New: T.amberInk, 'In Progress': T.blue, Resolved: T.green };
    const Bubble = ({ mine, who, when, children, atts, missing }) => (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: mine ? 'flex-end' : 'flex-start', gap: 5 }}>
        <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub }}>{who} · {when}</div>
        {children ? <div style={{ maxWidth: '82%', background: mine ? T.blue : '#fff', color: mine ? '#fff' : T.ink, border: mine ? 'none' : `1px solid ${T.line}`, borderRadius: mine ? '14px 14px 4px 14px' : '14px 14px 14px 4px', padding: '11px 14px', fontSize: 14, fontWeight: 600, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{children}</div> : null}
        {(atts && atts.length) || missing ? <div style={{ display: 'grid', gap: 6, maxWidth: '82%', width: 300 }}>
          {(atts || []).map((a, i) => <AttachChip key={i} a={a} />)}
          {missing && <AttachChip a={{ name: missing }} />}
        </div> : null}
      </div>
    );
    return (
      <Overlay width={760} onClose={() => ModalStore.close()}>
        <ModalHead title={cur ? cur.subject : 'Messages'} sub={cur ? cur.id + ' · ' + (cur.status || 'New') : 'Replies from the KAVO team appear here'} onClose={() => ModalStore.close()} />
        {!cur ? (
          <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 22, background: T.surface }}>
            {sorted.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 20px', background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14 }}>
                <Icon name="doc" size={30} color={T.sub} style={{ margin: '0 auto 10px' }} />
                <div style={{ fontSize: 15.5, fontWeight: 800, color: T.ink }}>No inquiries yet</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.sub, marginTop: 4 }}>{email ? `Inquiries you send as ${email} or from this browser show here with our replies.` : 'Ask us about any product. Our replies will show here, on this browser, even without an account.'}</div>
                <button onClick={() => ModalStore.open('inquiry')} style={{ marginTop: 16, border: 'none', background: T.amber, color: T.amberInk, padding: '11px 18px', borderRadius: 11, fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Send an inquiry</button>
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {!email && <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#FFF8E6', border: '1px solid #F3D9A0', borderRadius: 12, padding: '10px 14px', fontSize: 12.5, fontWeight: 600, color: T.amberInk, lineHeight: 1.45 }}>
                  <Icon name="lock" size={17} color={T.amberInk} />
                  <span style={{ flex: 1 }}>These conversations are saved on this browser only. <button onClick={() => ModalStore.open('login')} style={{ border: 'none', background: 'none', padding: 0, color: T.blue, fontWeight: 800, cursor: 'pointer', fontFamily: F, fontSize: 12.5 }}>Sign in</button> with the same email to see them on any phone or computer.</span>
                </div>}
                {sorted.map((q) => {
                  const n = InqStore.unread(q);
                  const t = q.thread || [];
                  const last = t.length ? t[t.length - 1] : null;
                  const preview = last ? ((last.from === 'admin' ? 'KAVO: ' : 'You: ') + (last.text || (last.attachments || []).map((a) => a.name).join(', '))) : (inqLegacy(q.message) ? inqLegacy(q.message).rest : q.message);
                  return (
                    <button key={q.id} onClick={() => setOpenId(q.id)} style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', width: '100%', cursor: 'pointer', fontFamily: F, background: '#fff', border: `1.5px solid ${n ? T.blue : T.line}`, borderRadius: 13, padding: '14px 16px' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 14, fontWeight: 800, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{q.subject}</span>
                          <span style={{ fontSize: 11, fontWeight: 800, color: statusC[q.status] || T.sub, background: (statusC[q.status] || T.sub) + '1a', padding: '3px 9px', borderRadius: 999, flexShrink: 0 }}>{q.status || 'New'}</span>
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: n ? T.ink : T.sub, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{preview}</div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub, marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>{q.id} · {t.length} repl{t.length === 1 ? 'y' : 'ies'}</div>
                      </div>
                      {n > 0 && <span style={{ minWidth: 22, height: 22, borderRadius: 999, background: T.red, color: '#fff', fontSize: 11.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px', flexShrink: 0 }}>{n}</span>}
                      <Icon name="arrowRight" size={17} color={T.sub} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <React.Fragment>
            <div style={{ flex: '0 0 auto', padding: '10px 22px', borderBottom: `1px solid ${T.line}`, background: '#fff' }}>
              <button onClick={() => setOpenId(null)} style={{ border: 'none', background: 'none', color: T.blue, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: F, padding: '4px 0' }}>← All inquiries</button>
            </div>
            <div ref={scrollRef} style={{ flex: '1 1 auto', overflowY: 'auto', padding: 22, background: T.surface, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {(() => { const lg = inqLegacy(cur.message); return (
                <Bubble mine who="You" when={inqWhen(cur.date)} atts={cur.attachments} missing={lg && !(cur.attachments || []).length ? lg.name : null}>{lg ? lg.rest : cur.message}</Bubble>
              ); })()}
              {(cur.thread || []).map((m) => (
                <Bubble key={m.id} mine={m.from === 'client'} who={m.from === 'client' ? 'You' : 'KAVO team'} when={inqWhen(m.at)} atts={m.attachments}>{m.text}</Bubble>
              ))}
              {!(cur.thread || []).length && <div style={{ textAlign: 'center', fontSize: 12.5, fontWeight: 700, color: T.sub, padding: '6px 0' }}>Our sourcing desk usually replies within 24 hours.</div>}
            </div>
            <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '12px 22px 16px', background: '#fff' }}>
              {files.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>{files.map((f, i) => <div key={i} style={{ width: 230, maxWidth: '100%' }}><AttachChip a={f} onRemove={() => setFiles((s) => s.filter((_, j) => j !== i))} /></div>)}</div>}
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                <input ref={fileRef} type="file" multiple hidden accept={INQ_ACCEPT} onChange={pick} />
                <button onClick={() => fileRef.current && fileRef.current.click()} title="Attach PDF, Word, Excel or image" aria-label="Attach file" style={{ width: 44, height: 44, flexShrink: 0, border: `1.5px solid ${T.line}`, background: '#fff', borderRadius: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Icon name="plus" size={18} color={T.blue} stroke={2.4} /></button>
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Write a message… (Enter to send, Shift+Enter for a new line)" onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  style={{ flex: 1, minWidth: 0, border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '11px 13px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', resize: 'none', lineHeight: 1.45, boxSizing: 'border-box' }} />
                <button onClick={send} disabled={busy} style={{ height: 44, flexShrink: 0, border: 'none', background: T.blue, color: '#fff', padding: '0 18px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: busy ? 'default' : 'pointer', fontFamily: F, opacity: busy ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send'}</button>
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: T.sub, marginTop: 7 }}>PDF, Word, Excel, JPG or PNG · up to 2 MB each</div>
            </div>
          </React.Fragment>
        )}
      </Overlay>
    );
  }

  // Watches the signed-in client's inquiries and pops a toast when the KAVO team replies.
  function InquiryNotifier() {
    const { email, unread } = useInquiryInbox();
    const prev = React.useRef(null);
    React.useEffect(() => {
      if (unread === 0) window.__kgLastInqToast = 0;
      // v42: tab title counter + a soft chime when a new reply arrives.
      try { const base = document.title.replace(/^\(\d+\)\s*/, ''); document.title = unread > 0 ? '(' + unread + ') ' + base : base; } catch (e) {}
      const grew0 = prev.current !== null && unread > prev.current;
      if (grew0) { try { const A = window.AudioContext || window.webkitAudioContext; const ac = new A(); [880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.type = 'sine'; g.gain.setValueAtTime(0.0001, ac.currentTime + i * 0.16); g.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + i * 0.16 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + i * 0.16 + 0.35); o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + i * 0.16); o.stop(ac.currentTime + i * 0.16 + 0.4); }); setTimeout(() => ac.close(), 1200); } catch (e) {} }
      const grew = prev.current === null ? unread > 0 : unread > prev.current;
      if (grew && (window.__kgLastInqToast || 0) !== unread) window.__kgLastInqToast = unread; else if (grew) return void (prev.current = unread);
      if (grew) ToastStore.push(`You have ${unread} new repl${unread === 1 ? 'y' : 'ies'} from KAVO. Tap the messages icon at the top of the page to read ${unread === 1 ? 'it' : 'them'}.`, { title: 'New reply to your inquiry', icon: 'chat', tone: 'info' });
      prev.current = unread;
    }, [email, unread]);
    return null;
  }

  // v37: private reply link (kavogrid.org/?inq=…) sent by the KAVO team on
  // WhatsApp or email. Opening it links this browser to that inquiry, then
  // shows the conversation — works on any phone or computer, no sign-in.
  function InquiryLinkClaim() {
    React.useEffect(() => {
      // A first visit reloads the page once while the catalogue downloads, so
      // remember which conversation to open and re-open it after that reload.
      let pend = ''; try { pend = sessionStorage.getItem('kg_open_inq') || ''; sessionStorage.removeItem('kg_open_inq'); } catch (e) {}
      if (pend) setTimeout(() => ModalStore.open('myInquiries', { id: pend }), 1200);
      // v43: product links for WhatsApp / Facebook catalogues: kavogrid.org/?p=<SKU or id>
      let pq = ''; try { pq = new URLSearchParams(location.search).get('p') || ''; } catch (e) {}
      if (pq && !window.__kgDeepLinkDone) {
        window.__kgDeepLinkDone = true; // v52: once per visit (this component remounts)
        const want = pq.toLowerCase().replace(/\s+/g, '');
        let tries = 0;
        const tryOpen = () => {
          const hit = (PRODUCTS || []).find((x) => String(x.id) === pq || String(x.sku || '').toLowerCase().replace(/\s+/g, '') === want);
          if (hit) { ModalStore.open('productDetails', { id: hit.id }); }
          else if (++tries < 20) setTimeout(tryOpen, 500);
        };
        setTimeout(tryOpen, 300);
      }
      let ak = '';
      try { ak = new URLSearchParams(location.search).get('inq') || ''; } catch (e) {}
      if (!/^ak[A-Za-z0-9_-]{20,40}$/.test(ak)) return;
      const clearParam = () => { try { const u = new URL(location.href); u.searchParams.delete('inq'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } catch (e) {} };
      const gk = guestKey(true);
      if (!gk) { ToastStore.push('Your browser blocked storage, so the reply could not be opened. Please contact us on WhatsApp.', { title: 'Could not open reply', icon: 'doc', tone: 'error' }); return; }
      fetch('/api/inq/claim', { method: 'POST', headers: { 'content-type': 'application/json', 'x-guest-key': gk }, body: JSON.stringify({ ak }) })
        .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          clearParam();
          if (!ok) { ToastStore.push((d && d.error) || 'This link is no longer valid.', { title: 'Could not open reply', icon: 'doc', tone: 'error' }); return; }
          try { sessionStorage.setItem('kg_open_inq', d.id); setTimeout(() => { try { sessionStorage.removeItem('kg_open_inq'); } catch (e) {} }, 15000); } catch (e) {}
          window.dispatchEvent(new Event('pps-client-auth'));   // re-read inquiries with the new access
          ModalStore.open('myInquiries', { id: d.id });
        })
        .catch(() => ToastStore.push('Check your internet connection and open the link again.', { title: 'Could not open reply', icon: 'doc', tone: 'error' }));
    }, []);
    return null;
  }

  // v39: contact details we can actually reach.
  // WhatsApp: Ugandan mobiles (07XX… / 256 7XX… / +256 7XX…) or any +country number.
  const normWhatsApp = (v) => {
    let d = String(v || '').replace(/[^\d+]/g, '');
    if (/^\+/.test(d)) d = d.slice(1); else if (/^00/.test(d)) d = d.slice(2);
    else if (/^0?7\d{8}$/.test(d)) d = '256' + d.replace(/^0/, '');
    if (/^256/.test(d)) return /^2567\d{8}$/.test(d) ? '+' + d : '';
    return /^[1-9]\d{8,14}$/.test(d) ? '+' + d : '';
  };
  const EMAIL_TYPOS = { 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'hotmail.con': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com', 'icloud.con': 'icloud.com' };
  const emailShapeOk = (e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(e || '').trim()) && !/@(example|test|email|domain)\.(com|org|net)$/i.test(String(e || '').trim());
  const emailTypo = (e) => { const m = String(e || '').trim().toLowerCase().match(/@(.+)$/); return m && EMAIL_TYPOS[m[1]] ? String(e).trim().replace(/@.+$/, '@' + EMAIL_TYPOS[m[1]]) : ''; };
  // Asks the server whether the email's domain can receive mail (MX record).
  const checkEmailServer = (e) => fetch('/api/check-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e }) })
    .then((r) => (r.ok ? r.json() : { ok: true, unknown: true })).catch(() => ({ ok: true, unknown: true }));

  // ── Inquiry modal ──
  function InquiryModal() {
    const svc = ModalStore.getData()?.service || null;
    // Auto-fill for logged-in clients: name + email come from the session
    // (pps_session mirror of AuthStore); phone comes from the client registry
    // (pps_clients) where signup stored it. Logged-out users see empty fields.
    const prefill = React.useMemo(() => {
      const u = AuthStore.get();
      if (!(u && u.isLoggedIn)) return { name: '', email: '', phone: '' };
      const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
      const client = ClientStore.findByEmail(u.email);
      return {
        name: name || (u.email ? u.email.split('@')[0] : ''),
        email: u.email || '',
        phone: (client && client.phone) || u.phone || '',
      };
    }, []);
    const DRAFT = 'kg_inq_draft:' + (svc || 'rare');
    const [form, setForm] = React.useState(() => { const base = { name: prefill.name, email: prefill.email, phone: prefill.phone, spec: svc ? `I'm interested in ${svc}. ` : '' }; try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); if (d) return { ...base, ...Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === 'string' && v.trim())) }; } catch (e) {} return base; });
    React.useEffect(() => { try { sessionStorage.setItem(DRAFT, JSON.stringify(form)); } catch (e) {} }, [form]);
    const [file, setFile] = React.useState(null);
    const [drag, setDrag] = React.useState(false);
    const [touched, setTouched] = React.useState(false);
    const inputRef = React.useRef(null);
    const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
    // Phone is optional — name, valid email and the spec remain required.
    const [checking, setChecking] = React.useState(false);
    const [emailErr, setEmailErr] = React.useState('');
    const wa = normWhatsApp(form.phone);
    const valid = form.name.trim() && emailShapeOk(form.email) && wa && form.spec.trim();
    const submit = async (ev) => {
      const btnEl = ev && ev.currentTarget;
      setTouched(true);
      if (!valid) { if (window.KG_shake) window.KG_shake(btnEl); ToastStore.push('Add your name, a real email address, your WhatsApp number and the part spec.', { title: 'Check the form', icon: 'doc', tone: 'error' }); return; }
      const typo = emailTypo(form.email);
      if (typo) { setEmailErr(`Did you mean ${typo}?`); setForm((f) => ({ ...f, email: typo })); ToastStore.push(`We corrected your email to ${typo}. Check it and press Send again.`, { title: 'Check your email', icon: 'doc', tone: 'warn' }); return; }
      setChecking(true);
      const chk = await checkEmailServer(form.email.trim());
      setChecking(false);
      if (!chk.ok) { setEmailErr(chk.reason || 'This email address cannot receive mail.'); ToastStore.push((chk.reason || 'This email address cannot receive mail.') + ' Please use an email you can open.', { title: 'Email not reachable', icon: 'doc', tone: 'error' }); return; }
      setEmailErr('');
      const name = form.name.trim();
      const email = form.email.trim();
      const phone = wa;
      const message = form.spec.trim();
      const att = file ? await readAttachment(file) : null;
      // Persist to pps_inquiries (shared with the admin Inquiries view).
      let rec = null;
      try {
        const list = JSON.parse(localStorage.getItem('pps_inquiries') || '[]');
        let max = 213;
        list.forEach((q) => { const m = /INQ-(\d+)/.exec(q.id || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); });
        rec = {
          id: '#INQ-' + (max + 1),
          clientName: name, email, phone,
          date: new Date().toISOString().slice(0, 10),
          subject: svc ? ('Service inquiry — ' + svc) : 'Source a rare part',
          message: (file && !att ? '[Attachment: ' + file.name + '] ' : '') + message,
          attachments: att ? [att] : [],
          thread: [],
          status: 'New',
        };
        // v33: not signed in → give this browser a private key so it can read our replies.
        // v41: always link the inquiry to this browser (signed in or not), so the
        // Messages icon here shows our replies even if the account email differs.
        if (guestKey(true)) rec._g = 1;
        list.unshift(rec);
        try { localStorage.setItem('pps_inquiries', JSON.stringify(list)); }
        catch (qe) {
          if (!att) throw qe;
          // Storage full: keep the inquiry, drop the file body and note its name.
          rec.attachments = []; rec.message = '[Attachment: ' + file.name + '] ' + message;
          localStorage.setItem('pps_inquiries', JSON.stringify(list));
          ToastStore.push('Your inquiry was sent, but the file was too large to store. Please email it to kavogrid@gmail.com.', { title: 'File not attached', icon: 'doc', tone: 'warn' });
        }
        InqStore.emit();
      } catch (e) { console.warn('[PPS] Could not save inquiry locally.', e); }
      // Notify the admin inbox (non-blocking — never interrupts the user flow).
      notifyAdmin(EMAILJS_INQUIRY_TEMPLATE_ID, {
        subject: rec ? rec.subject : 'Source a rare part',
        client_name: name, client_email: email, client_phone: phone || '—',
        message, inquiry_id: rec ? rec.id : '',
      });
      try { sessionStorage.removeItem(DRAFT); } catch (e) {}
      ModalStore.close();
      ToastStore.push(`Thanks ${name.split(' ')[0]} — our team usually replies within 24 hours on WhatsApp (${phone}) and by email (${email}). Replies also appear under the Messages icon at the top of this page.`, { title: 'Inquiry sent', icon: 'check', tone: 'ok' });
    };
    const fld = { width: '100%', border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '12px 14px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff', boxSizing: 'border-box' };
    const lbl = { fontSize: 13, fontWeight: 800, color: T.ink, marginBottom: 7, display: 'block' };
    const err = (cond) => (touched && cond ? { borderColor: T.red } : null);
    return (
      <Overlay width={560} onClose={() => ModalStore.close()}>
        <ModalHead title={svc || 'Source a rare part'} sub={svc ? `Tell us what you need — our desk replies within 24h` : "Obsolete, hard-to-find or bulk — we'll quote within 24h"} onClose={() => ModalStore.close()} />
        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '20px 22px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div><label style={lbl}>Your name</label><input value={form.name} onChange={set('name')} placeholder="Jane Okello" style={{ ...fld, ...err(!form.name.trim()) }} />{touched && !form.name.trim() && <div style={{ fontSize: 12, fontWeight: 700, color: T.red, marginTop: 5 }}>Type your name so we know who to reply to.</div>}</div>
            <div><label style={lbl}>Email <span style={{ color: T.sub, fontWeight: 600 }}>(we send our reply here)</span></label><input type="email" value={form.email} onChange={(e) => { setEmailErr(''); set('email')(e); }} placeholder="jane@company.co.ug" style={{ ...fld, ...((touched && !emailShapeOk(form.email)) || emailErr ? { borderColor: T.red } : null) }} />
              {(emailErr || (touched && !emailShapeOk(form.email))) && <div style={{ fontSize: 12, fontWeight: 700, color: T.red, marginTop: 5 }}>{emailErr || 'Enter a real email address you can open.'}</div>}</div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>WhatsApp number <span style={{ color: T.sub, fontWeight: 600 }}>(we also reply on WhatsApp)</span></label>
            <input type="tel" value={form.phone} onChange={set('phone')} placeholder="07XX XXX XXX or +256 7XX XXX XXX" style={{ ...fld, ...err(!wa) }} />
            {touched && !wa
              ? <div style={{ fontSize: 12, fontWeight: 700, color: T.red, marginTop: 5 }}>Enter a WhatsApp number, e.g. 0772 123 456 or +256 772 123 456.</div>
              : wa ? <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, marginTop: 5 }}>We'll message you on WhatsApp at {wa}.</div> : null}
          </div>
          <div style={{ marginBottom: 14 }}>
            <label style={lbl}>Part description / specs</label>
            <textarea value={form.spec} onChange={set('spec')} rows={4} placeholder="Part number, ratings, brand, quantity — or describe what it does." style={{ ...fld, resize: 'vertical', lineHeight: 1.5, ...err(!form.spec.trim()) }} />
            {touched && !form.spec.trim() && <div style={{ fontSize: 12, fontWeight: 700, color: T.red, marginTop: 5 }}>Describe the part: a part number, rating or what it does is enough.</div>}
          </div>
          <label style={lbl}>Datasheet or photo <span style={{ color: T.sub, fontWeight: 600 }}>(optional)</span></label>
          <div onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (inqFileOk(f)) setFile(f); }}
            style={{ border: `1.5px dashed ${drag ? T.blue : T.line}`, background: drag ? T.chip : T.surface, borderRadius: 12, padding: '18px', textAlign: 'center', cursor: 'pointer' }}>
            <input ref={inputRef} type="file" hidden accept={INQ_ACCEPT} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (inqFileOk(f)) setFile(f); }} />
            {file ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
                <Icon name="doc" size={20} color={T.blue} />
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.ink, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file.name}</span>
                <button onClick={(e) => { e.stopPropagation(); setFile(null); }} style={{ border: 'none', background: 'none', color: T.sub, cursor: 'pointer', display: 'flex' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
              </div>
            ) : (
              <div style={{ color: T.sub }}>
                <Icon name="download" size={22} color={T.sub} style={{ margin: '0 auto 6px' }} />
                <div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink }}>Drop a file or click to upload</div>
                <div style={{ fontSize: 12, marginTop: 2 }}>PDF, Word, Excel, JPG or PNG · up to 2 MB</div>
              </div>
            )}
          </div>
        </div>
        <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '16px 22px', display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
          <button onClick={() => ModalStore.close()} style={{ border: `1.5px solid ${T.line}`, background: '#fff', color: T.ink, padding: '12px 20px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Cancel</button>
          <button onClick={checking ? undefined : submit} style={{ border: 'none', background: T.amber, color: T.amberInk, padding: '12px 22px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: checking ? 'default' : 'pointer', opacity: checking ? 0.7 : 1, fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 8 }}>{checking ? 'Checking email…' : 'Send inquiry'} <Icon name="arrowRight" size={16} color={T.amberInk} /></button>
        </div>
      </Overlay>
    );
  }

  // ── Login / Signup modal ──
  const SocialMark = ({ kind }) => {
    const c = { google: '#EA4335', instagram: '#E1306C', twitter: '#1DA1F2' }[kind];
    if (kind === 'google') return (
      <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.5 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2-1.9 3.3-4.7 3.3-7.9z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.7l3.1-3.1A11 11 0 0 0 2 7.1l3.7 2.8C6.6 7.3 9.1 5.4 12 5.4z"/></svg>
    );
    if (kind === 'instagram') return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill={c} stroke="none"/></svg>
    );
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill={c}><path d="M22 5.9c-.7.3-1.5.5-2.3.6a4 4 0 0 0 1.8-2.2c-.8.5-1.7.8-2.6 1a4 4 0 0 0-6.9 3.7A11.4 11.4 0 0 1 3.8 4.7a4 4 0 0 0 1.2 5.4c-.6 0-1.2-.2-1.8-.5a4 4 0 0 0 3.2 4c-.5.1-1.1.2-1.7.1a4 4 0 0 0 3.7 2.8A8 8 0 0 1 2 18.3a11.3 11.3 0 0 0 6.1 1.8c7.4 0 11.4-6.1 11.4-11.4v-.5c.8-.6 1.5-1.3 2-2.1z"/></svg>
    );
  };

  function LoginModal() {
    const auth = useAuth();
    const loggedIn = auth.isLoggedIn();
    const user = auth.get();
    const inbox = useInquiryInbox();
    const [tab, setTab] = React.useState('login');
    const tabRef = React.useRef(null);
    const [show, setShow] = React.useState({});
    const [touched, setTouched] = React.useState(false);
    const [login, setLogin] = React.useState({ id: '', pw: '', remember: true });
    const [signup, setSignup] = React.useState({ first: '', last: '', email: '', phone: '', address: '', pw: '', confirm: '', agree: false });
    const toggle = (k) => setShow((s) => ({ ...s, [k]: !s[k] }));
    // v52: Google sign-in progress, and the "add your phone" step after it.
    const [gBusy, setGBusy] = React.useState(false);
    const [step, setStep] = React.useState(null);          // { fn, photo, isNew } while asking for a phone number
    const [pf, setPf] = React.useState({ phone: '', address: '', busy: false, tried: false });

    const fld = { width: '100%', border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '12px 14px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff', boxSizing: 'border-box' };
    const lbl = { fontSize: 13, fontWeight: 800, color: T.ink, marginBottom: 7, display: 'block' };
    const err = (cond) => (touched && cond ? { borderColor: T.red } : null);
    // NOTE: render this by CALLING it as a function (e.g. {PwField({...})}),
    // never as <PwField/>. Defined inside the component, a JSX element would get
    // a fresh component identity every render and React would remount the input
    // on each keystroke — which is what made password typing feel "stuck".
    const PwField = ({ k, value, onChange, placeholder, invalid }) => (
      <div style={{ position: 'relative' }}>
        <input type={show[k] ? 'text' : 'password'} value={value} onChange={onChange} placeholder={placeholder} maxLength={20} style={{ ...fld, paddingRight: 62, ...err(invalid) }} />
        <button type="button" onClick={() => toggle(k)} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: T.blue, fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: F, padding: '4px 6px' }}>{show[k] ? 'Hide' : 'Show'}</button>
      </div>
    );

    // ── Social login (Firebase) ──
    // window.ppsSocialSignIn(kind) lives in home.html; it returns a Promise<user>.
    // We funnel the returned profile through the existing AuthStore so the header,
    // checkout, and My Orders keep working unchanged — and mirror it to pps_user /
    // pps_clients so the admin can see anyone who signs up via social.
    const finishSocial = (u0, label) => {
      // v52 fix: Firebase's User object exposes name / email / photo as getters,
      // which are lost when the object is spread. Copy them into a plain object.
      const u = { uid: u0.uid || '', displayName: u0.displayName || '', email: u0.email || '', photoURL: u0.photoURL || '',
        __local: !!u0.__local, __isNew: !!u0.__isNew };
      const name = (u.displayName || '').trim();
      const parts = name ? name.split(/\s+/) : [];
      const email = u.email || '';
      if (!u.__local) {
        let idTok = Promise.resolve('');
        try { const cu = window.firebase && window.firebase.auth && window.firebase.auth().currentUser; if (cu) idTok = cu.getIdToken(); } catch (e) {}
        idTok.catch(() => '').then((idToken) => authApi('social', { email, idToken, firstName: parts[0] || '', lastName: parts.slice(1).join(' '), provider: label, mode: 'continue' })).then((res) => {
          setGBusy(false);
          if (!res) { finishSocial({ ...u, __local: true }, label); return; }
          if (res.offline) { ToastStore.push("Can't connect right now. Check your internet and try again.", { title: 'No connection', icon: 'user', tone: 'error' }); return; }
          const d = res.data || {};
          if (d.client) {
            const c = ClientStore.put(d.client);
            const full = [c.firstName, c.lastName].filter(Boolean).join(' ') || c.name || u.displayName;
            finishSocial({ ...u, displayName: full, email: c.email || u.email, photoURL: c.photoURL || u.photoURL, __local: true, __isNew: !!d.isNew }, label);
            return;
          }
          if (d.code === 'social_disabled' || d.code === 'verify_failed') {
            ToastStore.push('Social sign-in is not available right now. Please sign in with your email and password.', { title: 'Use email sign-in', icon: 'user', tone: 'warn' });
            try { if (window.firebase && window.firebase.auth) window.firebase.auth().signOut(); } catch (e) {}
            return;
          }
          if (d.code === 'no_account') {
            ToastStore.push('No account found. Please sign up first with this email or use a different method.', { title: 'No account', icon: 'user', tone: 'error' });
            try { if (window.firebase && window.firebase.auth) window.firebase.auth().signOut(); } catch (e) {}
            setTab('signup'); setTouched(false);
            if (email) setSignup((s) => ({ ...s, email }));
            return;
          }
          ToastStore.push('Sign-in failed. Please try again.', { title: 'Sign-in failed', icon: 'user', tone: 'error' });
        });
        return;
      }
      if (!email) { setGBusy(false); ToastStore.push('Google did not share an email address. Please try again, or use your email and password.', { title: 'Sign-in failed', icon: 'user', tone: 'error' }); return; }
      const existing = ClientStore.findByEmail(email);

      // Login enforcement: on the Log In tab, reject any social user who has
      // not previously signed up (manual or social). Sign them back out of
      // Firebase so no session leaks through.
      // Sign Up tab (or already-known user): create the client on first social
      // sign-up, then log in.
      let client = existing;
      if (!client) {
        const firstName = parts[0] || (email ? email.split('@')[0] : label);
        const lastName = parts.slice(1).join(' ');
        client = ClientStore.add({ firstName, lastName, email, password: null, socialProvider: label });
      }
      const firstName = client.firstName || (client.name || '').split(' ')[0];
      const lastName = client.lastName || (client.name || '').split(' ').slice(1).join(' ');
      try { localStorage.setItem('pps_user', JSON.stringify({ firstName, lastName, email, photoURL: u.photoURL || '', uid: u.uid || client.id, provider: label })); } catch (e) {}
      auth.login({ userId: client.id, firstName, lastName, email, photoURL: u.photoURL || client.photoURL || '' });
      setGBusy(false);
      // Google shares name, email and photo, but not a phone number. Ask once so
      // the KAVO team can call or WhatsApp about orders and deliveries.
      ModalStore.close();
      ToastStore.push(u.__isNew ? `Your account is ready, ${firstName}.` : `Welcome back, ${firstName}!`, { title: (u.__isNew ? 'Signed up with ' : 'Signed in with ') + label, icon: 'check', tone: 'ok' });
    };
    const savePhone = () => {
      const digits = pf.phone.replace(/\D/g, '');
      setPf((s) => ({ ...s, tried: true }));
      if (digits.length < 9) { ToastStore.push('Enter a valid phone number, e.g. 0772 123 456.', { title: 'Check the number', icon: 'user', tone: 'error' }); return; }
      setPf((s) => ({ ...s, busy: true }));
      let tok = ''; try { tok = localStorage.getItem('pps_client_token') || ''; } catch (e) {}
      const local = () => { const me = ClientStore.findByEmail(user && user.email); if (me) ClientStore.put({ ...me, phone: pf.phone.trim(), address: pf.address.trim() || me.address || '' }); };
      fetch('/api/auth/profile', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-token': tok }, body: JSON.stringify({ phone: pf.phone.trim(), address: pf.address.trim() }) })
        .then((r) => r.json()).then((d) => { if (d && d.client) ClientStore.put(d.client); else local(); }, local)
        .then(() => { const fn = step && step.fn; setStep(null); ModalStore.close(); ToastStore.push(`Thanks${fn ? ', ' + fn : ''}. We'll use this number for your orders.`, { title: 'Phone number saved', icon: 'check', tone: 'ok' }); });
    };
    const social = (kind, label) => () => {
      if (gBusy) return;
      if (!window.ppsSocialSignIn) { ToastStore.push('Sign-in failed. Please try again.', { title: 'Sign-in failed', icon: 'user', tone: 'error' }); return; }
      // Google blocks sign-in inside the Facebook / Instagram / TikTok in-app browsers.
      const inApp = window.KG_inAppBrowser && window.KG_inAppBrowser();
      if (inApp) {
        if (/Android/i.test(navigator.userAgent)) { location.href = 'intent://' + location.host + location.pathname + location.search + '#Intent;scheme=https;package=com.android.chrome;end'; return; }
        ToastStore.push('Google sign-in does not work inside the ' + inApp + ' app. Tap ••• and choose "Open in browser" (Safari), then sign in. Or use your email and password.', { title: 'Open in your browser', icon: 'user', tone: 'warn' });
        return;
      }
      setGBusy(true);
      window.ppsSocialSignIn(kind).then((u) => { if (u) finishSocial(u, label); }).catch((err) => {
        setGBusy(false);
        const code = (err && err.code) || '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
          ToastStore.push('Sign-in was cancelled.', { title: 'Cancelled', icon: 'user', tone: 'warn' });
        } else if (code === 'auth/network-request-failed') {
          ToastStore.push("Can't reach Google right now. Check your internet and try again.", { title: 'No connection', icon: 'user', tone: 'error' });
        } else if (code === 'pps/redirecting') {
          // the page is moving to Google; nothing to show
        } else {
          ToastStore.push('Google sign-in did not finish. Please try again, or use your email and password.', { title: 'Sign-in failed', icon: 'user', tone: 'error' });
        }
      });
    };
    // Coming back from a full-page Google sign-in (used when a popup is blocked).
    React.useEffect(() => {
      const take = () => { const u = window.__kgPendingSocial; if (!u) return; window.__kgPendingSocial = null; setGBusy(true); finishSocial(u, 'Google'); };
      take(); window.addEventListener('kg-social-result', take);
      return () => window.removeEventListener('kg-social-result', take);
    }, []);

    const busyRef = React.useRef(false);
    const signedIn = (client, msg, title) => {
      const fn = client.firstName || (client.name || '').split(' ')[0];
      const ln = client.lastName || (client.name || '').split(' ').slice(1).join(' ');
      auth.login({ userId: client.id, firstName: fn, lastName: ln, email: client.email });
      ModalStore.close();
      ToastStore.push(msg.replace('{fn}', fn), { title, icon: 'check', tone: 'ok' });
    };
    const doLogin = (local) => {
      setTouched(true);
      if (!login.id.trim() || !login.pw.trim()) { ToastStore.push('Enter your username/email and password.', { title: 'Check the form', icon: 'user', tone: 'error' }); return; }
      const id = login.id.trim();
      if (local !== true) {
        if (busyRef.current) return; busyRef.current = true;
        authApi('login', { id, password: login.pw }).then((res) => {
          busyRef.current = false;
          if (!res) { doLogin(true); return; }
          if (res.offline) { ToastStore.push("Can't connect right now. Check your internet and try again.", { title: 'No connection', icon: 'user', tone: 'error' }); return; }
          const d = res.data || {};
          if (d.client) { signedIn(ClientStore.put(d.client), 'Welcome back, {fn}!', 'Signed in'); return; }
          if (d.code === 'no_account') {
            ToastStore.push('Account not found. Please sign up first.', { title: 'No account', icon: 'user', tone: 'error' });
            setTab('signup'); setTouched(false);
            if (id.includes('@')) setSignup((s) => ({ ...s, email: id }));
            return;
          }
          if (d.code === 'wrong_password') { ToastStore.push('Incorrect password. ' + (d.left > 0 ? d.left + ' attempt' + (d.left === 1 ? '' : 's') + ' left before a 15-minute lock.' : 'Please try again.'), { title: 'Wrong password', icon: 'user', tone: 'error' }); return; }
          if (d.code === 'locked') { ToastStore.push('Too many wrong passwords. Try again in ' + (d.retryIn || 15) + ' minute' + (d.retryIn === 1 ? '' : 's') + ', or contact KAVO.', { title: 'Account locked', icon: 'user', tone: 'error' }); return; }
          if (d.code === 'social') { ToastStore.push('This account uses ' + (d.provider || 'social') + ' sign-in. Continue with ' + (d.provider || 'Google') + '.', { title: 'Use social login', icon: 'user', tone: 'warn' }); return; }
          if (d.code === 'use_email') { ToastStore.push('More than one account has this name. Please log in with your email.', { title: 'Use your email', icon: 'user', tone: 'warn' }); return; }
          if (d.code === 'no_password') { ToastStore.push('This account has no password yet. Please contact KAVO to reset it.', { title: 'Password needed', icon: 'user', tone: 'warn' }); return; }
          ToastStore.push('Sign-in failed. Please try again.', { title: 'Sign-in failed', icon: 'user', tone: 'error' });
        });
        return;
      }
      // Only registered clients (in pps_clients) may log in. Match by email,
      // falling back to full name as the identifier.
      const client = ClientStore.findByEmail(id) || ClientStore.read().find((c) => c.name && c.name.toLowerCase() === id.toLowerCase());
      if (!client) {
        ToastStore.push('Account not found. Please sign up first.', { title: 'No account', icon: 'user', tone: 'error' });
        setTab('signup'); setTouched(false);
        if (id.includes('@')) setSignup((s) => ({ ...s, email: id }));
        return;
      }
      // Social-only accounts have no password — send them to their provider.
      if (client.password == null) {
        ToastStore.push('This account uses Google sign-in. Continue with Google.', { title: 'Use social login', icon: 'user', tone: 'warn' });
        return;
      }
      if (client.password !== login.pw) {
        ToastStore.push('Incorrect password. Please try again.', { title: 'Wrong password', icon: 'user', tone: 'error' });
        return;
      }
      const fn = client.firstName || (client.name || '').split(' ')[0];
      const ln = client.lastName || (client.name || '').split(' ').slice(1).join(' ');
      auth.login({ userId: client.id, firstName: fn, lastName: ln, email: client.email });
      ModalStore.close();
      ToastStore.push(`Welcome back, ${fn}!`, { title: 'Signed in', icon: 'check', tone: 'ok' });
    };
    const doSignup = (local) => {
      setTouched(true);
      const okEmail = /.+@.+\..+/.test(signup.email);
      if (!signup.first.trim() || !signup.last.trim() || !okEmail || !signup.phone.trim() || !signup.address.trim() || !signup.pw.trim() || signup.pw !== signup.confirm || !signup.agree) {
        ToastStore.push(signup.pw && signup.pw !== signup.confirm ? "Passwords don't match." : 'Complete all fields and accept the policy.', { title: 'Check the form', icon: 'user', tone: 'error' }); return;
      }
      const email = signup.email.trim();
      if (local !== true) {
        if (busyRef.current) return; busyRef.current = true;
        authApi('signup', { firstName: signup.first.trim(), lastName: signup.last.trim(), email, phone: signup.phone.trim(), address: signup.address.trim(), password: signup.pw }).then((res) => {
          busyRef.current = false;
          if (!res) { doSignup(true); return; }
          if (res.offline) { ToastStore.push("Can't connect right now. Check your internet and try again.", { title: 'No connection', icon: 'user', tone: 'error' }); return; }
          const d = res.data || {};
          if (d.client) { signedIn(ClientStore.put(d.client), 'Account created! Welcome, {fn}!', 'Account created'); return; }
          if (d.code === 'exists') {
            ToastStore.push('An account with this email already exists. Please log in.', { title: 'Already registered', icon: 'user', tone: 'warn' });
            setTab('login'); setTouched(false);
            setLogin((s) => ({ ...s, id: email }));
            return;
          }
          if (d.code === 'weak_password') { ToastStore.push('Use a password of at least 4 characters.', { title: 'Check the form', icon: 'user', tone: 'error' }); return; }
          if (d.code === 'bad_email') { ToastStore.push('Enter a valid email address.', { title: 'Check the form', icon: 'user', tone: 'error' }); return; }
          ToastStore.push('Sign-up failed. Please try again.', { title: 'Sign-up failed', icon: 'user', tone: 'error' });
        });
        return;
      }
      // Edge case: don't let the same email register twice.
      if (ClientStore.findByEmail(email)) {
        ToastStore.push('An account with this email already exists. Please log in.', { title: 'Already registered', icon: 'user', tone: 'warn' });
        setTab('login'); setTouched(false);
        setLogin((s) => ({ ...s, id: email }));
        return;
      }
      const fn = signup.first.trim();
      const ln = signup.last.trim();
      const client = ClientStore.add({ firstName: fn, lastName: ln, email, phone: signup.phone.trim(), address: signup.address.trim(), password: signup.pw, socialProvider: null });
      auth.login({ userId: client.id, firstName: fn, lastName: ln, email });
      ModalStore.close();
      ToastStore.push(`Account created! Welcome, ${fn}!`, { title: 'Account created', icon: 'check', tone: 'ok' });
    };

    const TabBtn = ({ id, children }) => {
      const on = tab === id;
      return <button data-on={on ? '1' : '0'} onClick={() => { setTab(id); setTouched(false); }} style={{ flex: 1, border: 'none', background: 'none', cursor: 'pointer', fontFamily: F, fontSize: 15, fontWeight: 800, color: on ? T.blue : T.sub, padding: '14px 0', transition: 'color .2s' }}>{children}</button>;
    };

    return (
      <Overlay width={440} onClose={() => ModalStore.close()}>
        <ModalHead title={step ? (step.isNew ? 'One last step' : 'Add your phone number') : loggedIn ? 'Your account' : 'Welcome'} sub={step ? 'So we can confirm your orders' : loggedIn ? user.email || 'Signed in' : 'Sign in or create an account'} onClose={() => { setStep(null); ModalStore.close(); }} />
        {step ? (
          <div style={{ padding: '24px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16, border: `1px solid ${T.line}`, borderRadius: 13, background: T.surface, marginBottom: 18 }}>
              <div style={{ width: 48, height: 48, borderRadius: 999, background: T.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, fontWeight: 800, flexShrink: 0, overflow: 'hidden' }}>{step.photo ? <img src={step.photo} alt="" referrerPolicy="no-referrer" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (step.fn || 'U').charAt(0).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{step.isNew ? `Welcome to KAVO Grid, ${step.fn}` : `Welcome back, ${step.fn}`}</div>
                <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><SocialMark kind="google" /> {step.isNew ? 'Account created with Google' : 'Signed in with Google'}</div>
              </div>
            </div>
            <label style={lbl}>Phone / WhatsApp number</label>
            <input type="tel" inputMode="tel" autoComplete="tel" autoFocus value={pf.phone} onChange={(e) => setPf((s) => ({ ...s, phone: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') savePhone(); }} placeholder="0772 123 456" style={{ ...fld, ...(pf.tried && pf.phone.replace(/\D/g, '').length < 9 ? { borderColor: T.red } : null) }} />
            <label style={{ ...lbl, marginTop: 14 }}>Delivery address <span style={{ fontWeight: 600, color: T.sub }}>(optional)</span></label>
            <input autoComplete="street-address" value={pf.address} onChange={(e) => setPf((s) => ({ ...s, address: e.target.value }))} placeholder="Plot / street, area, town" style={fld} />
            <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, margin: '10px 0 18px' }}>We only use this to confirm orders and arrange delivery.</div>
            <button onClick={savePhone} disabled={pf.busy} style={{ width: '100%', border: 'none', background: T.blue, color: '#fff', padding: 13, borderRadius: 11, fontSize: 14.5, fontWeight: 800, cursor: pf.busy ? 'default' : 'pointer', fontFamily: F, opacity: pf.busy ? 0.7 : 1, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>{pf.busy ? 'Saving…' : 'Save and continue'}</button>
            <button onClick={() => { const fn = step.fn; setStep(null); ModalStore.close(); ToastStore.push(`Welcome, ${fn}!`, { title: 'Signed in with Google', icon: 'check', tone: 'ok' }); }} style={{ width: '100%', border: 'none', background: 'none', color: T.sub, padding: 12, fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: F, marginTop: 4 }}>Skip for now</button>
          </div>
        ) : loggedIn ? (
          <div style={{ padding: '26px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px', border: `1px solid ${T.line}`, borderRadius: 13, background: T.surface, marginBottom: 18 }}>
              <div style={{ width: 48, height: 48, borderRadius: 999, background: T.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, fontWeight: 800, flexShrink: 0, overflow: 'hidden' }}>{user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.replaceWith(document.createTextNode((user.firstName || 'U').charAt(0).toUpperCase())); }} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (user.firstName || 'U').charAt(0).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{[user.firstName, user.lastName].filter(Boolean).join(' ') || user.firstName}</div>
                {user.email && <div style={{ fontSize: 13, color: T.sub, fontWeight: 600 }}>{user.email}</div>}
              </div>
            </div>
            <button onClick={() => { ModalStore.open('myOrders'); }}
              style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none', background: T.blue, color: '#fff', padding: '13px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, marginBottom: 10, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>
              <Icon name="box" size={17} color="#fff" stroke={2} /> My Orders &amp; Receipts</button>
            <button onClick={() => { ModalStore.open('myInquiries'); }}
              style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: `1.5px solid ${T.blue}`, background: '#fff', color: T.blue, padding: '12px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, marginBottom: 10 }}>
              <Icon name="doc" size={17} color={T.blue} stroke={2} /> My Inquiries &amp; Replies
              {inbox.unread > 0 && <span style={{ minWidth: 20, height: 20, borderRadius: 999, background: T.red, color: '#fff', fontSize: 11, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px' }}>{inbox.unread}</span>}</button>
            <button onClick={() => { const fn = user.firstName; auth.logout(); ModalStore.close(); ToastStore.push(`You've been signed out${fn ? ', ' + fn : ''}.`, { title: 'Signed out', icon: 'check', tone: 'warn' }); }}
              style={{ width: '100%', border: `1.5px solid ${T.line}`, background: '#fff', color: T.ink, padding: '13px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Log out</button>
          </div>
        ) : (
          <React.Fragment>
            <div ref={tabRef} style={{ position: 'relative', display: 'flex', borderBottom: `1px solid ${T.line}` }}>
              <window.KG_GlideBg box={tabRef} dep={tab} variant="underline" />
              <TabBtn id="login">Log In</TabBtn>
              <TabBtn id="signup">Sign Up</TabBtn>
            </div>
            <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '20px 22px' }}>
              {tab === 'login' ? (
                <React.Fragment>
                  <div style={{ marginBottom: 14 }}><label style={lbl}>Username or Email</label><input value={login.id} onChange={(e) => setLogin((s) => ({ ...s, id: e.target.value }))} placeholder="jane@company.co.ug" style={{ ...fld, ...err(!login.id.trim()) }} /></div>
                  <div style={{ marginBottom: 12 }}><label style={lbl}>Password</label>{PwField({ k: 'login', value: login.pw, onChange: (e) => setLogin((s) => ({ ...s, pw: e.target.value })), placeholder: 'Enter your password', invalid: !login.pw.trim() })}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: T.ink, cursor: 'pointer' }}>
                      <input type="checkbox" checked={login.remember} onChange={(e) => setLogin((s) => ({ ...s, remember: e.target.checked }))} style={{ width: 16, height: 16, accentColor: T.blue, cursor: 'pointer' }} /> Remember me</label>
                    <span style={{ fontSize: 13, fontWeight: 700, color: T.blue, cursor: 'pointer' }}>Forgot Password?</span>
                  </div>
                  <button onClick={doLogin} style={{ width: '100%', border: 'none', background: T.blue, color: '#fff', padding: '13px', borderRadius: 11, fontSize: 14.5, fontWeight: 800, cursor: 'pointer', fontFamily: F, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>Login</button>
                </React.Fragment>
              ) : (
                <React.Fragment>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <div><label style={lbl}>First Name</label><input value={signup.first} onChange={(e) => setSignup((s) => ({ ...s, first: e.target.value }))} placeholder="" style={{ ...fld, ...err(!signup.first.trim()) }} /></div>
                    <div><label style={lbl}>Last Name</label><input value={signup.last} onChange={(e) => setSignup((s) => ({ ...s, last: e.target.value }))} placeholder="" style={{ ...fld, ...err(!signup.last.trim()) }} /></div>
                  </div>
                  <div style={{ marginBottom: 14 }}><label style={lbl}>Email</label><input type="email" value={signup.email} onChange={(e) => setSignup((s) => ({ ...s, email: e.target.value }))} placeholder="jane@company.co.ug" style={{ ...fld, ...err(!/.+@.+\..+/.test(signup.email)) }} /></div>
                  <div style={{ marginBottom: 14 }}><label style={lbl}>Phone Number</label><input type="tel" value={signup.phone} onChange={(e) => setSignup((s) => ({ ...s, phone: e.target.value }))} placeholder="+256 700 000 000" style={{ ...fld, ...err(!signup.phone.trim()) }} /></div>
                  <div style={{ marginBottom: 14 }}><label style={lbl}>Address</label><input type="text" value={signup.address} onChange={(e) => setSignup((s) => ({ ...s, address: e.target.value }))} placeholder="Street, City, Country" style={{ ...fld, ...err(!signup.address.trim()) }} /></div>
                  <div style={{ marginBottom: 14 }}><label style={lbl}>Password</label>{PwField({ k: 'su1', value: signup.pw, onChange: (e) => setSignup((s) => ({ ...s, pw: e.target.value })), placeholder: 'At least 6 characters', invalid: !signup.pw.trim() })}</div>
                  <div style={{ marginBottom: 16 }}><label style={lbl}>Confirm Password</label>{PwField({ k: 'su2', value: signup.confirm, onChange: (e) => setSignup((s) => ({ ...s, confirm: e.target.value })), placeholder: 'Re-enter password', invalid: !signup.confirm.trim() || signup.confirm !== signup.pw })}</div>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 13, fontWeight: 600, color: T.ink, cursor: 'pointer', marginBottom: 18, lineHeight: 1.4 }}>
                    <input type="checkbox" checked={signup.agree} onChange={(e) => setSignup((s) => ({ ...s, agree: e.target.checked }))} style={{ width: 16, height: 16, accentColor: T.blue, cursor: 'pointer', marginTop: 1, flexShrink: 0 }} />
                    <span>I agree with the <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); ModalStore.open('terms'); }} style={{ color: T.blue, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 2 }}>privacy &amp; policy</span></span></label>
                  <button onClick={doSignup} style={{ width: '100%', border: 'none', background: T.blue, color: '#fff', padding: '13px', borderRadius: 11, fontSize: 14.5, fontWeight: 800, cursor: 'pointer', fontFamily: F, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>Sign up</button>
                </React.Fragment>
              )}

              {SOCIAL_ON && <React.Fragment><div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '20px 0 16px' }}>
                <div style={{ flex: 1, height: 1, background: T.line }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub }}>{tab === 'login' ? 'Or sign in with' : 'Or sign up with'}</span>
                <div style={{ flex: 1, height: 1, background: T.line }} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {[['Google', 'google'], ['Instagram', 'instagram'], ['Twitter', 'twitter']].filter(([, kind]) => (window.PPS_SOCIAL_PROVIDERS || ['google']).includes(kind)).map(([label, kind], i, arr) => (
                  <button key={kind} onClick={social(kind, label)} title={label}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: `1.5px solid ${T.line}`, background: '#fff', borderRadius: 11, padding: '11px 0', cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 700, color: T.ink }}>
                    <SocialMark kind={kind} />{arr.length === 1 && <span>{gBusy && kind === 'google' ? 'Connecting to Google…' : `Continue with ${label}`}</span>}</button>
                ))}
              </div></React.Fragment>}

              <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 600, color: T.sub, marginTop: 20 }}>
                {tab === 'login' ? (
                  <span>Don't have an account? <span onClick={() => { setTab('signup'); setTouched(false); }} style={{ color: T.blue, fontWeight: 800, cursor: 'pointer' }}>Sign up</span></span>
                ) : (
                  <span>Already have an account? <span onClick={() => { setTab('login'); setTouched(false); }} style={{ color: T.blue, fontWeight: 800, cursor: 'pointer' }}>Sign in</span></span>
                )}
              </div>
            </div>
          </React.Fragment>
        )}
      </Overlay>
    );
  }

  // ── Product details modal ──
  function BuyNowBtn({ p }) {
    const onClick = (e) => {
      e.stopPropagation();
      if (!CartStore.has(p.id)) CartStore.add(p.id);
      ModalStore.open('cart');
    };
    return (
      <button onClick={onClick} data-magnet=""
        style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: `1.5px solid ${T.ink}`, cursor: 'pointer', fontFamily: F,
          padding: '13px 18px', borderRadius: 12, fontSize: 15, fontWeight: 800, background: T.ink, color: '#fff' }}>
        <Icon name="bolt" size={18} color="#fff" /> Buy Now
      </button>
    );
  }

  function AddToCartLg({ p }) {
    const cart = useCart();
    const inCart = cart.has(p.id);
    const onClick = (e) => { e.stopPropagation(); window.KG_pulse && window.KG_pulse(e.currentTarget); cart.add(p.id); ToastStore.push(p.name, { title: 'Added to cart', icon: 'cart', tone: 'ok' }); };
    return (
      <button onClick={onClick} data-magnet=""
        style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none', cursor: 'pointer', fontFamily: F,
          padding: '13px 18px', borderRadius: 12, fontSize: 15, fontWeight: 800, background: inCart ? '#E5F4EC' : T.blue, color: inCart ? T.green : '#fff', boxShadow: inCart ? 'none' : '0 4px 12px rgba(11,26,51,.14)' }}>
        <span key={inCart ? 'in' : 'add'} className={inCart ? 'kg-swap' : undefined} style={{ display: 'inline-flex' }}><Icon name={inCart ? 'check' : 'cart'} size={18} color={inCart ? T.green : '#fff'} stroke={inCart ? 2.4 : 2} /></span>
        {inCart ? `In Cart · ${cart.qtyOf(p.id)}` : 'Add to Cart'}
      </button>
    );
  }

  function FaqRow({ q, a, open, onToggle }) {
    return (
      <div style={{ borderBottom: `1px solid ${T.line}` }}>
        <button onClick={onToggle}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, textAlign: 'left', padding: '15px 2px' }}>
          <span style={{ flex: 1, fontSize: 14.5, fontWeight: 800, color: T.ink }}>{q}</span>
          <span style={{ width: 26, height: 26, borderRadius: 8, background: open ? T.blue : T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background .15s' }}>
            <Icon name={open ? 'minus' : 'plus'} size={15} color={open ? '#fff' : T.sub} stroke={2.4} />
          </span>
        </button>
        {open && <div style={{ fontSize: 13.5, color: T.sub, fontWeight: 600, lineHeight: 1.55, padding: '0 2px 16px', maxWidth: 760 }}>{a}</div>}
      </div>
    );
  }

  function RelatedCard({ id }) {
    const p = PRODUCTS.find((x) => x.id === id);
    if (!p) return null;
    return (
      <div data-product-id={p.id} onClick={() => ModalStore.open('productDetails', { id: p.id })}
        style={{ width: 200, flexShrink: 0, background: '#fff', border: `1px solid ${T.line}`, borderRadius: 13, overflow: 'hidden', display: 'flex', flexDirection: 'column', cursor: 'pointer' }}>
        <div style={{ height: 116, background: T.surface, borderBottom: `1px solid ${T.line}` }}><ProductShot alt={p.name} icon={p.icon} img={p.image} bg={T.surface} tint="#A6B4CC" /></div>
        <div style={{ padding: '11px 12px 13px', display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, letterSpacing: 0.3, textTransform: 'uppercase' }}>{p.brand || p.cat}</div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, lineHeight: 1.3, margin: '4px 0 8px', minHeight: 32 }}>{p.name}</div>
          <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <AnimatedPrice ugx={p.ugx} style={{ fontSize: 14.5, fontWeight: 800, color: T.ink }} />
            <AddBtn p={p} />
          </div>
        </div>
      </div>
    );
  }

  function ProductModal() {
    const data = ModalStore.getData() || {};
    const base = PRODUCTS.find((x) => x.id === data.id) || PRODUCTS[0];
    React.useEffect(() => { if (base && window.InterestStore) window.InterestStore.note({ p: base }); }, [base && base.id]);
    const p = productDetail(base);
    const off = p.was ? Math.round((1 - p.ugx / p.was) * 100) : 0;
    const [open, setOpen] = React.useState(0);
    // Photo gallery: admin can attach up to 5 photos (p.images); the first is
    // the main one. Falls back to the single p.image for older products.
    const gallery = (Array.isArray(p.images) && p.images.filter(Boolean).length ? p.images.filter(Boolean) : (p.image ? [p.image] : [])).slice(0, 5);
    const [shot, setShot] = React.useState(0);
    const cur = gallery[shot] || p.image;
    const step = (d) => setShot((s) => (s + d + gallery.length) % gallery.length);
    const arrow = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', width: 34, height: 34, borderRadius: 999, border: `1px solid ${T.line}`, background: 'rgba(255,255,255,.94)', color: T.ink, fontSize: 20, lineHeight: '30px', fontWeight: 700, cursor: 'pointer', padding: 0, fontFamily: F, boxShadow: '0 2px 8px rgba(11,26,51,.12)' };
    return (
      <Overlay width={1000} onClose={() => ModalStore.close()}>
        <ModalHead title="Product Details" sub={p.sku} onClose={() => ModalStore.close()} />
        <div style={{ flex: '1 1 auto', overflowY: 'auto', background: T.surface }}>
          {/* hero */}
          <div style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 24, padding: 24, background: '#fff', borderBottom: `1px solid ${T.line}` }}>
            <div className="kg-pd-gallery" style={{ display: 'flex', gap: 10, minWidth: 0 }}>
            {gallery.length > 1 && (
              <div className="kg-pd-thumbs" style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
                {gallery.map((g, i) => (
                  <button key={i} onClick={() => setShot(i)} aria-label={'Photo ' + (i + 1)}
                    style={{ width: 62, height: 62, padding: 0, borderRadius: 11, overflow: 'hidden', cursor: 'pointer', background: '#fff', border: `2px solid ${i === shot ? T.blue : T.line}`, opacity: i === shot ? 1 : 0.72, transition: 'opacity .15s, border-color .15s' }}>
                    <ProductShot alt={p.name} icon={p.icon} img={g} bg="#fff" tint="#A6B4CC" pad={6} />
                  </button>
                ))}
              </div>
            )}
            <div className="kg-pd-main" style={{ position: 'relative', flex: 1, minWidth: 0, borderRadius: 16, overflow: 'hidden', border: `1px solid ${T.line}`, background: '#fff', height: 360 }}>
              <div key={shot} style={{ position: 'absolute', inset: 0, animation: 'kgPdFade .28s ease-out' }}><ProductShot alt={p.name} icon={p.icon} img={cur} bg="#fff" tint="#A6B4CC" pad={60} /></div>
              {gallery.length > 1 && <React.Fragment>
                <button onClick={() => step(-1)} aria-label="Previous photo" style={{ ...arrow, left: 10 }}>‹</button>
                <button onClick={() => step(1)} aria-label="Next photo" style={{ ...arrow, right: 10 }}>›</button>
                <div style={{ position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', fontSize: 11.5, fontWeight: 800, color: T.ink, background: 'rgba(255,255,255,.92)', border: `1px solid ${T.line}`, padding: '3px 10px', borderRadius: 999, fontVariantNumeric: 'tabular-nums' }}>{shot + 1} / {gallery.length}</div>
              </React.Fragment>}
              {p.badge && <div style={{ position: 'absolute', top: 14, left: 14, background: p.badge === 'Best Seller' ? T.ink : p.badge === 'Deal' ? T.amber : T.blue, color: p.badge === 'Deal' ? T.amberInk : '#fff', fontSize: 11.5, fontWeight: 800, letterSpacing: 0.3, padding: '5px 11px', borderRadius: 999, textTransform: 'uppercase' }}>{p.badge}</div>}
              {off > 0 && <div style={{ position: 'absolute', bottom: 14, right: 14, background: T.red, color: '#fff', fontSize: 14, fontWeight: 800, padding: '5px 11px', borderRadius: 8 }}>−{off}%</div>}
            </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, letterSpacing: 0.5, textTransform: 'uppercase' }}>{p.brand || p.cat}</div>
              <div style={{ fontSize: 27, fontWeight: 800, color: T.ink, letterSpacing: -0.6, lineHeight: 1.15, margin: '6px 0 10px' }}>{p.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                {p.reviews.length > 0 && <React.Fragment><Stars value={p.rating} size={17} />
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.ink }}>{p.rating}</span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: T.sub }}>· {p.reviewsCount} reviews</span></React.Fragment>}
                <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>SKU <span className="kg-sku">{p.sku}</span></span>
                <span style={{ fontSize: 12.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, marginLeft: 4, ...(/out of stock/i.test(p.stock) ? { color: '#B42318', background: '#FDECEC' } : /only|low/i.test(p.stock) ? { color: '#9A5B00', background: '#FFF4E0' } : /order/i.test(p.stock) ? { color: T.blue, background: T.chip } : { color: T.green, background: '#E5F4EC' }) }}>{p.stock}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginBottom: 16 }}>
                <AnimatedPrice ugx={p.ugx} style={{ fontSize: 32, fontWeight: 800, color: T.ink }} />
                {p.priceOnRequest && <span style={{ fontSize: 13, fontWeight: 600, color: T.sub, paddingBottom: 4 }}>Ask us for today's price and availability</span>}
                {p.was && <AnimatedPrice ugx={p.was} style={{ fontSize: 17, fontWeight: 600, color: T.sub, textDecoration: 'line-through', paddingBottom: 4 }} />}
                {off > 0 && <span style={{ fontSize: 13, fontWeight: 800, color: T.red, background: '#FDECEC', padding: '5px 10px', borderRadius: 8, marginBottom: 3 }}>Save {off}%</span>}
              </div>
              <div style={{ fontSize: 14, color: T.sub, fontWeight: 600, lineHeight: 1.55, marginBottom: 18, maxWidth: '68ch', whiteSpace: 'pre-line', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.description}</div>
              {p.specList && p.specList.filter((s) => s.k).length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8, marginBottom: 18 }}>
                  {p.specList.filter((s) => s.k).slice(0, 4).map((s, i) => (
                    <div key={i} style={{ border: `1px solid ${T.line}`, borderRadius: 10, padding: '9px 12px', minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, letterSpacing: 0.5, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.k}</div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: T.ink, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.v}</div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
                {[['pin', 'Pay at our store'], ['truck', 'Pay on delivery'], ['shield', 'Advance payment']].map(([ic, label]) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: '9px 13px' }}>
                    <Icon name={ic} size={17} color={T.blue} stroke={1.8} />
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: T.ink }}>{label}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 'auto' }}>
                {base.priceOnRequest ? (
                  <React.Fragment>
                    <button onClick={() => askQuote(base)} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none', cursor: 'pointer', fontFamily: F, padding: '13px 18px', borderRadius: 12, fontSize: 15, fontWeight: 800, background: T.amber, color: T.amberInk }}>
                      <Icon name="doc" size={18} color={T.amberInk} /> Request a quote</button>
                    <a href={waAsk(base)} target="_blank" rel="noopener noreferrer" style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', fontFamily: F, padding: '13px 18px', borderRadius: 12, fontSize: 15, fontWeight: 800, background: '#25D366', color: '#fff' }}>
                      Ask on WhatsApp</a>
                  </React.Fragment>
                ) : (
                  <React.Fragment>
                    <AddToCartLg p={base} />
                    <BuyNowBtn p={base} />
                  </React.Fragment>
                )}
              </div>
            </div>
          </div>

          {/* description + specifications (from Admin → Products) */}
          <div className="kg-pd-specs" style={{ padding: '26px 24px 4px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: 24, alignItems: 'start' }}>
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, color: T.ink, letterSpacing: -0.4, marginBottom: 12 }}>Product Description</div>
              <div style={{ fontSize: 14, color: T.ink, fontWeight: 500, lineHeight: 1.7, maxWidth: '68ch', whiteSpace: 'pre-line', textWrap: 'pretty' }}>{p.description}</div>
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, color: T.ink, letterSpacing: -0.4, marginBottom: 12 }}>Specifications</div>
              <div style={{ border: `1px solid ${T.line}`, borderRadius: 13, overflow: 'hidden', background: '#fff' }}>
                {[{ k: 'Brand', v: p.brand }, { k: 'SKU', v: p.sku }, { k: 'Category', v: p.category || p.cat }].filter((r) => r.v)
                  .concat((p.specList || []).filter((s) => !/^(brand|sku|category)$/i.test(s.k)))
                  .map((r, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: r.k ? 'minmax(110px, 38%) minmax(0, 1fr)' : '1fr', background: i % 2 ? '#fff' : T.surface, borderTop: i ? `1px solid ${T.line}` : 'none' }}>
                      {r.k && <div style={{ padding: '11px 14px', fontSize: 13, fontWeight: 700, color: T.sub, borderRight: `1px solid ${T.line}` }}>{r.k}</div>}
                      <div style={{ padding: '11px 14px', fontSize: 13.5, fontWeight: 700, color: T.ink, wordBreak: 'break-word', fontVariantNumeric: 'tabular-nums' }}>{r.v}</div>
                    </div>
                  ))}
              </div>
              {!(p.specList || []).length && <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, marginTop: 8 }}>Full datasheet available on request — ask our sourcing desk.</div>}
            </div>
          </div>

          {/* reviews (real ones only) */}
          {p.reviews.length > 0 && <div style={{ padding: '24px 24px 8px' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: T.ink, letterSpacing: -0.4, marginBottom: 14 }}>Customer Reviews</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {p.reviews.map((r, i) => (
                <div key={i} style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 13, padding: '15px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 9 }}>
                    <div style={{ width: 38, height: 38, borderRadius: 999, background: T.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800, flexShrink: 0 }}>{r.author.charAt(0)}</div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>{r.author}</div>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: T.sub }}>{r.role}</div>
                    </div>
                    <div style={{ marginLeft: 'auto' }}><Stars value={r.rating} size={13} /></div>
                  </div>
                  <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, lineHeight: 1.5 }}>{r.comment}</div>
                </div>
              ))}
            </div>
          </div>}

          {/* faqs */}
          <div style={{ padding: '20px 24px 8px' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: T.ink, letterSpacing: -0.4, marginBottom: 6 }}>Frequently Asked Questions</div>
            <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 13, padding: '2px 16px' }}>
              {p.faqs.map((f, i) => <FaqRow key={i} q={f.q} a={f.a} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} />)}
            </div>
          </div>

          {/* related */}
          <div style={{ padding: '20px 24px 26px' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: T.ink, letterSpacing: -0.4, marginBottom: 14 }}>Related Products</div>
            <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 6 }}>
              {p.relatedIds.map((id) => <RelatedCard key={id} id={id} />)}
            </div>
          </div>
        </div>
      </Overlay>
    );
  }

  // ── Order tracking modal ──
  function OrderModal() {
    const o = SAMPLE_ORDER;
    const subtotal = o.items.reduce((s, it) => { const p = PRODUCTS.find((x) => x.id === it.id); return s + (p ? p.ugx * it.qty : 0); }, 0);
    const total = subtotal - o.discountUgx + o.delivery;
    const cell = { padding: '12px 14px', fontSize: 13, textAlign: 'left' };
    const th = { ...cell, fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, borderBottom: `1px solid ${T.line}`, background: T.surface };
    return (
      <Overlay width={820} onClose={() => ModalStore.close()}>
        <ModalHead title="Track Order" sub={`Order ${o.number}`} onClose={() => ModalStore.close()}>
          {o.status === 'Delivered' ? (
            <button onClick={() => window.printReceipt(window.receiptFromSample(o, AuthStore.get()))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: 'none', cursor: 'pointer', fontFamily: F, padding: '10px 15px', borderRadius: 10, fontSize: 13.5, fontWeight: 800, background: T.blue, color: '#fff', boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>
              <Icon name="download" size={16} color="#fff" stroke={2.2} /> Download Receipt
            </button>
          ) : (
            <span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub, background: T.surface, border: `1px solid ${T.line}`, padding: '8px 12px', borderRadius: 10 }}>Receipt available after delivery</span>
          )}
        </ModalHead>
        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 24, background: T.surface }}>
          {/* order details table */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden', marginBottom: 20 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, color: T.ink }}>
              <thead><tr>
                <th style={th}>Order Number</th><th style={th}>Order Placed</th><th style={th}>Order Delivered</th><th style={th}>No. of Items</th><th style={th}>Status</th>
              </tr></thead>
              <tbody><tr>
                <td style={{ ...cell, fontWeight: 800 }}>{o.number}</td>
                <td style={{ ...cell, fontWeight: 600, color: T.sub }}>{o.placed}</td>
                <td style={{ ...cell, fontWeight: 600, color: T.sub }}>{o.delivered}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{o.itemsCount} items</td>
                <td style={cell}><span style={{ fontSize: 12, fontWeight: 800, color: T.green, background: '#E5F4EC', padding: '5px 11px', borderRadius: 999 }}>{o.status}</span></td>
              </tr></tbody>
            </table>
          </div>

          {/* timeline */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, padding: '20px 22px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 20 }}>
              <Icon name="box" size={19} color={T.blue} stroke={1.8} />
              <span style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>Order Tracking</span>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub, marginLeft: 'auto' }}>Order ID {o.number}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
              <div style={{ position: 'absolute', left: 18, right: 18, top: 14, height: 3, background: T.blue, borderRadius: 999 }} />
              {o.timeline.map((s, i) => (
                <div key={i} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, zIndex: 1 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 999, background: s.done ? T.blue : '#fff', border: `2px solid ${s.done ? T.blue : T.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="check" size={15} color={s.done ? '#fff' : T.line} stroke={2.6} />
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: T.ink, marginTop: 9 }}>{s.step}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: T.sub, marginTop: 3, maxWidth: 110 }}>{s.date}</div>
                </div>
              ))}
            </div>
          </div>

          {/* items + totals */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, color: T.ink }}>
              <thead><tr><th style={th}>Product</th><th style={th}>Size</th><th style={{ ...th, textAlign: 'center' }}>Qty</th><th style={{ ...th, textAlign: 'right' }}>Price</th></tr></thead>
              <tbody>
                {o.items.map((it) => {
                  const p = PRODUCTS.find((x) => x.id === it.id); if (!p) return null;
                  return (
                    <tr key={it.id} style={{ borderBottom: `1px solid ${T.line}` }}>
                      <td style={cell}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{ width: 46, height: 46, borderRadius: 10, overflow: 'hidden', border: `1px solid ${T.line}`, flexShrink: 0 }}><ProductShot alt={p.name} icon={p.icon} img={p.image} bg={T.surface} tint="#A6B4CC" pad={10} /></div>
                          <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div><div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub, marginTop: 2 }}><span className="kg-sku">{p.sku}</span></div></div>
                        </div>
                      </td>
                      <td style={{ ...cell, fontWeight: 600, color: T.sub }}>{it.size}</td>
                      <td style={{ ...cell, fontWeight: 800, textAlign: 'center' }}>{it.qty}</td>
                      <td style={{ ...cell, textAlign: 'right' }}><AnimatedPrice ugx={p.ugx * it.qty} style={{ fontSize: 13.5, fontWeight: 800 }} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div style={{ padding: '16px 18px', background: T.surface, borderTop: `1px solid ${T.line}` }}>
              {[['Subtotal', subtotal, false], ['Discount', -o.discountUgx, false], ['Delivery', o.delivery, false]].map(([label, val, bold]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>{label}</span>
                  {label === 'Delivery' && val === 0
                    ? <span style={{ fontSize: 13.5, fontWeight: 800, color: T.green }}>Free</span>
                    : <span style={{ fontSize: 13.5, fontWeight: 800, color: label === 'Discount' ? T.green : T.ink }}>{label === 'Discount' ? '− ' : ''}<AnimatedPrice ugx={Math.abs(val)} style={{ fontSize: 13.5, fontWeight: 800, color: label === 'Discount' ? T.green : T.ink }} /></span>}
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 10, marginTop: 4, borderTop: `1px solid ${T.line}` }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>Total</span>
                <AnimatedPrice ugx={total} style={{ fontSize: 22, fontWeight: 800, color: T.ink }} />
              </div>
            </div>
          </div>
        </div>
      </Overlay>
    );
  }

  // ── My Orders modal (customer order history + receipt download) ──
  function MyOrdersModal() {
    const auth = useAuth();
    const user = auth.get();
    const persisted = (window.loadCustomerOrders ? window.loadCustomerOrders(user) : []);
    // A delivered demo order so a receipt can always be previewed/downloaded.
    const sample = window.SAMPLE_ORDER;
    const cell = { padding: '13px 16px', fontSize: 13, textAlign: 'left', verticalAlign: 'middle' };
    const th = { ...cell, fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, borderBottom: `1px solid ${T.line}`, background: T.surface };
    const statusColor = { Delivered: T.green, Pending: T.amberInk, Packed: T.blue, Shipped: '#7A5AF8', Cancelled: T.red };
    const ReceiptBtn = ({ delivered, onClick }) => delivered ? (
      <button onClick={onClick} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, border: 'none', cursor: 'pointer', fontFamily: F, padding: '8px 13px', borderRadius: 9, fontSize: 12.5, fontWeight: 800, background: T.blue, color: '#fff' }}>
        <Icon name="download" size={15} color="#fff" stroke={2.2} /> Receipt
      </button>
    ) : (
      <span style={{ fontSize: 11.5, fontWeight: 700, color: T.sub }}>Available after delivery</span>
    );
    const Line = ({ id, date, status, total, onReceipt }) => (
      <tr style={{ borderBottom: `1px solid ${T.line}` }}>
        <td style={{ ...cell, fontWeight: 800 }}>{id}</td>
        <td style={{ ...cell, color: T.sub, fontWeight: 600 }}>{date}</td>
        <td style={cell}><span style={{ fontSize: 11.5, fontWeight: 800, color: statusColor[status] || T.sub, background: (statusColor[status] || T.sub) + '1a', padding: '4px 10px', borderRadius: 999 }}>{status}</span></td>
        <td style={{ ...cell, textAlign: 'right' }}><AnimatedPrice ugx={total} style={{ fontSize: 13.5, fontWeight: 800 }} /></td>
        <td style={{ ...cell, textAlign: 'right' }}><ReceiptBtn delivered={status === 'Delivered'} onClick={onReceipt} /></td>
      </tr>
    );
    return (
      <Overlay width={760} onClose={() => ModalStore.close()}>
        <ModalHead title="My Orders" sub={user ? (user.email || [user.firstName, user.lastName].filter(Boolean).join(' ')) : 'Your order history'} onClose={() => ModalStore.close()} />
        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 24, background: T.surface }}>
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, color: T.ink }}>
              <thead><tr><th style={th}>Order</th><th style={th}>Date</th><th style={th}>Status</th><th style={{ ...th, textAlign: 'right' }}>Total</th><th style={{ ...th, textAlign: 'right' }}>Receipt</th></tr></thead>
              <tbody>
                <Line id={sample.number} date={sample.placed} status={sample.status} total={(sample.items.reduce((s, it) => { const p = PRODUCTS.find((x) => x.id === it.id); return s + (p ? p.ugx * it.qty : 0); }, 0)) - sample.discountUgx + sample.delivery} onReceipt={() => window.printReceipt(window.receiptFromSample(sample, user))} />
                {persisted.map((o) => (
                  <Line key={o.id} id={o.id} date={new Date(o.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} status={o.status} total={o.total} onReceipt={() => window.printReceipt(window.receiptFromOrder(o, user))} />
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, marginTop: 14, lineHeight: 1.5 }}>Receipts are available for delivered orders. New orders you place appear here and can be tracked from the desk.</div>
        </div>
      </Overlay>
    );
  }

  // ── Help modal (WhatsApp support) ──
  function HelpModal() {
    const WHATSAPP_NUMBER = '+256764250125'; // configurable support line
    const [msg, setMsg] = React.useState('');
    const openWhatsApp = () => {
      const base = 'https://wa.me/' + WHATSAPP_NUMBER.replace(/[^0-9]/g, '');
      const url = msg.trim() ? base + '?text=' + encodeURIComponent(msg.trim()) : base;
      window.open(url, '_blank', 'noopener');
    };
    const fld = { width: '100%', border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '12px 14px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff', boxSizing: 'border-box', resize: 'vertical', lineHeight: 1.5 };
    return (
      <Overlay width={440} onClose={() => ModalStore.close()}>
        <ModalHead title="How can we help you?" sub="We usually reply within minutes" onClose={() => ModalStore.close()} />
        <div style={{ padding: '20px 22px' }}>
          <div style={{ fontSize: 14, color: T.sub, fontWeight: 600, lineHeight: 1.55, marginBottom: 16 }}>Chat with our support team or send us a message.</div>
          <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Type a quick message (optional)…" style={{ ...fld, marginBottom: 16 }} />
          <button onClick={openWhatsApp}
            style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10, border: 'none', cursor: 'pointer', fontFamily: F, padding: '13px', borderRadius: 12, fontSize: 15, fontWeight: 800, background: '#25D366', color: '#fff', boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M17.5 14.4c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.57.94.95-3.48-.22-.36a9.45 9.45 0 0 1-1.45-5.03c0-5.22 4.25-9.47 9.48-9.47 2.53 0 4.91.99 6.7 2.78a9.43 9.43 0 0 1 2.77 6.7c0 5.22-4.25 9.47-9.48 9.47zm8.06-17.53A11.36 11.36 0 0 0 12.04.65C5.76.65.65 5.76.65 12.04c0 2.01.53 3.96 1.52 5.69L.56 23.5l5.9-1.55a11.34 11.34 0 0 0 5.43 1.38h.01c6.28 0 11.39-5.11 11.39-11.39 0-3.04-1.18-5.9-3.34-8.05z"/></svg>
            Chat on WhatsApp
          </button>
        </div>
      </Overlay>
    );
  }

  // ── About Us modal ──
  // v54: downloadable company profile (PDF at the site root), shown on the home page and in About Us.
  const PROFILE = { pdf: '/KAVO-Grid-Company-Profile.pdf', cover: '/company-profile-cover.jpg', title: 'Company Profile 2027', meta: '12 pages · PDF · 3.3 MB' };
  (function () {
    if (document.getElementById('kg-cp-css')) return;
    const st = document.createElement('style'); st.id = 'kg-cp-css';
    st.textContent = '.kg-cp-cover{transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s}'
      + '.kg-cp:hover .kg-cp-cover{transform:rotate(-1deg) translateY(-4px)!important;box-shadow:0 22px 40px rgba(0,0,0,.35)!important}'
      + '.kg-cp-btn{transition:transform .15s,filter .15s}.kg-cp-btn:hover{filter:brightness(1.06);transform:translateY(-1px)}'
      + '@media (max-width: 760px){.kg-cp{grid-template-columns:1fr!important;text-align:left}.kg-cp-art{justify-content:flex-start!important;padding:26px 22px 0!important}.kg-cp-body{padding:20px 22px 24px!important}.kg-cp-btns a{flex:1 1 auto;justify-content:center;min-height:46px}}'
      + '@media (prefers-reduced-motion: reduce){.kg-cp-cover,.kg-cp-btn{transition:none}}';
    document.head.appendChild(st);
  })();
  function CompanyProfileCard({ compact }) {
    const coverW = compact ? 104 : 150;
    return (
      <div className="kg-cp" style={{ display: 'grid', gridTemplateColumns: `${coverW + (compact ? 48 : 70)}px 1fr`, borderRadius: compact ? 14 : 18, overflow: 'hidden', position: 'relative',
        background: `linear-gradient(120deg, ${T.ink}, #16284A 60%, #1B3A7A)`, color: '#fff', border: compact ? `1px solid ${T.line}` : 'none' }}>
        <div aria-hidden="true" style={{ position: 'absolute', right: -60, bottom: -80, width: 260, height: 260, borderRadius: '50%', border: '28px solid rgba(255,176,32,.12)' }} />
        <div className="kg-cp-art" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: compact ? '20px 0 20px 22px' : '30px 0 30px 34px' }}>
          <a href={PROFILE.pdf} target="_blank" rel="noopener" aria-label="Open the KAVO Grid company profile" style={{ display: 'block', lineHeight: 0 }}>
            <img className="kg-cp-cover" src={PROFILE.cover} alt="KAVO Grid company profile cover" loading="lazy" width={coverW} height={Math.round(coverW * 1.414)}
              style={{ width: coverW, height: Math.round(coverW * 1.414), objectFit: 'cover', borderRadius: 4, transform: 'rotate(-4deg)', boxShadow: '0 16px 30px rgba(0,0,0,.35), 0 0 0 1px rgba(255,255,255,.12)' }} />
          </a>
        </div>
        <div className="kg-cp-body" style={{ padding: compact ? '20px 22px' : '32px 36px', display: 'flex', flexDirection: 'column', justifyContent: 'center', position: 'relative', zIndex: 1 }}>
          <span style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255,176,32,.2)', color: T.amber, fontSize: 11, fontWeight: 800, letterSpacing: 0.4, padding: '4px 10px', borderRadius: 999, textTransform: 'uppercase' }}>
            <Icon name="doc" size={13} color={T.amber} stroke={2} /> {PROFILE.title}</span>
          <div style={{ fontSize: compact ? 18 : 24, fontWeight: 800, letterSpacing: -0.5, lineHeight: 1.2, margin: compact ? '10px 0 6px' : '14px 0 8px' }}>Get to know KAVO Grid in 12 pages</div>
          <div style={{ fontSize: compact ? 13 : 14.5, color: 'rgba(255,255,255,.78)', lineHeight: 1.55, maxWidth: 460 }}>
            Our services, product range, panel building, the sectors we serve and our company documents. Ideal for supplier registration and procurement files.</div>
          <div className="kg-cp-btns" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: compact ? 14 : 20 }}>
            <a className="kg-cp-btn" href={PROFILE.pdf} download="KAVO-Grid-Company-Profile-2027.pdf" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: T.amber, color: T.amberInk, padding: compact ? '10px 16px' : '13px 22px', borderRadius: 11, fontSize: 14, fontWeight: 800, textDecoration: 'none', fontFamily: F }}>
              <Icon name="download" size={17} color={T.amberInk} stroke={2.2} /> Download PDF</a>
            <a className="kg-cp-btn" href={PROFILE.pdf} target="_blank" rel="noopener" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,.1)', color: '#fff', border: '1px solid rgba(255,255,255,.28)', padding: compact ? '10px 16px' : '13px 22px', borderRadius: 11, fontSize: 14, fontWeight: 700, textDecoration: 'none', fontFamily: F }}>
              View online <Icon name="arrowRight" size={16} color="#fff" /></a>
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.55)', fontWeight: 600, marginTop: 10 }}>{PROFILE.meta}</div>
        </div>
      </div>
    );
  }

  function AboutModal() {
    const scrollTo = ModalStore.getData()?.scrollTo || null;
    const bodyRef = React.useRef(null);
    const contactRef = React.useRef(null);
    React.useEffect(() => {
      if (scrollTo === 'contact' && bodyRef.current && contactRef.current) {
        bodyRef.current.scrollTop = Math.max(0, contactRef.current.offsetTop - 16);
      }
    }, [scrollTo]);

    const stats = [
      ['package', String(PRODUCTS.length), 'Products listed'],
      ['panel', 'Built to order', 'Distribution & control panels'],
      ['pin', 'Store · delivery', 'Collect or we deliver'],
      ['clock', 'Mon–Sat', 'Engineer support'],
    ];

    const MailIcon = () => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>
    );
    const PhoneIcon = () => (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={T.blue} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h4l2 5-3 2a12 12 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
    );
    const contactRows = [
      [<MailIcon key="m" />, 'Email', 'kavogrid@gmail.com', 'mailto:kavogrid@gmail.com'],
      [<PhoneIcon key="p" />, 'Phone', '+256 764 250 125', 'tel:+256764250125'],
      [<Icon key="a" name="pin" size={18} color={T.blue} stroke={1.9} />, 'Visit us', 'Plot 14, Industrial Area, Kampala', null],
      [<Icon key="b" name="doc" size={18} color={T.blue} stroke={1.9} />, 'Postal address', 'P.O. Box 219047, Kampala – Uganda', null],
    ];

    return (
      <Overlay width={800} onClose={() => ModalStore.close()}>
        <ModalHead title="About Us" sub="Kavo Grid (U) Ltd" onClose={() => ModalStore.close()} />
        <div ref={bodyRef} style={{ flex: '1 1 auto', overflowY: 'auto', background: T.surface }}>
          {/* hero */}
          <div style={{ position: 'relative', overflow: 'hidden', background: `linear-gradient(115deg, ${T.ink}, #16284A)`, color: '#fff', padding: '34px 32px' }}>
            <div style={{ position: 'absolute', right: -40, top: -50, width: 240, height: 240, borderRadius: '50%', background: 'rgba(255,176,32,.12)' }} />
            <div style={{ position: 'relative', zIndex: 1 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'rgba(255,176,32,.2)', color: T.amber, fontSize: 11.5, fontWeight: 800, letterSpacing: 0.3, padding: '5px 11px', borderRadius: 999, textTransform: 'uppercase', marginBottom: 16 }}>Kavo Grid (U) Ltd · Kampala</span>
              <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: -0.7, lineHeight: 1.14, maxWidth: 560 }}>Powering Uganda's projects with genuine components.</div>
              <div style={{ fontSize: 15, color: 'rgba(255,255,255,.82)', margin: '14px 0 0', maxWidth: 600, lineHeight: 1.6 }}>KAVO Grid supplies Schneider, ABB, Eaton, Siemens and more for industrial, mechanical and domestic projects. From a single breaker to a full panel build, our engineers and sourcing desk keep your job moving with same-day Kampala dispatch and quotes in UGX, USD or EUR.</div>
            </div>
          </div>

          {/* stats */}
          <div style={{ padding: '22px 24px 6px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {stats.map(([ic, num, label]) => (
              <div key={label} style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, padding: '18px 16px' }}>
                <div style={{ width: 42, height: 42, borderRadius: 11, background: T.chip, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}><Icon name={ic} size={22} color={T.blue} stroke={1.8} /></div>
                <div style={{ fontSize: 26, fontWeight: 800, color: T.ink, letterSpacing: -0.6, fontVariantNumeric: 'tabular-nums' }}>{num}</div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: T.sub, marginTop: 2 }}>{label}</div>
              </div>
            ))}
          </div>

          {/* v54: company profile */}
          <div style={{ padding: '16px 24px 0' }}><CompanyProfileCard compact /></div>

          {/* contact */}
          <div ref={contactRef} style={{ padding: '20px 24px 26px' }}>
            <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, padding: '20px 22px' }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: T.ink, letterSpacing: -0.3, marginBottom: 4 }}>Get in touch</div>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: T.sub, marginBottom: 18 }}>Our team is available Mon–Sat. We usually reply within minutes.</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
                {contactRows.map(([icon, label, value, href]) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, border: `1px solid ${T.line}`, borderRadius: 12, padding: '14px 15px', background: T.surface }}>
                    <div style={{ width: 38, height: 38, borderRadius: 10, background: '#fff', border: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{icon}</div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</div>
                      {href
                        ? <a href={href} style={{ fontSize: 13.5, fontWeight: 700, color: T.ink, textDecoration: 'none', lineHeight: 1.4, display: 'block', marginTop: 3, wordBreak: 'break-word' }}>{value}</a>
                        : <div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink, lineHeight: 1.4, marginTop: 3 }}>{value}</div>}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${T.line}`, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginRight: 4 }}>Follow &amp; chat with us</span>
                {[
                  ['WhatsApp · +256 764 250 125', 'https://wa.me/256764250125', <svg key="w" width="17" height="17" viewBox="0 0 24 24" fill="#25D366"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.02c-.24.68-1.42 1.3-1.95 1.35-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.93-4.66-4.11-.13-.18-1.1-1.47-1.1-2.8 0-1.33.7-1.99.95-2.26.25-.27.54-.34.72-.34h.52c.17 0 .39-.06.61.46.23.54.77 1.87.84 2 .07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.28-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.06.18-.27.36-.23.61-.14.25.09 1.58.75 1.85.88.27.14.45.2.52.32.07.11.07.66-.17 1.33z" /></svg>],
                  ['Instagram · @kavogrid', 'https://www.instagram.com/kavogrid', <svg key="i" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#E1306C" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="#E1306C" stroke="none" /></svg>],
                  ['TikTok · @kavogrid256', 'https://www.tiktok.com/@kavogrid256', <svg key="t" width="16" height="16" viewBox="0 0 24 24" fill="#0B1A33"><path d="M16.6 5.82A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5 2.59 2.59 0 0 1-2.59-2.59 2.59 2.59 0 0 1 3.36-2.47V9.69a5.7 5.7 0 0 0-.77-.05A5.68 5.68 0 0 0 4.18 15.3 5.68 5.68 0 0 0 9.86 21a5.68 5.68 0 0 0 5.68-5.68V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3a4.3 4.3 0 0 1-3.24-1.48z" /></svg>],
                ].map(([label, href, icon]) => (
                  <a key={href} href={href} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: `1px solid ${T.line}`, background: T.surface, borderRadius: 999, padding: '9px 14px', fontSize: 13, fontWeight: 800, color: T.ink, textDecoration: 'none' }}>{icon}{label}</a>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '16px 22px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: T.sub, flex: 1 }}>Questions about an order or a quote?</span>
          <button onClick={() => ModalStore.open('catalogue')} style={{ border: `1.5px solid ${T.line}`, background: '#fff', color: T.ink, padding: '12px 18px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Browse catalogue</button>
          <button onClick={() => ModalStore.open('help')} style={{ border: 'none', background: T.blue, color: '#fff', padding: '12px 20px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 8, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>Contact us <Icon name="arrowRight" size={16} color="#fff" /></button>
        </div>
      </Overlay>
    );
  }

  // ── Toast host ──
  function ToastHost() {
    const list = useToasts();
    return (
      <div style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 1100, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end', pointerEvents: 'none' }}>
        {list.map((t) => (
          <div key={t.id} style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'flex-start', gap: 12, width: 330, background: '#fff', border: `1px solid ${T.line}`, borderLeft: `4px solid ${tone[t.tone]}`, borderRadius: 12, padding: '13px 14px', boxShadow: '0 12px 32px rgba(11,26,51,.18)', fontFamily: F, animation: 'ppsToast .26s cubic-bezier(.2,.9,.3,1.1)' }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, background: tone[t.tone] + '1f', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={t.icon} size={17} color={tone[t.tone]} stroke={2.2} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {t.title && <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>{t.title}</div>}
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.4, marginTop: t.title ? 2 : 0 }}>{t.msg}</div>
            </div>
            <button onClick={() => ToastStore.dismiss(t.id)} style={{ border: 'none', background: 'none', color: T.sub, cursor: 'pointer', padding: 2, display: 'flex', flexShrink: 0 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        ))}
      </div>
    );
  }

  // ── Terms & Conditions modal ──
  const TERMS = [
    { h: '1. Introduction', b: ['Welcome to KAVO. These Terms and Conditions govern your use of our website and the purchase of products from our online store. By using our website and placing an order, you agree to be bound by these terms.'] },
    { h: '2. Definitions', b: ['"Company", "We", "Us", "Our" — refers to KAVO.', '"Customer", "You", "Your" — refers to the user of our website and purchaser of goods.', '"Goods" — refers to the products advertised on our website.', '"Website" — refers to the KAVO online store.'] },
    { h: '3. Eligibility', b: ['By using our website and placing an order, you confirm that you are at least 18 years old and legally capable of entering into binding contracts.'] },
    { h: '4. Account Registration', b: ['You may be required to create an account to place orders.', 'You are responsible for maintaining the confidentiality of your account credentials.', 'You agree to provide accurate, complete, and up-to-date information.', 'We reserve the right to suspend or terminate accounts that violate these terms.'] },
    { h: '5. Orders and Pricing', b: ['All orders are subject to acceptance and availability.', 'Prices are shown in Uganda shillings. A written quotation or invoice states the final amount, including any taxes and delivery.', 'We reserve the right to modify prices at any time without prior notice.', 'Once an order is placed, you will receive an order confirmation via email.', 'We reserve the right to cancel or refuse any order at our discretion.'] },
    { h: '6. Payment Terms', b: ['You can pay at our store, pay on delivery, or pay in advance by mobile money or bank transfer before delivery.', 'Imported and made-to-order items are paid in advance or at our store before we order them.', 'Advance payments are confirmed by our team before goods are released.'] },
    { h: '7. Shipping and Delivery', b: ['Delivery timelines will be confirmed upon order placement.', 'We ship to the address provided by you during checkout.', 'Risk of loss or damage to goods passes to you upon delivery.', 'We are not liable for delays caused by circumstances beyond our reasonable control.'] },
    { h: '8. Returns and Refunds', b: ['If you are not satisfied with your purchase, please contact us within 14 days of receipt.', 'Goods must be returned in their original condition and packaging.', 'Refunds will be processed using the original payment method.', 'Custom or special-order items may not be eligible for return.'] },
    { h: '9. Intellectual Property', b: ['All content on our website, including logos, text, images, and designs, is the property of KAVO.', 'You may not reproduce, distribute, or use any content without our prior written consent.'] },
    { h: '10. User Conduct', b: ['You agree to use our website for lawful purposes only.', 'You shall not upload or transmit viruses or malicious code; engage in fraudulent or deceptive activities; attempt to gain unauthorized access to our systems; or harass, abuse, or harm others.'] },
    { h: '11. Limitation of Liability', b: ['To the fullest extent permitted by law, we shall not be liable for any indirect, incidental, or consequential damages.', 'Our total liability for any claim arising from your use of our website or purchase of goods shall not exceed the total amount paid by you for the goods.'] },
    { h: '12. Disclaimer of Warranties', b: ['Our goods are provided "as is" without warranties of any kind, either express or implied.', 'We do not warrant that our website will be uninterrupted or error-free.'] },
    { h: '13. Governing Law', b: ['These terms shall be governed by and construed in accordance with the laws of Uganda.', 'Any disputes arising from these terms shall be subject to the exclusive jurisdiction of the courts of Uganda.'] },
    { h: '14. Changes to Terms', b: ['We reserve the right to update these Terms and Conditions at any time.', 'Changes will be effective immediately upon posting on our website.', 'Your continued use of our website constitutes acceptance of the updated terms.'] },
    { h: '15. Privacy Policy', b: ['Your privacy is important to us. Please review our Privacy Policy, which explains how we collect, use, and protect your personal information.', 'By using our website, you consent to the collection and use of your data as described in our Privacy Policy.'] },
    { h: '16. Contact Information', b: ['If you have any questions about these Terms and Conditions, please contact us at:', 'Email: kavogrid@gmail.com', 'Phone/WhatsApp: +256764250125', 'Postal address: P.O. Box 219047, Kampala – Uganda'] },
  ];
  function TermsModal() {
    return (
      <Overlay width={800} onClose={() => ModalStore.close()}>
        <ModalHead title="Terms & Conditions" sub="KAVO · Last updated June 2026" onClose={() => ModalStore.close()} />
        <div className="terms-content" style={{ flex: '1 1 auto', overflowY: 'auto', padding: '24px 28px 28px', background: T.surface }}>
          <p style={{ margin: '0 0 22px', fontWeight: 700 }}>Welcome to KAVO. Please read these Terms &amp; Conditions carefully before using our website or placing an order.</p>
          {TERMS.map((s) => (
            <div key={s.h} style={{ marginBottom: 22 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: T.ink, marginBottom: 8 }}>{s.h}</div>
              {s.b.map((p, i) => (
                <p key={i} style={{ margin: '0 0 8px' }}>{p}</p>
              ))}
            </div>
          ))}
        </div>
        <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '16px 22px', display: 'flex', justifyContent: 'flex-end' }}>
          <button onClick={() => ModalStore.close()} style={{ border: 'none', background: T.blue, color: '#fff', padding: '12px 24px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Close</button>
        </div>
      </Overlay>
    );
  }

  // ── Checkout: Confirm Order → payment terms selection ──
  // Opened from the cart. The client reviews the order, then chooses a payment
  // option permitted by the payment terms the admin set on the products in the
  // cart: payment on delivery, a deposit now, or full payment in advance.
  // Prepaid orders are persisted as 'Awaiting verification' until an
  // administrator verifies them; pay-on-delivery orders go straight to
  // awaiting arrival.
  const ugxFmt = (n) => 'USh ' + Math.round(n || 0).toLocaleString('en-US');
  const MERCHANT = 'KAVO Grid';
  const STORE_ADDRESS = 'Plot 14, Industrial Area, Kampala';
  const PAY_TO_NUMBER = '+256764250125';
  const termOf = (p) => (p && p.payment_terms) || 'Advance Payment';

  // ── Delivery-area + WhatsApp helpers (Kampala vs outside) ──
  // Delivery fee is configured by the administrator (admin console → Settings →
  // Delivery fee) and stored in pps_delivery_fee: { show, scope, amount }.
  // show:false hides the line and charges nothing; scope 'kampala' charges only
  // Kampala addresses, 'all' charges every order.
  const DELIVERY_KEY = 'pps_delivery_fee';
  const DEFAULT_DELIVERY_CFG = { show: true, scope: 'kampala', amount: 5000 };
  const getDeliveryCfg = () => {
    try { const r = JSON.parse(localStorage.getItem(DELIVERY_KEY)); if (r && typeof r === 'object') return { ...DEFAULT_DELIVERY_CFG, ...r, amount: Number(r.amount) || 0 }; } catch (e) {}
    return { ...DEFAULT_DELIVERY_CFG };
  };
  // True when this address should be charged under the current configuration.
  const deliveryChargeable = (area) => { const c = getDeliveryCfg(); return c.show && (c.scope === 'all' || area === 'kampala'); };
  const deliveryAmount = (area) => (deliveryChargeable(area) ? getDeliveryCfg().amount : 0);
  const WA_NUMBER = '256764250125';
  const WA_DEFAULT_TEXT = 'Hello, I need delivery for my order outside Kampala.';
  const waUrl = (msg) => 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(msg || WA_DEFAULT_TEXT);
  // Simple, case-insensitive check for "Kampala" anywhere in the address.
  const detectDeliveryArea = (addr) => (/kampala/i.test(String(addr || '')) ? 'kampala' : 'outside');
  // Session only carries name/email — pull the full address from the client registry.
  const resolveClientAddress = (user) => {
    if (!user) return '';
    const c = ClientStore.findByEmail(user.email);
    return (c && c.address) || (user && user.address) || '';
  };
  const WhatsAppButton = ({ msg, label, full }) => (
    <a href={waUrl(msg)} target="_blank" rel="noopener noreferrer"
      style={{ display: full ? 'flex' : 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', background: '#25D366', color: '#fff', padding: '11px 16px', borderRadius: 11, fontSize: 13.5, fontWeight: 800, fontFamily: F, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.004c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 1.81c2.16 0 4.19.84 5.72 2.37a8.06 8.06 0 0 1 2.37 5.72c0 4.46-3.63 8.09-8.1 8.09a8.1 8.1 0 0 1-4.13-1.13l-.3-.18-3.12.82.83-3.04-.19-.31a8.04 8.04 0 0 1-1.24-4.3c0-4.46 3.63-8.1 8.1-8.1Zm-2.27 4.34c-.21 0-.55.08-.84.39-.29.31-1.1 1.08-1.1 2.62 0 1.55 1.13 3.04 1.28 3.25.16.21 2.2 3.36 5.34 4.58 2.61 1.03 3.14.82 3.71.77.57-.05 1.84-.75 2.1-1.48.26-.73.26-1.35.18-1.48-.08-.13-.29-.21-.6-.37-.31-.16-1.84-.91-2.13-1.01-.29-.11-.5-.16-.71.16-.21.31-.81 1.01-1 1.22-.18.21-.37.24-.68.08-.31-.16-1.31-.48-2.5-1.54-.92-.82-1.55-1.84-1.73-2.15-.18-.31-.02-.48.14-.63.14-.14.31-.37.47-.55.16-.18.21-.31.31-.52.11-.21.05-.39-.03-.55-.08-.16-.69-1.71-.95-2.34-.25-.61-.5-.53-.69-.54l-.59-.01Z" /></svg>
      {label || 'Chat on WhatsApp'}
    </a>
  );

  function CheckoutModal() {
    const cart = useCart();
    const rows = cart.get();
    const subtotal = cart.subtotal();
    const importFees = cart.importFees();
    // v52: guests can check out without an account — name, phone and address only.
    const authed = AuthStore.isLoggedIn();
    const [g, setG] = React.useState(() => { try { return JSON.parse(localStorage.getItem('kg_guest_contact')) || {}; } catch (e) { return {}; } });
    const [gTouched, setGTouched] = React.useState(false);
    const setGf = (k) => (e) => { const v = e.target.value; setG((s) => ({ ...s, [k]: v })); };
    // Delivery fee is now location-based: charged for Kampala, arranged for outside.
    // Signed-in customers (e.g. via Google) are only asked for what their account is missing.
    const me = authed ? (ClientStore.findByEmail((AuthStore.get() || {}).email) || {}) : {};
    const savedAddr = authed ? resolveClientAddress(AuthStore.get()) : '';
    const [ad, setAd] = React.useState({ phone: '', address: '' });
    const needPhone = authed && !String(me.phone || (AuthStore.get() || {}).phone || '').trim();
    const address = authed ? (savedAddr || String(ad.address || '').trim()) : String(g.address || '').trim();
    const hasAddress = !!String(address || '').trim();
    const delCfg = getDeliveryCfg();
    const [phase, setPhase] = React.useState('confirm'); // confirm | success
    const [orderId, setOrderId] = React.useState(null);
    // v29: three ways to pay. Imported and made-to-order items are paid before we order them.
    const special = rows.map((r) => PRODUCTS.find((x) => x.id === r.id) || {}).filter((p) => p.imported === true || p.featured === true);
    const [method, setMethod] = React.useState(special.length ? 'Pay in Store' : 'On Delivery');
    const pickup = method === 'Pay in Store';
    const deliveryArea = pickup ? 'pickup' : detectDeliveryArea(address);
    const deliveryFee = pickup ? 0 : deliveryAmount(deliveryArea);
    const grandTotal = subtotal + importFees + deliveryFee;
    const [amount, setAmount] = React.useState(grandTotal);
    const [finalTotal, setFinalTotal] = React.useState(grandTotal);

    const options = [
      { key: 'Pay in Store', title: 'Pay at our store', desc: `Collect and pay at ${STORE_ADDRESS}. No delivery fee.`, due: 0, badge: 'Collect' },
      special.length ? null : { key: 'On Delivery', title: 'Pay on delivery', desc: 'Pay the full amount when your order arrives. Nothing to pay now.', due: 0, badge: 'No payment now' },
      { key: 'Advance Payment', title: 'Advance payment before delivery', desc: 'Pay by mobile money or bank transfer. We deliver once our team confirms the payment.', due: grandTotal },
    ].filter(Boolean);
    const sel = options.find((o) => o.key === method) || options[0];
    const dueNow = sel.due;
    const balanceDue = grandTotal - dueNow;

    const finalize = () => {
      const items = cart.get().map((r) => ({ id: r.id, qty: r.qty }));
      const label = sel.key === 'On Delivery' ? 'Payment on Delivery' : sel.key === 'Pay in Store' ? 'Pay at our store' : 'Advance Payment';
      let buyer = AuthStore.get();
      if (authed && (needPhone || (!savedAddr && address))) {
        const phone = needPhone ? String(ad.phone || '').trim() : (me.phone || '');
        buyer = { ...buyer, phone, address };
        if (me.id) ClientStore.put({ ...me, phone: phone || me.phone || '', address: me.address || address });
        let tok = ''; try { tok = localStorage.getItem('pps_client_token') || ''; } catch (e) {}
        if (tok) fetch('/api/auth/profile', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-token': tok }, body: JSON.stringify({ phone: needPhone ? phone : '', address: savedAddr ? '' : address }) })
          .then((r) => r.json()).then((d) => { if (d && d.client) ClientStore.put(d.client); }).catch(() => {});
      } else if (authed && me.phone) buyer = { ...buyer, phone: me.phone };
      if (!authed) {
        const nm = String(g.name || '').trim().split(/\s+/);
        buyer = { firstName: nm[0] || 'Customer', lastName: nm.slice(1).join(' '), email: String(g.email || '').trim(), phone: String(g.phone || '').trim(), address, guest: true };
        try { localStorage.setItem('kg_guest_contact', JSON.stringify({ name: g.name || '', phone: g.phone || '', email: g.email || '', address: g.address || '' })); } catch (e) {}
        guestKey(true);
      }
      const order = window.placeCustomerOrder
        ? window.placeCustomerOrder({ user: buyer, items, payment: label, paymentTerms: sel.key, amountDueNow: dueNow, balanceDue, importFees: cart.importFees(), transportFee: deliveryFee, deliveryArea, deliveryAddress: pickup ? ('Collect from KAVO Grid store, ' + STORE_ADDRESS) : address })
        : null;
      setOrderId(order ? order.id : null);
      setAmount(dueNow);
      setFinalTotal(order && order.total != null ? order.total : grandTotal);
      // Notify the admin inbox of the new order (non-blocking).
      if (order) {
        const itemsSummary = (order.items || []).map((it) => `${it.qty}× ${it.name}`).join(', ');
        notifyAdmin(EMAILJS_ORDER_TEMPLATE_ID, {
          subject: 'New order ' + order.id,
          order_id: order.id,
          client_name: order.clientName || order.customerName || 'Customer',
          client_email: order.customerEmail || '',
          total: ugxFmt(order.total),
          items_summary: itemsSummary,
          payment: order.payment || label,
          delivery_address: order.address || '',
        });
      }
      cart.clear();
      setPhase('success');
      ToastStore.push(
        sel.key === 'On Delivery' ? 'Order confirmed — payment is collected on delivery.'
          : sel.key === 'Pay in Store' ? 'Order confirmed — pay when you collect it at our store.'
          : 'Order placed — send your payment and our team will confirm it.',
        { title: sel.key === 'Advance Payment' ? 'Order placed' : 'Order confirmed', icon: 'check', tone: 'ok' });
    };

    const phoneOk = /^(\+?256|0)?7\d{8}$/.test(String(g.phone || '').replace(/[\s-]/g, '')) || String(g.phone || '').replace(/\D/g, '').length >= 10;
    const emailOk = !String(g.email || '').trim() || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(g.email).trim());
    const adPhoneOk = String(ad.phone || '').replace(/\D/g, '').length >= 9;
    const authErr = !authed ? '' : (needPhone && !adPhoneOk) ? 'Add a phone / WhatsApp number we can call, e.g. 0772 123 456.'
      : (!pickup && !address) ? 'Enter your delivery address, or choose "Pay at our store" to collect.' : '';
    const guestErr = authed ? authErr : String(g.name || '').trim().length < 2 ? 'Enter your full name.'
      : !phoneOk ? 'Enter a phone / WhatsApp number we can call, e.g. 0772 123 456.'
      : !emailOk ? 'Check your email address, or leave it empty.'
      : (!pickup && !address) ? 'Enter your delivery address, or choose "Pay at our store" to collect.' : '';
    const [placing, runPlace] = window.KG_useProgress(850);
    const placeOrder = () => {
      if (rows.length === 0) { ToastStore.push('Your cart is empty.', { title: 'Nothing to check out', icon: 'cart', tone: 'warn' }); return; }
      if (guestErr) {
        setGTouched(true);
        ToastStore.push(guestErr, { title: 'Add your details', icon: 'user', tone: 'warn' });
        const el = document.getElementById('kg-guest-details'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      runPlace(finalize);
    };

    const lblRow = (label, node, opts = {}) => (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: opts.last ? 0 : 8 }}>
        <span style={{ fontSize: 13.5, fontWeight: opts.bold ? 800 : 700, color: opts.bold ? T.ink : T.sub }}>{label}</span>
        {node}
      </div>
    );

    // ── Step: Confirm order ──
    if (phase === 'confirm') {
      return (
        <Overlay width={560} onClose={() => ModalStore.close()}>
          <ModalHead title="Confirm your order" sub={`${cart.count()} item${cart.count() === 1 ? '' : 's'} · review before paying`} onClose={() => ModalStore.close()} />
          {rows.length > 0 && <CheckoutSteps at={2} />}
          <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: '18px 22px' }}>
            {rows.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 10px', color: T.sub, fontWeight: 700 }}>Your cart is empty.</div>
            ) : (
              <React.Fragment>
                <div style={{ border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden', marginBottom: 18 }}>
                  {rows.map((r, idx) => {
                    const p = PRODUCTS.find((x) => x.id === r.id); if (!p) return null;
                    const fee = p.imported === true ? (Number(p.import_fee) || 0) : 0;
                    return (
                      <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderBottom: idx === rows.length - 1 ? 'none' : `1px solid ${T.lineSoft || T.line}` }}>
                        <div style={{ width: 46, height: 46, borderRadius: 10, overflow: 'hidden', border: `1px solid ${T.line}`, flexShrink: 0 }}><ProductShot alt={p.name} icon={p.icon} img={p.image} bg={T.surface} tint="#A6B4CC" pad={10} /></div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div>
                          <div style={{ fontSize: 11.5, fontWeight: 600, color: T.sub, marginTop: 2 }}>
                            <AnimatedPrice ugx={p.ugx} style={{ fontSize: 11.5 }} /> × {r.qty}
                            {fee > 0 && <span style={{ color: T.amberInk }}> · +<AnimatedPrice ugx={fee} style={{ fontSize: 11.5, color: T.amberInk }} /> import/unit</span>}
                          </div>
                        </div>
                        <AnimatedPrice ugx={p.ugx * r.qty} style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }} />
                      </div>
                    );
                  })}
                </div>

                <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 16 }}>
                  {lblRow('Subtotal', <AnimatedPrice ugx={subtotal} style={{ fontSize: 14, fontWeight: 800, color: T.ink }} />)}
                  {importFees > 0 && lblRow('Import fees', <AnimatedPrice ugx={importFees} style={{ fontSize: 14, fontWeight: 800, color: T.ink }} />)}
                  {pickup ? lblRow('Collection', <span style={{ fontSize: 13.5, fontWeight: 800, color: T.green }}>At our store · no fee</span>) : delCfg.show && (deliveryFee > 0
                    ? lblRow('Delivery Fee', <AnimatedPrice ugx={deliveryFee} style={{ fontSize: 14, fontWeight: 800, color: T.ink }} />)
                    : lblRow('Delivery', <span style={{ fontSize: 13.5, fontWeight: 800, color: T.amberInk }}>To be arranged</span>))}
                  <div style={{ borderTop: `1px solid ${T.line}`, margin: '12px 0 0', paddingTop: 12 }}>
                    {lblRow('Grand total', <AnimatedPrice ugx={grandTotal} style={{ fontSize: 20, fontWeight: 800, color: T.ink }} />, { bold: true, last: true })}
                  </div>
                </div>

                {authed && (needPhone || (!pickup && !savedAddr)) && (() => {
                  const fl = { fontSize: 12.5, fontWeight: 800, color: T.ink, marginBottom: 5, display: 'block' };
                  const fi = (bad) => ({ width: '100%', boxSizing: 'border-box', border: `1.5px solid ${gTouched && bad ? T.red : T.line}`, borderRadius: 11, padding: '11px 13px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff' });
                  return (
                    <div id="kg-guest-details" style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: '15px 16px', marginBottom: 16 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 12 }}>Your details</div>
                      <div style={{ display: 'grid', gap: 12 }}>
                        {needPhone && <div><label style={fl}>Phone / WhatsApp</label><input value={ad.phone} onChange={(e) => { const v = e.target.value; setAd((s) => ({ ...s, phone: v })); }} autoComplete="tel" inputMode="tel" placeholder="0772 123 456" style={fi(!adPhoneOk)} /></div>}
                        {!pickup && !savedAddr && <div><label style={fl}>Delivery address</label><textarea value={ad.address} onChange={(e) => { const v = e.target.value; setAd((s) => ({ ...s, address: v })); }} autoComplete="street-address" rows={2} placeholder="Plot / street, area, town — e.g. Plot 5 Bombo Rd, Wandegeya, Kampala" style={{ ...fi(!address), resize: 'vertical', lineHeight: 1.45 }} /></div>}
                      </div>
                      {gTouched && guestErr && <div style={{ fontSize: 12.5, fontWeight: 700, color: T.red, marginTop: 10 }}>{guestErr}</div>}
                      <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, marginTop: 10, lineHeight: 1.5 }}>Saved to your account, so you only enter it once.</div>
                    </div>
                  );
                })()}

                {!authed && (() => {
                  const fl = { fontSize: 12.5, fontWeight: 800, color: T.ink, marginBottom: 5, display: 'block' };
                  const fi = (bad) => ({ width: '100%', boxSizing: 'border-box', border: `1.5px solid ${gTouched && bad ? T.red : T.line}`, borderRadius: 11, padding: '11px 13px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff' });
                  return (
                    <div id="kg-guest-details" style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: '15px 16px', marginBottom: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4 }}>Your details</div>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: T.sub }}>Have an account? <span onClick={() => ModalStore.open('login')} style={{ color: T.blue, fontWeight: 800, cursor: 'pointer' }}>Sign in</span></span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
                        <div><label style={fl}>Full name</label><input value={g.name || ''} onChange={setGf('name')} autoComplete="name" placeholder="Jane Okello" style={fi(String(g.name || '').trim().length < 2)} /></div>
                        <div><label style={fl}>Phone / WhatsApp</label><input value={g.phone || ''} onChange={setGf('phone')} autoComplete="tel" inputMode="tel" placeholder="0772 123 456" style={fi(!phoneOk)} /></div>
                        <div style={{ gridColumn: '1 / -1' }}><label style={fl}>Email <span style={{ color: T.sub, fontWeight: 600 }}>(optional, for your receipt)</span></label><input value={g.email || ''} onChange={setGf('email')} autoComplete="email" inputMode="email" placeholder="jane@company.co.ug" style={fi(!emailOk)} /></div>
                        {!pickup && <div style={{ gridColumn: '1 / -1' }}><label style={fl}>Delivery address</label><textarea value={g.address || ''} onChange={setGf('address')} autoComplete="street-address" rows={2} placeholder="Plot / street, area, town — e.g. Plot 5 Bombo Rd, Wandegeya, Kampala" style={{ ...fi(!address), resize: 'vertical', lineHeight: 1.45 }} /></div>}
                      </div>
                      {gTouched && guestErr && <div style={{ fontSize: 12.5, fontWeight: 700, color: T.red, marginTop: 10 }}>{guestErr}</div>}
                      <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, marginTop: 10, lineHeight: 1.5 }}>No account needed. We call or WhatsApp you on this number to confirm your order.</div>
                    </div>
                  );
                })()}

                {!pickup && delCfg.show && deliveryArea === 'outside' && delCfg.scope === 'kampala' && address && (
                  <div style={{ border: `1.5px solid ${T.amber}`, background: '#FFF8EC', borderRadius: 14, padding: '15px 16px', marginBottom: 16 }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 12 }}>
                      <Icon name="truck" size={19} color={T.amberInk} stroke={1.9} />
                      <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, lineHeight: 1.55 }}>
                        {hasAddress
                          ? 'Delivery outside Kampala requires custom arrangements. Please contact us via WhatsApp to arrange delivery. A delivery fee will be quoted based on your location.'
                          : 'We couldn\u2019t find a delivery address on your profile. Please contact us via WhatsApp to arrange delivery, or add your address in your profile. A delivery fee will be quoted based on your location.'}
                      </div>
                    </div>
                    <WhatsAppButton full label="Chat on WhatsApp to arrange delivery" />
                  </div>
                )}

                <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8 }}>How would you like to pay?</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {options.map((o) => {
                    const on = o.key === method;
                    return (
                      <div key={o.key} onClick={() => setMethod(o.key)}
                        style={{ display: 'flex', alignItems: 'flex-start', gap: 12, border: `1.5px solid ${on ? T.blue : T.line}`, background: on ? T.chip : '#fff', borderRadius: 12, padding: '13px 15px', cursor: 'pointer' }}>
                        <span style={{ width: 20, height: 20, borderRadius: 999, border: `2px solid ${on ? T.blue : T.line}`, background: on ? T.blue : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 }}>{on && <Icon name="check" size={12} color="#fff" stroke={3} />}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 14, fontWeight: 800, color: T.ink }}>{o.title}</span>
                            {o.badge && <span style={{ fontSize: 11, fontWeight: 800, color: T.green, background: T.green + '1a', padding: '3px 9px', borderRadius: 999 }}>{o.badge}</span>}
                          </div>
                          <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.5, marginTop: 3 }}>{o.desc}</div>
                        </div>
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: T.ink, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{o.due > 0 ? ugxFmt(o.due) : 'USh 0'}</span>
                      </div>
                    );
                  })}
                </div>
                {special.length > 0 && (
                  <div style={{ fontSize: 12, fontWeight: 700, color: T.sub, lineHeight: 1.5, marginTop: 10 }}>
                    Pay on delivery isn't available because {special.length === 1 ? special[0].name + ' is' : special.length + ' items are'} imported or made to order: we pay our supplier before ordering.
                  </div>
                )}
                {dueNow > 0 && (
                  <div style={{ border: `1px solid ${T.line}`, background: T.surface, borderRadius: 12, padding: '13px 15px', marginTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 7 }}>How to pay</div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.55 }}>
                      Send <strong style={{ color: T.ink }}>{ugxFmt(dueNow)}</strong> by mobile money to <strong style={{ color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{PAY_TO_NUMBER}</strong> ({MERCHANT}), or ask us on WhatsApp for bank details. Quote your order number. We deliver once our team confirms the payment.
                    </div>
                  </div>
                )}
              </React.Fragment>
            )}
          </div>
          <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '16px 22px', display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
            <button onClick={() => ModalStore.open('cart')} style={{ border: `1.5px solid ${T.line}`, background: '#fff', color: T.ink, padding: '12px 20px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Back to cart</button>
            <button onClick={placeOrder} disabled={rows.length === 0 || placing != null} data-magnet="" style={{ position: 'relative', overflow: 'hidden', border: 'none', background: rows.length === 0 ? T.line : T.blue, color: '#fff', padding: '12px 22px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: rows.length === 0 ? 'default' : 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 8, boxShadow: rows.length === 0 ? 'none' : '0 4px 12px rgba(11,26,51,.14)' }}>
              <window.KG_ProgressFill p={placing} />
              {sel.key === 'On Delivery' ? `Place order · ${ugxFmt(grandTotal)} on delivery` : sel.key === 'Pay in Store' ? `Place order · ${ugxFmt(grandTotal)} at our store` : `Place order · pay ${ugxFmt(dueNow)}`}</button>
          </div>
        </Overlay>
      );
    }

    // ── Step: Success ──
    const onDelivery = sel.key === 'On Delivery' || sel.key === 'Pay in Store';
    return (
      <Overlay width={440} onClose={() => ModalStore.close()}>
        <ModalHead title="Order received" sub="Thank you for your purchase" onClose={() => ModalStore.close()} />
        <CheckoutSteps at={3} />
        <div style={{ padding: '30px 24px 26px', textAlign: 'center' }}>
          <div style={{ width: 68, height: 68, borderRadius: 999, background: T.green + '1f', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <Icon name="check" size={34} color={T.green} stroke={2.6} /></div>
          <div style={{ fontSize: 19, fontWeight: 800, color: T.ink }}>{onDelivery ? 'Order confirmed' : 'Order placed'}</div>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: T.sub, margin: '8px 0 4px', lineHeight: 1.55 }}>
            {onDelivery
              ? <React.Fragment>Nothing to pay now. <strong style={{ color: T.ink }}>{ugxFmt(finalTotal)}</strong> is paid {pickup ? <React.Fragment>when you collect it at <strong style={{ color: T.ink }}>{STORE_ADDRESS}</strong></React.Fragment> : 'when your order arrives'}.</React.Fragment>
              : <React.Fragment>Please send <strong style={{ color: T.ink }}>{ugxFmt(amount)}</strong> by mobile money to <strong style={{ color: T.ink }}>{PAY_TO_NUMBER}</strong>, quoting your order number{balanceDue > 0 ? <React.Fragment>, with a balance of <strong style={{ color: T.ink }}>{ugxFmt(balanceDue)}</strong> due on delivery</React.Fragment> : null}.</React.Fragment>}</div>
          {orderId && <div style={{ fontSize: 13.5, fontWeight: 800, color: T.blue, fontVariantNumeric: 'tabular-nums', marginBottom: 4 }}>Order {orderId}</div>}
          {onDelivery ? (
            <React.Fragment>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 800, color: T.green, background: T.green + '1a', padding: '7px 13px', borderRadius: 999, margin: '6px 0 10px' }}>
                <Icon name={pickup ? 'pin' : 'truck'} size={15} color={T.green} stroke={2.2} /> {pickup ? 'We will call you when it is ready' : 'Waiting on arrival'}</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.55, margin: '0 0 4px' }}>
                {pickup ? 'Bring your order number when you come to collect.' : 'Your order goes straight into fulfilment. Payment is confirmed by our team on delivery.'}</div>
            </React.Fragment>
          ) : (
            <React.Fragment>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 800, color: T.amberInk, background: '#FFF4DC', padding: '7px 13px', borderRadius: 999, margin: '6px 0 10px' }}>
                <Icon name="shield" size={15} color={T.amberInk} stroke={2.2} /> Waiting for your payment</div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.55, margin: '0 0 4px' }}>
                Your order will show <strong style={{ color: T.ink }}>Pending</strong> until an administrator confirms the payment.</div>
            </React.Fragment>
          )}
          {deliveryArea === 'outside' && (
            <div style={{ border: `1.5px solid ${T.amber}`, background: '#FFF8EC', borderRadius: 12, padding: '12px 14px', margin: '6px 0 16px', textAlign: 'left' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, lineHeight: 1.5, marginBottom: 10 }}>Your delivery is outside Kampala and will be arranged separately. Contact us on WhatsApp so we can quote and schedule delivery.</div>
              <WhatsAppButton full label="Arrange delivery on WhatsApp" />
            </div>
          )}
          <div style={{ fontSize: 13, fontWeight: 600, color: T.sub, marginBottom: 22 }}>We'll notify you as your order moves through each stage.</div>
          {authed ? <button onClick={() => ModalStore.open('trackOrders')} style={{ width: '100%', border: 'none', background: T.blue, color: '#fff', padding: '13px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, marginBottom: 10, boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>Track my order</button> : (
            <a href={'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent('Hello KAVO Grid, I placed order ' + (orderId || '') + ' on kavogrid.org.')} target="_blank" rel="noopener"
              style={{ display: 'block', width: '100%', boxSizing: 'border-box', textDecoration: 'none', textAlign: 'center', border: 'none', background: '#25D366', color: '#fff', padding: '13px', borderRadius: 11, fontSize: 14, fontWeight: 800, fontFamily: F, marginBottom: 10 }}>Message us on WhatsApp about this order</a>)}
          <button onClick={() => ModalStore.close()} style={{ width: '100%', border: `1.5px solid ${T.line}`, background: '#fff', color: T.ink, padding: '13px', borderRadius: 11, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F }}>Done</button>
        </div>
      </Overlay>
    );
  }

  // ── Track Order modal (customer): lists the signed-in client's orders and,
  // on selection, shows the order detail + actual stage transition dates +
  // receipt download. A single order opens straight into the detail view. ──
  const TRACK_STAGES = ['Order Placed', 'Order Packed', 'In Transit', 'Out for Delivery'];
  const STATUS_RANK = { Pending: 0, 'Order Placed': 0, Packed: 1, 'Order Packed': 1, Shipped: 2, 'In Transit': 2, 'Out for Delivery': 3, Delivered: 4, Cancelled: -1 };
  const fmtStamp = (v) => {
    if (!v) return '';
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  };
  const fmtDay = (v) => { const d = new Date(v); return isNaN(d) ? String(v) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
  const trackStatusColor = { Delivered: T.green, Pending: T.amberInk, Packed: T.blue, Shipped: T.purple || '#7A5AF8', 'In Transit': T.teal || '#0EA5A3', 'Out for Delivery': '#7A5AF8', Cancelled: T.red };

  function TrackOrderModal() {
    const auth = useAuth();
    const user = auth.get();
    const persisted = window.loadCustomerOrders ? window.loadCustomerOrders(user) : [];
    const sample = window.SAMPLE_ORDER;
    const sampleTotal = sample.items.reduce((s, it) => { const p = PRODUCTS.find((x) => x.id === it.id); return s + (p ? p.ugx * it.qty : 0); }, 0) - sample.discountUgx + sample.delivery;
    const sampleNorm = {
      id: sample.number, date: sample.placed, status: sample.status, total: sampleTotal,
      timeline: sample.timeline.map((s) => ({ stage: s.step, date: s.date })),
      kind: 'sample', raw: sample,
    };
    const orderNorm = persisted.map((o) => ({
      id: o.id, date: o.date, status: o.status, total: o.total,
      timeline: o.timeline && o.timeline.length ? o.timeline : [{ stage: 'Order Placed', date: o.date }],
      kind: 'order', raw: o,
    }));
    const all = [...orderNorm, sampleNorm];
    const [selId, setSelId] = React.useState(all.length === 1 ? all[0].id : null);
    const fromList = all.length > 1;
    const sel = all.find((x) => x.id === selId) || null;

    const cell = { padding: '12px 14px', fontSize: 13, textAlign: 'left' };
    const th = { ...cell, fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, borderBottom: `1px solid ${T.line}`, background: T.surface };

    // ── List view (multiple orders) ──
    if (!sel) {
      return (
        <Overlay width={760} onClose={() => ModalStore.close()}>
          <ModalHead title="Track Order" sub={`${all.length} order${all.length === 1 ? '' : 's'} · select one to view details`} onClose={() => ModalStore.close()} />
          <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 24, background: T.surface }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {all.map((o) => (
                <div key={o.id} onClick={() => setSelId(o.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 16, background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, padding: '16px 18px', cursor: 'pointer' }}>
                  <div style={{ width: 44, height: 44, borderRadius: 11, background: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="box" size={22} color={T.blue} stroke={1.8} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{o.id}</div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, marginTop: 2 }}>{fmtDay(o.date)}</div>
                  </div>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: trackStatusColor[o.status] || T.sub, background: (trackStatusColor[o.status] || T.sub) + '1a', padding: '5px 11px', borderRadius: 999 }}>{o.status}</span>
                  <AnimatedPrice ugx={o.total} style={{ fontSize: 15, fontWeight: 800, color: T.ink }} />
                  <Icon name="arrowRight" size={18} color={T.sub} />
                </div>
              ))}
            </div>
          </div>
        </Overlay>
      );
    }

    // ── Detail view ──
    const rank = STATUS_RANK[sel.status] != null ? STATUS_RANK[sel.status] : 0;
    const cancelled = sel.status === 'Cancelled';
    const dateForStage = (stage, idx) => {
      const t = sel.timeline.find((e) => e.stage === stage);
      if (t) return fmtStamp(t.date);
      if (idx === 0) return fmtDay(sel.date); // fall back to order date for "Order Placed"
      return '';
    };
    const itemRows = sel.kind === 'sample'
      ? sample.items.map((it) => { const p = PRODUCTS.find((x) => x.id === it.id) || {}; return { name: p.name || it.id, sku: p.sku || '', qty: it.qty, price: p.ugx || 0, size: it.size, import_fee: p.imported === true ? (Number(p.import_fee) || 0) : 0, imported: p.imported === true }; })
      : (sel.raw.items || []).map((it) => ({ name: it.name, sku: it.sku, qty: it.qty, price: it.price, import_fee: Number(it.import_fee) || 0, imported: it.imported === true }));
    const subtotal = itemRows.reduce((s, it) => s + it.price * it.qty, 0);
    const importFees = sel.kind === 'order' ? ((sel.raw.totals && sel.raw.totals.importFees) || sel.raw.importFees || 0) : 0;
    const deliveryArea = sel.kind === 'order'
      ? (sel.raw.deliveryArea || (sel.raw.totals && sel.raw.totals.deliveryArea) || detectDeliveryArea(sel.raw.address))
      : (sample.deliveryArea || 'kampala');
    const deliveryFee = sel.kind === 'order'
      ? ((sel.raw.totals && sel.raw.totals.deliveryFee != null) ? sel.raw.totals.deliveryFee
          : (sel.raw.deliveryFee != null ? sel.raw.deliveryFee : (sel.raw.transportFee || 0)))
      : (sample.delivery || 0);
    const discount = sel.kind === 'sample' ? (sample.discountUgx || 0) : 0;
    const delivered = sel.status === 'Delivered';
    // Pay-on-delivery orders wait on arrival rather than on payment verification.
    const payOnDelivery = sel.kind === 'order' && sel.raw.payOnDelivery === true;
    const payVerified = sel.kind === 'order' && sel.raw.paymentStatus === 'Verified';
    const payLabel = payOnDelivery
      ? (payVerified ? 'Paid on delivery' : 'Payable on delivery')
      : (payVerified ? 'Verified' : 'Awaiting verification');
    const payTone = payVerified ? T.green : (payOnDelivery ? T.blue : '#D9A419');
    const statusLabel = payOnDelivery && sel.status === 'Pending' ? 'Waiting on arrival' : sel.status;
    const downloadReceipt = () => {
      if (sel.kind === 'sample') window.printReceipt(window.receiptFromSample(sample, user));
      else window.printReceipt(window.receiptFromOrder(sel.raw, user));
    };

    return (
      <Overlay width={820} onClose={() => ModalStore.close()}>
        <ModalHead title="Track Order" sub={`Order ${sel.id}`} onClose={() => ModalStore.close()}>
          {delivered ? (
            <button onClick={downloadReceipt}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: 'none', cursor: 'pointer', fontFamily: F, padding: '10px 15px', borderRadius: 10, fontSize: 13.5, fontWeight: 800, background: T.blue, color: '#fff', boxShadow: '0 4px 12px rgba(11,26,51,.14)' }}>
              <Icon name="download" size={16} color="#fff" stroke={2.2} /> Download Receipt
            </button>
          ) : (
            <span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub, background: T.surface, border: `1px solid ${T.line}`, padding: '8px 12px', borderRadius: 10 }}>Receipt available after delivery</span>
          )}
        </ModalHead>
        <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 24, background: T.surface }}>
          {fromList && (
            <button onClick={() => setSelId(null)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', color: T.blue, fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: F, marginBottom: 14, padding: 0 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg> All orders
            </button>
          )}

          {/* summary */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden', marginBottom: 20 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, color: T.ink }}>
              <thead><tr><th style={th}>Order Number</th><th style={th}>Order Placed</th><th style={th}>No. of Items</th><th style={th}>Status</th>{sel.kind === 'order' && sel.raw.paymentStatus ? <th style={th}>Payment</th> : null}</tr></thead>
              <tbody><tr>
                <td style={{ ...cell, fontWeight: 800 }}>{sel.id}</td>
                <td style={{ ...cell, fontWeight: 600, color: T.sub }}>{fmtDay(sel.date)}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{itemRows.reduce((s, it) => s + it.qty, 0)} items</td>
                <td style={cell}><span style={{ fontSize: 12, fontWeight: 800, color: trackStatusColor[sel.status] || T.sub, background: (trackStatusColor[sel.status] || T.sub) + '1a', padding: '5px 11px', borderRadius: 999 }}>{statusLabel}</span></td>
                {sel.kind === 'order' && sel.raw.paymentStatus ? (
                  <td style={cell}><span style={{ fontSize: 12, fontWeight: 800, color: payTone, background: payTone + '1a', padding: '5px 11px', borderRadius: 999, whiteSpace: 'nowrap' }}>{payLabel}</span></td>
                ) : null}
              </tr></tbody>
            </table>
          </div>

          {/* timeline — actual transition dates */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, padding: '20px 22px', marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 20 }}>
              <Icon name="box" size={19} color={T.blue} stroke={1.8} />
              <span style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>Order Tracking</span>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: T.sub, marginLeft: 'auto' }}>Order ID {sel.id}</span>
            </div>
            {cancelled ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', background: '#FDECEC', borderRadius: 12, color: T.red, fontWeight: 800, fontSize: 13.5 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg> This order was cancelled.
              </div>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', position: 'relative' }}>
                <div style={{ position: 'absolute', left: 18, right: 18, top: 14, height: 3, background: T.line, borderRadius: 999 }} />
                <div style={{ position: 'absolute', left: 18, top: 14, height: 3, width: `${rank <= 0 ? 0 : Math.min(rank, 3) / 3 * 100}%`, maxWidth: 'calc(100% - 36px)', background: T.blue, borderRadius: 999 }} />
                {TRACK_STAGES.map((stage, i) => {
                  const done = rank >= i;
                  const stamp = dateForStage(stage, i);
                  return (
                    <div key={stage} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', flex: 1, zIndex: 1 }}>
                      <div style={{ width: 30, height: 30, borderRadius: 999, background: done ? T.blue : '#fff', border: `2px solid ${done ? T.blue : T.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="check" size={15} color={done ? '#fff' : T.line} stroke={2.6} />
                      </div>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: done ? T.ink : T.sub, marginTop: 9 }}>{stage}</div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: T.sub, marginTop: 3, maxWidth: 120 }}>{done ? (stamp || '—') : 'Pending'}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* items + totals */}
          <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, color: T.ink }}>
              <thead><tr><th style={th}>Product</th><th style={{ ...th, textAlign: 'center' }}>Qty</th><th style={{ ...th, textAlign: 'right' }}>Price</th></tr></thead>
              <tbody>
                {itemRows.map((it, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${T.line}` }}>
                    <td style={cell}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{it.name}</div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub, marginTop: 2 }}><span className="kg-sku">{it.sku}</span></div>
                        {it.imported && it.import_fee > 0 && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 800, color: T.amberInk, background: '#FFF4DC', padding: '2px 8px', borderRadius: 6, marginTop: 5 }}>
                            Import Fee: <AnimatedPrice ugx={it.import_fee} style={{ fontSize: 11, fontWeight: 800, color: T.amberInk }} /> /unit
                          </div>
                        )}
                      </div>
                    </td>
                    <td style={{ ...cell, fontWeight: 800, textAlign: 'center' }}>{it.qty}</td>
                    <td style={{ ...cell, textAlign: 'right' }}><AnimatedPrice ugx={it.price * it.qty} style={{ fontSize: 13.5, fontWeight: 800 }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ padding: '16px 18px', background: T.surface, borderTop: `1px solid ${T.line}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>Subtotal</span>
                <AnimatedPrice ugx={subtotal} style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }} />
              </div>
              {discount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>Discount</span>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: T.green }}>− <AnimatedPrice ugx={discount} style={{ fontSize: 13.5, fontWeight: 800, color: T.green }} /></span>
                </div>
              )}
              {importFees > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>Import Fees Total</span>
                  <AnimatedPrice ugx={importFees} style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }} />
                </div>
              )}
              {deliveryArea === 'outside' ? (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>Delivery</span>
                    <span style={{ fontSize: 13.5, fontWeight: 800, color: T.amberInk }}>To be arranged</span>
                  </div>
                  <div style={{ border: `1.5px solid ${T.amber}`, background: '#FFF8EC', borderRadius: 12, padding: '12px 14px' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, lineHeight: 1.5, marginBottom: 10 }}>Delivery for this order is outside Kampala and arranged separately. Contact us on WhatsApp for delivery arrangements.</div>
                    <WhatsAppButton full label="Contact us on WhatsApp" />
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>Delivery Fee</span>
                  {deliveryFee > 0 ? <AnimatedPrice ugx={deliveryFee} style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }} /> : <span style={{ fontSize: 13.5, fontWeight: 800, color: T.green }}>Free</span>}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 10, marginTop: 4, borderTop: `1px solid ${T.line}` }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>Total</span>
                <AnimatedPrice ugx={sel.total} style={{ fontSize: 22, fontWeight: 800, color: T.ink }} />
              </div>
            </div>
          </div>
        </div>
      </Overlay>
    );
  }

  // ── Host: renders active modal + toasts, manages body scroll lock ──
  function CommerceHost() {
    const [cur, setCur] = React.useState(ModalStore.get());
    const [ver, setVer] = React.useState(0);
    React.useEffect(() => ModalStore.sub((k) => { setCur(k); setVer((v) => v + 1); }), []);
    React.useEffect(() => {
      const onKey = (e) => { if (e.key !== 'Escape') return; if (document.body.classList.contains('pps-inline-open')) ModalStore.back(); else ModalStore.close(); };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, []);
    return (
      <React.Fragment key={ver}>
        {cur === 'catalogue' && <CatalogueModal />}
        {cur === 'cart' && <CartModal />}
        {cur === 'checkout' && <CheckoutModal />}
        {cur === 'trackOrders' && <TrackOrderModal />}
        {cur === 'inquiry' && <InquiryModal />}
        {cur === 'login' && <LoginModal />}
        {cur === 'productDetails' && <ProductModal />}
        {cur === 'orderTracking' && <OrderModal />}
        {cur === 'myOrders' && <MyOrdersModal />}
        {cur === 'myInquiries' && <MyInquiriesModal />}
        {cur === 'help' && <HelpModal />}
        {cur === 'about' && <AboutModal />}
        {cur === 'terms' && <TermsModal />}
        <ToastHost />
        <InquiryNotifier />
        <InquiryLinkClaim />
      </React.Fragment>
    );
  }

  // keyframes (injected once)
  if (!document.getElementById('pps-commerce-style')) {
    const s = document.createElement('style');
    s.id = 'pps-commerce-style';
    s.textContent = '@keyframes ppsFade{from{opacity:0}to{opacity:1}}@keyframes ppsPop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}@keyframes ppsToast{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}@keyframes ppsSpin{to{transform:rotate(360deg)}}';
    document.head.appendChild(s);
  }

  Object.assign(window, { CartStore, useCart, AuthStore, useAuth, ToastStore, ModalStore, CommerceHost, AddBtn, useInquiryInbox, CompanyProfileCard,
    openProductDetails: (id) => ModalStore.open('productDetails', { id }) });
})();

// Product gallery: fade between photos; on phones the thumbnail strip moves under the main photo.
(function () {
  if (document.getElementById('kg-pd-gallery-css')) return;
  const st = document.createElement('style'); st.id = 'kg-pd-gallery-css';
  st.textContent = '@keyframes kgPdFade{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:none}}'
    + '@media (max-width: 760px){.kg-pd-gallery{flex-direction:column-reverse}.kg-pd-main{flex:none!important;width:100%;height:300px!important}.kg-pd-thumbs{flex-direction:row!important;overflow-x:auto}}';
  document.head.appendChild(st);
})();

// Product details: description + specifications stack on phones.
(function () {
  if (document.getElementById('kg-pd-specs-css')) return;
  const st = document.createElement('style'); st.id = 'kg-pd-specs-css';
  st.textContent = '@media (max-width: 760px){.kg-pd-specs{grid-template-columns:1fr!important}}';
  document.head.appendChild(st);
})();
