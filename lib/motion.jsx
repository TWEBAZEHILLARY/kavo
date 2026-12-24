// motion.jsx — storefront micro-interactions (v51).
// Magnetic buttons, gliding tab pill, hold-to-confirm, button-to-progress,
// liquid "save" heart and loading skeletons. Everything is switched off for
// visitors whose device asks for reduced motion.
(function () {
  const T = { ink: '#0B1A33', sub: '#5A6B85', blue: '#1457E6', line: '#E4E9F2', surface: '#F4F7FC', red: '#E5484D', redWash: '#FDECEC' };
  const F = "'Plus Jakarta Sans', system-ui, sans-serif";
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fine = () => !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

  // ── Shared CSS ──────────────────────────────────────────────────────────
  if (!document.getElementById('kg-motion-css')) {
    const s = document.createElement('style'); s.id = 'kg-motion-css';
    s.textContent =
      '@keyframes kgMenu{from{opacity:0;transform:scale(.94) translateY(-6px)}to{opacity:1;transform:none}}' +
      '@keyframes kgShim{from{background-position:100% 50%}to{background-position:0 50%}}' +
      '@keyframes kgSpin{to{transform:rotate(360deg)}}' +
      '@keyframes kgPop{0%{transform:scale(1)}35%{transform:scale(.78)}70%{transform:scale(1.18)}100%{transform:scale(1)}}' +
      '@keyframes kgWave{from{transform:translateX(0)}to{transform:translateX(-24px)}}' +
      '.kg-menu{animation:kgMenu .22s ' + SPRING + '}' +
      '.kg-skel{background:linear-gradient(90deg,#EDF1F7 25%,#F9FBFE 37%,#EDF1F7 63%);background-size:400% 100%;animation:kgShim 1.4s ease infinite}' +
      '.kg-spin{width:15px;height:15px;border-radius:50%;border:2.4px solid currentColor;border-right-color:transparent;animation:kgSpin .7s linear infinite;display:inline-block}' +
      '.kg-press{transition:transform .25s ' + SPRING + '}.kg-press:active{transform:scale(.94)}' +
      '[data-magnet]{transition:transform .3s ' + SPRING + ';will-change:transform}' +
      '.kg-heart-pop{animation:kgPop .45s ' + SPRING + '}' +
      '@media (prefers-reduced-motion: reduce){.kg-menu,.kg-skel,.kg-spin,.kg-heart-pop{animation:none}.kg-press:active{transform:none}[data-magnet]{transition:none}}';
    document.head.appendChild(s);
  }

  // ── Magnetic buttons ────────────────────────────────────────────────────
  // Any element with data-magnet leans a few pixels toward the mouse (desktop
  // only) and springs back when the mouse leaves.
  if (!window.__kgMagnet) {
    window.__kgMagnet = true;
    let cur = null;
    const reset = (el) => { if (el) el.style.transform = ''; };
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || calm()) return;
      const el = e.target && e.target.closest ? e.target.closest('[data-magnet]') : null;
      if (cur && cur !== el) { reset(cur); cur = null; }
      if (!el || el.disabled) return;
      cur = el;
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      el.style.transform = `translate(${(dx * 7).toFixed(1)}px, ${(dy * 5).toFixed(1)}px)`;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { reset(cur); cur = null; });
    window.addEventListener('blur', () => { reset(cur); cur = null; });
  }

  // ── Tab pill glide ──────────────────────────────────────────────────────
  // Put <GlideBg> inside a position:relative row of buttons; it slides a
  // highlight behind the button marked data-on="1". The leading edge moves
  // first and the trailing edge catches up, like a liquid pill.
  function GlideBg({ box, dep, variant = 'pill', color = T.blue }) {
    const [r, setR] = React.useState(null);
    const prev = React.useRef(null);
    const measure = () => {
      const b = box.current; if (!b) return;
      const el = b.querySelector('[data-on="1"]'); if (!el) { setR(null); return; }
      setR((old) => { prev.current = old; return { l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }; });
    };
    // The parent's ref is attached after this child's layout effect on first paint, so measure again next frame.
    React.useLayoutEffect(() => { measure(); const id = requestAnimationFrame(measure); return () => cancelAnimationFrame(id); }, [dep]);
    React.useEffect(() => { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }, []);
    if (!r) return null;
    const right = prev.current && r.l > prev.current.l;
    const fast = '.22s cubic-bezier(.3,.7,.4,1)', slow = '.42s cubic-bezier(.3,.7,.4,1)';
    const tr = calm() || !prev.current ? 'none' : `left ${right ? slow : fast}, width ${right ? fast : slow}, top .3s ease`;
    return variant === 'underline'
      ? <span aria-hidden="true" style={{ position: 'absolute', left: r.l, width: r.w, top: r.t + r.h - 3, height: 3, borderRadius: 3, background: color, transition: tr, pointerEvents: 'none' }} />
      : <span aria-hidden="true" style={{ position: 'absolute', left: r.l, top: r.t, width: r.w, height: r.h, borderRadius: 999, background: color, boxShadow: '0 6px 16px rgba(20,87,230,.28)', transition: tr, pointerEvents: 'none' }} />;
  }

  // ── Hold to confirm ─────────────────────────────────────────────────────
  function HoldBtn({ children, onConfirm, ms = 900, doneLabel = 'Done', style }) {
    const [p, setP] = React.useState(0);
    const raf = React.useRef(0), t0 = React.useRef(0), done = React.useRef(false);
    const tick = (now) => {
      const k = Math.min(1, (now - t0.current) / ms); setP(k);
      if (k >= 1) { done.current = true; if (navigator.vibrate) navigator.vibrate(15); setTimeout(() => { onConfirm(); done.current = false; setP(0); }, 160); return; }
      raf.current = requestAnimationFrame(tick);
    };
    const start = (e) => { if (done.current) return; if (e && e.type === 'pointerdown') e.preventDefault(); cancelAnimationFrame(raf.current); t0.current = performance.now(); raf.current = requestAnimationFrame(tick); };
    const stop = () => { if (done.current) return; cancelAnimationFrame(raf.current); setP(0); };
    React.useEffect(() => () => cancelAnimationFrame(raf.current), []);
    const label = p >= 1 ? doneLabel : p > 0 ? 'Keep holding…' : children;
    return (
      <button type="button" title="Press and hold" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } }} onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop(); }}
        style={{ position: 'relative', overflow: 'hidden', border: `1.5px solid ${p > 0 ? '#F6C9CB' : T.line}`, background: p > 0 ? T.redWash : '#fff', color: p > 0 ? T.red : T.ink, padding: '13px 18px', borderRadius: 11,
          fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: F, userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'none', whiteSpace: 'nowrap',
          transform: p > 0 && p < 1 && !calm() ? 'scale(.97)' : 'none', transition: `transform .2s ${SPRING}, background .15s, border-color .15s`, ...style }}>
        <span style={{ position: 'relative' }}>{label}</span>
        <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: T.red, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', clipPath: `inset(0 ${100 - p * 100}% 0 0)` }}>{label}</span>
      </button>
    );
  }

  // ── Button to progress ──────────────────────────────────────────────────
  // run(after) fills the button like a progress bar, then calls after().
  function useProgress(ms = 850) {
    const [p, setP] = React.useState(null);
    const run = (after) => {
      if (p != null) return;
      if (calm()) { after(); return; }
      const t0 = performance.now();
      const step = (now) => { const k = Math.min(1, (now - t0) / ms); setP(k); if (k < 1) requestAnimationFrame(step); else setTimeout(() => { after(); setP(null); }, 220); };
      requestAnimationFrame(step);
    };
    return [p, run];
  }
  function ProgressFill({ p, label = 'Placing order', fill = T.blue }) {
    if (p == null) return null;
    const txt = <React.Fragment>{p >= 1 ? '✓ Done' : <React.Fragment><span className="kg-spin" />{label}…</React.Fragment>}</React.Fragment>;
    return (
      <React.Fragment>
        <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: '#DCE6FB', color: '#0E3FB0', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>{txt}</span>
        <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: fill, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, clipPath: `inset(0 ${100 - p * 100}% 0 0)` }}>{txt}</span>
      </React.Fragment>
    );
  }

  // ── Liquid heart (save for later) ───────────────────────────────────────
  const SavedStore = (() => {
    const KEY = 'kg_saved'; const subs = new Set();
    let ids = []; try { ids = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { ids = []; }
    const emit = () => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) {} subs.forEach((f) => f(ids)); };
    return {
      has: (id) => ids.includes(id), all: () => ids.slice(),
      toggle: (id) => { ids = ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]; emit(); return ids.includes(id); },
      sub: (f) => { subs.add(f); return () => subs.delete(f); },
    };
  })();
  let heartSeq = 0;
  function LiquidHeart({ id, size = 34 }) {
    const [, force] = React.useState(0);
    React.useEffect(() => SavedStore.sub(() => force((n) => n + 1)), []);
    const on = SavedStore.has(id);
    const [pop, setPop] = React.useState(false);
    const uid = React.useRef('kgh' + (++heartSeq));
    const click = (e) => {
      e.stopPropagation();
      const now = SavedStore.toggle(id);
      setPop(false); requestAnimationFrame(() => setPop(true));
      if (window.ToastStore) window.ToastStore.push(now ? 'Saved on this device — tap the heart again to remove it.' : 'Removed from your saved items.', { title: now ? 'Saved' : 'Removed', icon: 'check', tone: now ? 'ok' : 'warn' });
    };
    const heart = 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.5 0 5.4 3.5 4.1 6.8-1.8 4.6-9.3 9.2-9.3 9.2z';
    const level = on ? 0 : 26; // liquid surface: 0 = full, 26 = empty
    return (
      <button onClick={click} aria-pressed={on} title={on ? 'Saved' : 'Save for later'} aria-label={on ? 'Remove from saved' : 'Save for later'}
        style={{ position: 'absolute', top: 8, right: 8, width: size, height: size, borderRadius: 999, border: `1px solid ${on ? '#F6C9CB' : T.line}`, background: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, transition: 'border-color .2s' }}>
        <svg width="19" height="19" viewBox="0 0 24 24" className={pop ? 'kg-heart-pop' : ''} onAnimationEnd={() => setPop(false)} style={{ overflow: 'visible' }}>
          <defs><clipPath id={uid.current}><path d={heart} /></clipPath></defs>
          <g clipPath={`url(#${uid.current})`}>
            <g style={{ transform: `translateY(${level}px)`, transition: calm() ? 'none' : 'transform .6s cubic-bezier(.3,.8,.3,1)' }}>
              <path d="M-4 3 q3 -2.4 6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 t6 0 V30 H-4z" fill={T.red} style={{ animation: calm() ? 'none' : 'kgWave 1.2s linear infinite' }} />
            </g>
          </g>
          <path d={heart} fill="none" stroke={on ? T.red : T.sub} strokeWidth="1.9" strokeLinejoin="round" style={{ transition: 'stroke .25s' }} />
        </svg>
      </button>
    );
  }

  // ── Loading skeletons ───────────────────────────────────────────────────
  function SkelCard({ w }) {
    const bar = (wd, h = 11, mt = 0) => <div className="kg-skel" style={{ width: wd, height: h, borderRadius: 6, marginTop: mt }} />;
    return (
      <div style={{ width: w, minWidth: 0, flex: w ? 'none' : 1, background: '#fff', border: `1px solid ${T.line}`, borderRadius: 14, overflow: 'hidden' }}>
        <div className="kg-skel" style={{ height: 168 }} />
        <div style={{ padding: '13px 14px 15px' }}>{bar('34%', 10)}{bar('92%', 12, 10)}{bar('70%', 12, 6)}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 18 }}>{bar('42%', 16)}<div className="kg-skel" style={{ width: 40, height: 40, borderRadius: 11 }} /></div></div>
      </div>
    );
  }
  const T0 = Date.now();
  // Loading = first cloud sync still running (give up waiting after 8 s).
  const synced = () => !!window.PPS_CLOUD_SYNC || Date.now() - T0 > 8000;

  Object.assign(window, { KG_GlideBg: GlideBg, KG_HoldBtn: HoldBtn, KG_useProgress: useProgress, KG_ProgressFill: ProgressFill, KG_SavedStore: SavedStore, KG_LiquidHeart: LiquidHeart, KG_SkelCard: SkelCard, KG_synced: synced, KG_calm: calm, KG_fine: fine });
})();

// ── Product search with typo tolerance (v52) ──────────────────────────────
// Every word must match; if nothing matches exactly, words of 4+ letters may
// be one letter off (two for long words), so "contacter" finds contactors.
(function () {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9.+/ -]/g, ' ');
  const lev = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
      if (best > max) return max + 1; prev = cur;
    }
    return prev[b.length];
  };
  const hayOf = (p) => norm([p.name, p.sku, p.brand, p.cat || p.category, p.tags].join(' '));
  function search(list, q, cat) {
    const pool = cat && cat !== 'All' ? list.filter((p) => (p.cat || p.category) === cat) : list;
    const toks = norm(q).split(/\s+/).filter(Boolean);
    if (!toks.length) return pool.slice();
    const exact = pool.filter((p) => { const h = hayOf(p); return toks.every((t) => h.includes(t)); });
    if (exact.length) return exact;
    return pool.filter((p) => {
      const words = hayOf(p).split(/\s+/);
      return toks.every((t) => {
        if (words.some((w) => w.includes(t))) return true;
        if (t.length < 4) return false;
        const max = t.length > 6 ? 2 : 1;
        return words.some((w) => w.length >= 3 && (lev(t, w, max) <= max || (w.length > t.length && lev(t, w.slice(0, t.length), max) <= max)));
      });
    });
  }
  window.KG_search = search;
})();
