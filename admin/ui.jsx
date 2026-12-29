// ui.jsx — shared admin UI primitives: cards, tables, pills, fields, modal, toasts.
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;

  // ── Status pill ───────────────────────────────────────────────────────
  const PILL = {
    // orders
    Pending: { fg: T.amberInk, bg: '#FFF3DC' }, Packed: { fg: T.blueDk, bg: T.blueWash },
    Shipped: { fg: T.purple, bg: T.purpleWash }, Delivered: { fg: T.green, bg: T.greenWash },
    'In Transit': { fg: T.teal, bg: T.tealWash }, 'Out for Delivery': { fg: T.purple, bg: T.purpleWash },
    Cancelled: { fg: T.red, bg: T.redWash },
    // inquiries
    New: { fg: T.blueDk, bg: T.blueWash }, 'In Progress': { fg: T.amberInk, bg: '#FFF3DC' }, Resolved: { fg: T.green, bg: T.greenWash },
    // quotes
    Sent: { fg: T.green, bg: T.greenWash },
    // clients
    Active: { fg: T.green, bg: T.greenWash }, Suspended: { fg: T.red, bg: T.redWash },
  };
  function Pill({ status, small }) {
    const c = PILL[status] || { fg: T.sub, bg: T.surface };
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: small ? 11 : 12, fontWeight: 800,
        color: c.fg, background: c.bg, padding: small ? '3px 9px' : '4px 11px', borderRadius: 999, whiteSpace: 'nowrap' }}>
        <span style={{ width: 6, height: 6, borderRadius: 999, background: c.fg }} />{status}
      </span>
    );
  }

  // ── Tag chip ──────────────────────────────────────────────────────────
  function TagChip({ tag }) {
    const map = {
      'Flash Deals': { fg: T.red, bg: T.redWash }, 'Popular this week': { fg: T.blueDk, bg: T.blueWash },
      'New Arrival': { fg: T.teal, bg: T.tealWash }, 'Best Seller': { fg: T.amberInk, bg: '#FFF3DC' },
      'Clearance': { fg: T.purple, bg: T.purpleWash },
    };
    const c = map[tag] || { fg: T.sub, bg: T.surface };
    return <span style={{ fontSize: 10.5, fontWeight: 800, color: c.fg, background: c.bg, padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>{tag}</span>;
  }

  // ── Page header ─────────────────────────────────────────────────────────
  function PageHead({ title, sub, children }) {
    return (
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, marginBottom: 22, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, color: T.ink, letterSpacing: -0.6 }}>{title}</h1>
          {sub && <div style={{ fontSize: 14, color: T.sub, fontWeight: 600, marginTop: 5 }}>{sub}</div>}
        </div>
        <div style={{ flex: 1 }} />
        {children}
      </div>
    );
  }

  // ── Card ──────────────────────────────────────────────────────────────
  function Card({ children, style, pad = 20 }) {
    return <div style={{ background: '#fff', border: `1px solid ${T.line}`, borderRadius: 16, padding: pad, boxShadow: '0 1px 2px rgba(11,26,51,.04)', ...style }}>{children}</div>;
  }

  // ── Buttons ─────────────────────────────────────────────────────────────
  const btnBase = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none', cursor: 'pointer', fontFamily: F, fontWeight: 800, borderRadius: 11, transition: 'background .15s, box-shadow .15s, opacity .15s', whiteSpace: 'nowrap' };
  // ── Motion kit ───────────────────────────────────────────────────────────
  // Small, purposeful micro-interactions (all switch off for people who ask
  // their device for reduced motion).
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const SPRING = 'cubic-bezier(.34,1.56,.64,1)';

  // Magnetic: a primary button leans a few pixels toward the cursor and its
  // label leans a little further; pressing squashes it slightly.
  function useMagnet(on) {
    const ref = React.useRef(null), lab = React.useRef(null);
    const move = (e) => {
      if (!on || calm() || !ref.current) return;
      const r = ref.current.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      ref.current.style.transform = `translate(${dx * 6}px, ${dy * 4}px)`;
      if (lab.current) lab.current.style.transform = `translate(${dx * 4}px, ${dy * 2.5}px)`;
    };
    const leave = () => { if (ref.current) ref.current.style.transform = ''; if (lab.current) lab.current.style.transform = ''; };
    return { ref, lab, move, leave };
  }

  // Button. `progress` (0–1) turns the button into its own progress bar.
  function Button({ children, onClick, variant = 'primary', size = 'md', icon, style, type, progress }) {
    const pad = size === 'sm' ? '8px 13px' : '11px 17px';
    const fs = size === 'sm' ? 13 : 14;
    const variants = {
      primary: { background: T.blue, color: '#fff', boxShadow: '0 4px 12px rgba(20,87,230,.26)' },
      accent: { background: T.amber, color: T.amberInk },
      ghost: { background: '#fff', color: T.ink, border: `1.5px solid ${T.line}` },
      danger: { background: T.redWash, color: T.red, border: `1.5px solid #F6C9CB` },
      dark: { background: T.ink, color: '#fff' },
    };
    const magnetic = (variant === 'primary' || variant === 'dark' || variant === 'accent') && size !== 'sm';
    const m = useMagnet(magnetic);
    const busy = progress != null;
    const v = variants[variant];
    const wRef = React.useRef(0);
    React.useLayoutEffect(() => { if (!busy && m.ref.current) wRef.current = m.ref.current.offsetWidth; });
    return (
      <button ref={m.ref} type={type || 'button'} onClick={busy ? undefined : onClick} onMouseMove={m.move} onMouseLeave={m.leave}
        className={'adm-btn' + (busy && progress >= 1 ? ' adm-done' : '')} aria-busy={busy || undefined}
        style={{ ...btnBase, ...v, padding: pad, fontSize: fs, position: 'relative', overflow: 'hidden', transition: `transform .25s ${SPRING}, background .15s, box-shadow .15s, opacity .15s`,
          ...(busy ? { width: wRef.current || undefined, background: variant === 'primary' ? '#DCE6FB' : T.surface, color: variant === 'primary' ? T.blueDk : T.ink, boxShadow: 'none', cursor: 'default' } : null), ...style }}>
        <span ref={m.lab} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, transition: `transform .25s ${SPRING}` }}>
          {busy ? <React.Fragment>{progress >= 1 ? <span key="done" className="adm-swap" style={{ display: 'inline-flex' }}><Icon name="check" size={17} color="currentColor" stroke={2.6} /></span> : <span className="adm-spin" />}{progress >= 1 ? 'Done' : `Saving ${Math.round(progress * 100)}%`}</React.Fragment>
            : <React.Fragment>{icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} color={v.color} stroke={2.3} />}{children}</React.Fragment>}
        </span>
        {busy && <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: variant === 'primary' ? T.blue : T.ink, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, clipPath: `inset(0 ${100 - Math.min(1, progress) * 100}% 0 0)`, transition: 'clip-path .25s ease' }}>{progress >= 1 ? <Icon name="check" size={17} color="currentColor" stroke={2.6} /> : <span className="adm-spin" />}{progress >= 1 ? 'Done' : `Saving ${Math.round(progress * 100)}%`}</span>}
      </button>
    );
  }

  // Toggle squash: the knob stretches while pressed and springs back round.
  function Switch({ on, onClick, disabled, color }) {
    const [press, setPress] = React.useState(false);
    const w = press && !calm() ? 31 : 24;
    return (
      <button type="button" role="switch" aria-checked={!!on} disabled={disabled} onClick={onClick}
        onPointerDown={() => setPress(true)} onPointerUp={() => setPress(false)} onPointerLeave={() => setPress(false)}
        style={{ width: 52, height: 30, borderRadius: 999, border: 'none', padding: 0, cursor: disabled ? 'default' : 'pointer', background: on ? (color || T.green) : T.line,
          position: 'relative', flexShrink: 0, opacity: disabled ? 0.5 : 1, transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 3, left: 3, width: w, height: 24, borderRadius: 999, background: '#fff', boxShadow: '0 1px 3px rgba(11,26,51,.28)',
          transform: `translateX(${on ? 46 - w : 0}px)`, transition: `transform .32s ${SPRING}, width .18s ${SPRING}` }} />
      </button>
    );
  }

  // Hold to confirm: destructive actions need a 1-second press, so a slip of
  // the finger never deletes anything. Works with mouse, touch and keyboard.
  function HoldButton({ children, onConfirm, ms = 1000, icon = 'minus' }) {
    const [p, setP] = React.useState(0);
    const raf = React.useRef(0), t0 = React.useRef(0), done = React.useRef(false);
    const tick = (now) => {
      const k = Math.min(1, (now - t0.current) / ms); setP(k);
      if (k >= 1) { done.current = true; if (navigator.vibrate) navigator.vibrate(18); setTimeout(onConfirm, 120); return; }
      raf.current = requestAnimationFrame(tick);
    };
    const start = (e) => { if (done.current) return; if (e && e.preventDefault && e.type === 'pointerdown') e.preventDefault(); cancelAnimationFrame(raf.current); t0.current = performance.now() - p * ms; raf.current = requestAnimationFrame(tick); };
    const stop = () => { if (done.current) return; cancelAnimationFrame(raf.current); setP(0); };
    React.useEffect(() => () => cancelAnimationFrame(raf.current), []);
    const key = (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } };
    const keyUp = (e) => { if (e.key === 'Enter' || e.key === ' ') stop(); };
    return (
      <button type="button" onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onKeyDown={key} onKeyUp={keyUp}
        onContextMenu={(e) => e.preventDefault()}
        style={{ ...btnBase, position: 'relative', overflow: 'hidden', padding: '11px 18px', fontSize: 14, minWidth: 170, background: T.redWash, color: T.red, border: '1.5px solid #F6C9CB', userSelect: 'none', WebkitUserSelect: 'none', touchAction: 'none',
          transform: p > 0 && p < 1 && !calm() ? 'scale(.97)' : 'none', transition: `transform .2s ${SPRING}` }}>
        <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, color: T.red }}><Icon name={p >= 1 ? 'check' : icon} size={17} color="currentColor" stroke={2.4} />{p >= 1 ? 'Deleted' : p > 0 ? 'Keep holding…' : children}</span>
        <span aria-hidden="true" style={{ position: 'absolute', inset: 0, background: T.red, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#fff', clipPath: `inset(0 ${100 - p * 100}% 0 0)`, transition: p === 0 ? 'clip-path .3s ease' : 'none' }}><Icon name={p >= 1 ? 'check' : icon} size={17} color="currentColor" stroke={2.4} />{p >= 1 ? 'Deleted' : p > 0 ? 'Keep holding…' : children}</span>
      </button>
    );
  }

  // Tab pill glide: one highlight slides between tabs; the leading edge moves
  // first and the trailing edge catches up, so it stretches like a liquid pill.
  function GlideTabs({ tabs, value, onChange, variant = 'pill', style }) {
    const box = React.useRef(null), refs = React.useRef({});
    const [r, setR] = React.useState(null); const prev = React.useRef(null);
    const measure = () => { const el = refs.current[value], b = box.current; if (!el || !b) return; const a = el.getBoundingClientRect(), c = b.getBoundingClientRect();
      setR((old) => { prev.current = old; return { l: a.left - c.left + b.scrollLeft, w: a.width, t: a.top - c.top, h: a.height }; }); };
    React.useLayoutEffect(measure, [value, tabs.length]);
    React.useEffect(() => { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); });
    const right = prev.current && r && r.l > prev.current.l;
    const fast = '.22s cubic-bezier(.3,.7,.4,1)', slow = '.42s cubic-bezier(.3,.7,.4,1)';
    const trans = calm() ? 'none' : `left ${right ? slow : fast}, width ${right ? fast : slow}`;
    const under = variant === 'underline';
    return (
      <div ref={box} style={{ position: 'relative', display: 'flex', gap: under ? 0 : 8, flexWrap: under ? 'nowrap' : 'wrap', overflowX: under ? 'auto' : 'visible', ...style }}>
        {r && (under
          ? <span style={{ position: 'absolute', left: r.l, width: r.w, bottom: 0, height: 3, borderRadius: 3, background: T.blue, transition: trans }} />
          : <span style={{ position: 'absolute', left: r.l, top: r.t, width: r.w, height: r.h, borderRadius: 999, background: T.blue, boxShadow: '0 6px 16px rgba(20,87,230,.28)', transition: `${trans}, top .3s` }} />)}
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <button key={t.id} ref={(el) => (refs.current[t.id] = el)} onClick={() => onChange(t.id)}
              style={under
                ? { position: 'relative', flex: t.flex ? 1 : 'none', border: 'none', background: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 800, color: on ? T.blue : T.sub, padding: '12px 14px', whiteSpace: 'nowrap', transition: 'color .2s' }
                : { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, border: `1.5px solid ${on ? 'transparent' : T.line}`, background: on ? 'transparent' : '#fff', color: on ? '#fff' : T.ink, cursor: 'pointer', fontFamily: F, padding: '9px 14px', borderRadius: 999, fontSize: 13.5, fontWeight: 800, transition: 'color .2s, border-color .2s', zIndex: 1 }}>
              {t.icon && <Icon name={t.icon} size={16} color={on && !under ? '#fff' : (on ? T.blue : T.sub)} stroke={2.1} />}{t.label}
            </button>
          );
        })}
      </div>
    );
  }

  // Skeleton: a shimmering placeholder that hands off to real content.
  function Skeleton({ rows = 4, head = true }) {
    const bar = (w, h = 12) => <div className="adm-skel" style={{ width: w, height: h, borderRadius: 7 }} />;
    return (
      <div style={{ display: 'grid', gap: 16 }} aria-busy="true" aria-label="Loading">
        {head && <div style={{ display: 'flex', gap: 12 }}>{[0, 1, 2].map((i) => <div key={i} className="adm-skel" style={{ flex: 1, height: 78, borderRadius: 14 }} />)}</div>}
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="adm-skel" style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0 }} />
            <div style={{ flex: 1, display: 'grid', gap: 7 }}>{bar(`${62 - (i % 3) * 12}%`)}{bar(`${34 + (i % 2) * 10}%`, 10)}</div>
          </div>
        ))}
      </div>
    );
  }

  function IconBtn({ icon, onClick, title, tone = 'ink', size = 16 }) {
    const col = { ink: T.sub, danger: T.red, blue: T.blue }[tone];
    return (
      <button onClick={onClick} title={title} aria-label={title} className="adm-iconbtn" style={{ ...btnBase, width: 36, height: 36, padding: 0, background: '#fff', border: `1px solid ${T.line}`, color: col }}>
        <Icon name={icon} size={size} color={col} stroke={2.1} />
      </button>
    );
  }

  // ── Search input ─────────────────────────────────────────────────────────
  // Search expand: the field widens when you use it; Ctrl/⌘ + K jumps to it.
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  function Search({ value, onChange, placeholder, width = 280 }) {
    const [focus, setFocus] = React.useState(false);
    const ref = React.useRef(null);
    const wide = focus || !!value;
    const w = typeof width === 'number' ? (wide ? Math.round(width * 1.28) : width) : width;
    return (
      <div onClick={() => ref.current && ref.current.focus()} style={{ display: 'flex', alignItems: 'center', gap: 8, width: w, maxWidth: '100%', height: 42, border: `1.5px solid ${focus ? T.blue : T.line}`, borderRadius: 11, padding: '0 12px', background: '#fff', cursor: 'text',
        boxShadow: focus ? '0 0 0 4px rgba(20,87,230,.12)' : 'none', transition: calm() ? 'none' : `width .35s ${SPRING}, border-color .15s, box-shadow .2s` }}>
        <span style={{ display: 'flex', transform: focus && !calm() ? 'scale(1.12)' : 'none', transition: `transform .3s ${SPRING}` }}><Icon name="search" size={17} color={focus ? T.blue : T.sub} /></span>
        <input ref={ref} className="adm-search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          onKeyDown={(e) => { if (e.key === 'Escape') { onChange(''); e.currentTarget.blur(); } }}
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontFamily: F, fontSize: 14, color: T.ink, background: 'transparent' }} />
        {value ? <button onClick={() => onChange('')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: T.sub, padding: 0, display: 'flex' }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          : !focus && <span className="adm-kbd" style={{ fontSize: 11, fontWeight: 800, color: T.sub, border: `1px solid ${T.line}`, borderRadius: 6, padding: '2px 6px', whiteSpace: 'nowrap' }}>{isMac ? '⌘K' : 'Ctrl K'}</span>}
      </div>
    );
  }
  if (!window.__admSearchKey) {
    window.__admSearchKey = true;
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        const el = Array.from(document.querySelectorAll('input.adm-search')).find((x) => x.offsetParent !== null);
        if (el) { e.preventDefault(); el.focus(); el.select(); }
      }
    });
  }

  // ── Select / segmented filter ────────────────────────────────────────────
  function Select({ value, onChange, options, width }) {
    return (
      <div style={{ position: 'relative', width }}>
        <select value={value} onChange={(e) => onChange(e.target.value)}
          style={{ appearance: 'none', WebkitAppearance: 'none', width: '100%', height: 42, border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '0 38px 0 13px', fontFamily: F, fontSize: 14, fontWeight: 700, color: T.ink, background: '#fff', cursor: 'pointer', outline: 'none' }}>
          {options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
        </select>
        <span style={{ position: 'absolute', right: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
          <Icon name="chevronDown" size={16} color={T.sub} /></span>
      </div>
    );
  }

  // ── Table shell ─────────────────────────────────────────────────────────
  function Table({ columns, children }) {
    return (
      <div style={{ overflowX: 'auto', border: `1px solid ${T.line}`, borderRadius: 16, background: '#fff' }}>
        <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', fontFamily: F }}>
          <thead><tr>
            {columns.map((c, i) => <th key={i} style={{ textAlign: c.align || 'left', fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, padding: '13px 16px', borderBottom: `1px solid ${T.line}`, background: T.surface, whiteSpace: 'nowrap', width: c.width }}>{c.label}</th>)}
          </tr></thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    );
  }
  const Td = ({ children, align, style }) => <td style={{ padding: '13px 16px', fontSize: 13.5, color: T.ink, textAlign: align || 'left', verticalAlign: 'middle', ...style }}>{children}</td>;
  function Row({ children, onClick, i }) {
    return <tr onClick={onClick} style={{ borderBottom: `1px solid ${T.lineSoft}`, cursor: onClick ? 'pointer' : 'default', background: i % 2 ? '#FBFCFE' : '#fff', transition: 'background .12s' }}
      onMouseEnter={onClick ? (e) => (e.currentTarget.style.background = T.blueWash) : undefined}
      onMouseLeave={onClick ? (e) => (e.currentTarget.style.background = i % 2 ? '#FBFCFE' : '#fff') : undefined}>{children}</tr>;
  }

  function Empty({ icon = 'search', title, sub }) {
    return (
      <div style={{ textAlign: 'center', padding: '52px 20px', color: T.sub }}>
        <div style={{ width: 56, height: 56, borderRadius: 999, background: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}><Icon name={icon} size={26} color={T.faint} /></div>
        <div style={{ fontSize: 16, fontWeight: 800, color: T.ink }}>{title}</div>
        {sub && <div style={{ fontSize: 13.5, marginTop: 4 }}>{sub}</div>}
      </div>
    );
  }

  // ── Product thumbnail (image url or icon placeholder) ────────────────────
  function Thumb({ p, size = 40, radius = 9 }) {
    return (
      <div style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', flexShrink: 0, border: `1px solid ${T.line}`, background: T.surface }}>
        {p.image
          ? <img src={p.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={(e) => { e.target.style.display = 'none'; }} />
          : <window.ProductShot icon={p.icon || window.A_CAT_ICON[p.category] || 'box'} bg={T.surface} tint="#A6B4CC" pad={Math.round(size * 0.22)} />}
      </div>
    );
  }

  // ── Form fields ─────────────────────────────────────────────────────────
  const fieldCss = { width: '100%', border: `1.5px solid ${T.line}`, borderRadius: 11, padding: '11px 13px', fontSize: 14, fontFamily: F, color: T.ink, outline: 'none', background: '#fff', boxSizing: 'border-box' };
  const lblCss = { fontSize: 12.5, fontWeight: 800, color: T.ink, marginBottom: 6, display: 'block' };
  function Field({ label, children, hint, full }) {
    return (
      <div style={{ gridColumn: full ? '1 / -1' : 'auto' }}>
        <label style={lblCss}>{label}{hint && <span style={{ color: T.sub, fontWeight: 600 }}> · {hint}</span>}</label>
        {children}
      </div>
    );
  }
  const Input = (props) => <input {...props} style={{ ...fieldCss, ...(props.style || {}) }} />;
  const Textarea = (props) => <textarea {...props} style={{ ...fieldCss, resize: 'vertical', lineHeight: 1.5, ...(props.style || {}) }} />;

  // ── Modal shell ─────────────────────────────────────────────────────────
  // Panels open inline in the main content area (replacing the page view)
  // instead of as popups. A stack keeps nested panels working: only the top
  // one is visible; closing it reveals the one beneath, then the page.
  const PanelStack = (() => { let ids = []; const subs = new Set(); const emit = () => { document.body.classList.toggle('adm-panel-open', ids.length > 0); subs.forEach((f) => f(ids)); };
    return { push: (id) => { ids = [...ids, id]; emit(); }, pop: (id) => { ids = ids.filter((x) => x !== id); emit(); }, top: () => ids[ids.length - 1], sub: (f) => { subs.add(f); return () => subs.delete(f); } }; })();
  let panelSeq = 0;
  function Modal(props) {
    const host = document.getElementById('adm-panel-host');
    if (props.popup || !host) return <PopupModal {...props} />;
    return ReactDOM.createPortal(<InlinePanel {...props} />, host);
  }
  function InlinePanel({ title, sub, onClose, width = 640, children, footer }) {
    const idRef = React.useRef(null); if (idRef.current == null) idRef.current = ++panelSeq;
    const [top, setTop] = React.useState(true);
    const closeRef = React.useRef(onClose); closeRef.current = onClose;
    React.useLayoutEffect(() => {
      const id = idRef.current, y = window.scrollY;
      PanelStack.push(id);
      const off = PanelStack.sub(() => setTop(PanelStack.top() === id));
      setTop(true); window.scrollTo(0, 0);
      const onKey = (e) => { if (e.key === 'Escape' && PanelStack.top() === id) closeRef.current(); };
      window.addEventListener('keydown', onKey);
      return () => { off(); window.removeEventListener('keydown', onKey); PanelStack.pop(id); requestAnimationFrame(() => window.scrollTo(0, y)); };
    }, []);
    const inner = width < 900 ? 900 : 'none';
    return (
      <div style={{ display: top ? 'block' : 'none', background: '#fff', border: `1px solid ${T.line}`, borderRadius: 16, fontFamily: F, color: T.ink, animation: 'aFade .16s ease' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 22px', borderBottom: `1px solid ${T.line}` }}>
          <button onClick={onClose} title="Back" style={{ flexShrink: 0, height: 36, padding: '0 12px 0 9px', borderRadius: 10, border: `1px solid ${T.line}`, background: '#fff', color: T.sub, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>Back</button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.4 }}>{title}</div>
            {sub && <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, marginTop: 2 }}>{sub}</div>}
          </div>
        </div>
        <div style={{ padding: 22 }}><div style={{ maxWidth: inner }}>{children}</div></div>
        {footer && <div style={{ position: 'sticky', bottom: 0, zIndex: 5, borderTop: `1px solid ${T.line}`, padding: '15px 22px', background: T.surface, borderRadius: '0 0 16px 16px' }}>
          <div style={{ maxWidth: inner, display: 'flex', gap: 11, justifyContent: 'flex-end', alignItems: 'center' }}>{footer}</div></div>}
      </div>
    );
  }
  function PopupModal({ title, sub, onClose, width = 640, children, footer }) {
    React.useEffect(() => {
      const onKey = (e) => { if (e.key === 'Escape') onClose(); };
      window.addEventListener('keydown', onKey);
      document.body.style.overflow = 'hidden';
      return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }, []);
    return (
      <div onMouseDown={onClose} style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(11,26,51,.55)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '44px 20px', overflowY: 'auto', animation: 'aFade .16s ease' }}>
        <div onMouseDown={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: width, background: '#fff', borderRadius: 18, boxShadow: '0 28px 80px rgba(11,26,51,.42)', overflow: 'hidden', fontFamily: F, color: T.ink, display: 'flex', flexDirection: 'column', maxHeight: 'calc(100vh - 88px)', animation: 'aPop .2s cubic-bezier(.2,.9,.3,1.15)' }}>
          <div style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 14, padding: '17px 22px', borderBottom: `1px solid ${T.line}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 19, fontWeight: 800, letterSpacing: -0.4 }}>{title}</div>
              {sub && <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, marginTop: 2 }}>{sub}</div>}
            </div>
            <div style={{ flex: 1 }} />
            <button onClick={onClose} style={{ flexShrink: 0, width: 36, height: 36, borderRadius: 10, border: `1px solid ${T.line}`, background: '#fff', color: T.sub, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
          <div style={{ flex: '1 1 auto', overflowY: 'auto', padding: 22 }}>{children}</div>
          {footer && <div style={{ flex: '0 0 auto', borderTop: `1px solid ${T.line}`, padding: '15px 22px', display: 'flex', gap: 11, justifyContent: 'flex-end', background: T.surface }}>{footer}</div>}
        </div>
      </div>
    );
  }

  // ── Confirm dialog (store-driven) ────────────────────────────────────────
  const ConfirmStore = (() => { let cfg = null; const subs = new Set(); return { open: (c) => { cfg = c; subs.forEach((f) => f(cfg)); }, close: () => { cfg = null; subs.forEach((f) => f(null)); }, sub: (f) => { subs.add(f); return () => subs.delete(f); } }; })();
  function ConfirmHost() {
    const [cfg, setCfg] = React.useState(null);
    React.useEffect(() => ConfirmStore.sub(setCfg), []);
    if (!cfg) return null;
    return (
      <Modal popup title={cfg.title} sub={cfg.sub} width={420} onClose={ConfirmStore.close}
        footer={<React.Fragment>
          <Button variant="ghost" onClick={ConfirmStore.close}>Cancel</Button>
          {cfg.danger
            ? <HoldButton onConfirm={() => { cfg.onConfirm(); ConfirmStore.close(); }}>Hold to {String(cfg.confirmLabel || 'delete').toLowerCase()}</HoldButton>
            : <Button variant="primary" icon="check" onClick={() => { cfg.onConfirm(); ConfirmStore.close(); }}>{cfg.confirmLabel || 'Confirm'}</Button>}
        </React.Fragment>}>
        <div style={{ fontSize: 14, color: T.sub, fontWeight: 600, lineHeight: 1.55 }}>{cfg.body}</div>
        {cfg.danger && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, fontSize: 12.5, fontWeight: 700, color: T.red, background: T.redWash, borderRadius: 10, padding: '9px 12px' }}>
          <Icon name="shield" size={15} color={T.red} stroke={2.2} />Press and hold the button for 1 second to confirm.</div>}
      </Modal>
    );
  }

  // ── Toast host ─────────────────────────────────────────────────────────
  const tone = { ok: T.green, warn: T.amber, error: T.red, info: T.blue };
  function ToastHost() {
    const list = window.useToasts();
    return (
      <div style={{ position: 'fixed', right: 22, bottom: 22, zIndex: 3000, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end', pointerEvents: 'none' }}>
        {list.map((t) => (
          <div key={t.id} style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'flex-start', gap: 12, width: 330, background: '#fff', border: `1px solid ${T.line}`, borderLeft: `4px solid ${tone[t.tone]}`, borderRadius: 12, padding: '13px 14px', boxShadow: '0 12px 32px rgba(11,26,51,.18)', fontFamily: F, animation: 'aToast .26s cubic-bezier(.2,.9,.3,1.1)' }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, background: tone[t.tone] + '1f', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={t.icon} size={17} color={tone[t.tone]} stroke={2.2} /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {t.title && <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>{t.title}</div>}
              <div style={{ fontSize: 12.5, fontWeight: 600, color: T.sub, lineHeight: 1.4, marginTop: t.title ? 2 : 0 }}>{t.msg}</div>
            </div>
            <button onClick={() => window.ToastStore.dismiss(t.id)} style={{ border: 'none', background: 'none', color: T.sub, cursor: 'pointer', padding: 2, display: 'flex', flexShrink: 0 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        ))}
      </div>
    );
  }

  if (!document.getElementById('admin-anim')) {
    const s = document.createElement('style'); s.id = 'admin-anim';
    s.textContent = '@keyframes aFade{from{opacity:0}to{opacity:1}}@keyframes aPop{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}@keyframes aToast{from{opacity:0;transform:translateX(40px)}to{opacity:1;transform:none}}@keyframes aBar{from{width:0}}@keyframes aMenu{from{opacity:0;transform:scale(.9) translateY(-6px)}to{opacity:1;transform:none}}@keyframes aShim{from{background-position:100% 50%}to{background-position:0 50%}}@keyframes aSpin{to{transform:rotate(360deg)}}'
      + '.adm-skel{background:linear-gradient(90deg,#EDF1F7 25%,#F9FBFE 37%,#EDF1F7 63%);background-size:400% 100%;animation:aShim 1.4s ease infinite}'
      + '.adm-spin{width:14px;height:14px;border-radius:50%;border:2.4px solid currentColor;border-right-color:transparent;animation:aSpin .7s linear infinite;display:inline-block}'
      + '.adm-btn:active{transform:scale(.97)!important}.adm-menu{animation:aMenu .2s cubic-bezier(.34,1.56,.64,1)}'
      + '@keyframes aPulse{0%{box-shadow:0 0 0 0 rgba(31,170,89,.45)}35%{transform:scale(1.04)}100%{transform:none;box-shadow:0 0 0 12px rgba(31,170,89,0)}}.adm-done{animation:aPulse .45s cubic-bezier(.34,1.56,.64,1)}'
      + '@keyframes aSwap{from{opacity:0;transform:scale(.6);filter:blur(4px)}to{opacity:1;transform:none;filter:none}}.adm-swap{animation:aSwap .22s ease-out}'
      + '@media (pointer: coarse){.adm-iconbtn{width:44px!important;height:44px!important}}'
      + '@media (prefers-reduced-motion: reduce){.adm-skel,.adm-spin,.adm-menu,.adm-done,.adm-swap{animation:none}.adm-btn:active{transform:none!important}}';
    document.head.appendChild(s);
  }

  // v57 "pulse to confirm": when an action reports success (green toast), the
  // button that started it pulses once, so the eye lands where the user acted.
  if (!window.__admPulseHook) {
    window.__admPulseHook = true;
    let last = null, at = 0;
    document.addEventListener('pointerdown', (e) => { const b = e.target && e.target.closest && e.target.closest('button'); if (b) { last = b; at = Date.now(); } }, true);
    const hook = () => {
      const TS = window.ToastStore; if (!TS || TS.__pulse) return;
      const orig = TS.push;
      TS.push = (msg, opts = {}) => {
        try {
          if ((opts.tone || 'ok') === 'ok' && last && Date.now() - at < 2500 && document.contains(last) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const b = last; b.classList.remove('adm-done'); void b.offsetWidth; b.classList.add('adm-done'); setTimeout(() => b.classList.remove('adm-done'), 520);
          }
        } catch (e) {}
        return orig(msg, opts);
      };
      TS.__pulse = true;
    };
    hook(); setTimeout(hook, 0); window.addEventListener('load', hook);
  }


  // ── Product picker: a text input that suggests catalogue products as you
  // type (name, SKU or brand). Picking one calls onPick(product); typing
  // anything else still works as free text.
  const pnorm = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function ProductInput({ value, onChange, onPick, placeholder, style, minWidth = 440 }) {
    const d = window.useData ? window.useData() : { products: [] };
    const [open, setOpen] = React.useState(false);
    const [hi, setHi] = React.useState(0);
    const [rect, setRect] = React.useState(null);
    const ref = React.useRef(null);
    const q = pnorm(value);
    const results = React.useMemo(() => {
      if (q.length < 2) return [];
      const toks = q.split(' ');
      const out = [];
      (d.products || []).forEach((p) => {
        const name = pnorm(p.name), sku = pnorm(p.sku), brand = pnorm(p.brand);
        const hay = name + ' ' + sku + ' ' + brand;
        if (!toks.every((t) => hay.includes(t))) return;
        let score = (name === q ? -1 : sku === q ? 0 : sku.startsWith(q) ? 1 : name.startsWith(q) ? 2 : 3);
        // "18" should prefer 18A over 185A: numbers that match a whole number rank higher.
        toks.forEach((t) => { if (/^\d+$/.test(t) && !new RegExp('(^|[^0-9])' + t + '([^0-9]|$)').test(hay)) score += 2; });
        out.push([score, name.length, p]);
      });
      out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return out.slice(0, 8).map((x) => x[2]);
    }, [q, d.products]);
    const exact = results.length === 1 && pnorm(results[0].name) === q;
    const show = open && results.length > 0 && !exact && rect;
    const place = () => { if (ref.current) setRect(ref.current.getBoundingClientRect()); };
    React.useEffect(() => {
      if (!open) return; place();
      const h = () => place();
      window.addEventListener('scroll', h, true); window.addEventListener('resize', h);
      return () => { window.removeEventListener('scroll', h, true); window.removeEventListener('resize', h); };
    }, [open, value]);
    const pick = (p) => { setOpen(false); onPick && onPick(p); };
    const onKey = (e) => {
      if (!show) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(results.length - 1, h + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(results[Math.min(hi, results.length - 1)]); }
      else if (e.key === 'Escape') { setOpen(false); }
    };
    const w = rect ? Math.max(rect.width, minWidth) : 0;
    const left = rect ? Math.max(8, Math.min(rect.left, window.innerWidth - w - 8)) : 0;
    const below = rect ? window.innerHeight - rect.bottom > 260 : true;
    const price = (p) => (window.A_priceOf ? window.A_priceOf(p) : (p.salePrice || p.regularPrice)) || 0;
    return (
      <React.Fragment>
        <input ref={ref} value={value || ''} placeholder={placeholder} autoComplete="off" style={style}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 160)} onKeyDown={onKey} />
        {show && ReactDOM.createPortal(
          <div style={{ position: 'fixed', left, width: w, ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }), maxHeight: 300, overflowY: 'auto', zIndex: 10000,
            background: '#fff', border: `1px solid ${T.line}`, borderRadius: 12, boxShadow: '0 16px 40px rgba(11,26,51,.18)', fontFamily: F, padding: 4, transformOrigin: below ? 'top left' : 'bottom left' }} className="adm-menu">
            <div style={{ fontSize: 11, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, padding: '6px 10px 4px' }}>Products — click to fill</div>
            {results.map((p, i) => (
              <div key={p.id || p.sku || i} onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setHi(i)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', borderRadius: 9, cursor: 'pointer', background: i === hi ? T.blueWash : '#fff' }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, border: `1px solid ${T.lineSoft}`, background: '#fff', flexShrink: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {p.image ? <img src={p.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>{[p.brand, p.sku].filter(Boolean).join(' · ')}</div>
                </div>
                {price(p) > 0 && <div style={{ fontSize: 12.5, fontWeight: 800, color: T.ink, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{Number(price(p)).toLocaleString('en-US')}</div>}
              </div>
            ))}
          </div>, document.body)}
      </React.Fragment>
    );
  }

  Object.assign(window, { Switch, HoldButton, GlideTabs, Skeleton, ProductInput, Pill, TagChip, PageHead, Card, Button, IconBtn, Search, Select, Table, Td, Row, Empty, Thumb, Field, Input, Textarea, Modal, ConfirmStore, ConfirmHost, ToastHost, A_field: fieldCss, A_lbl: lblCss });
})();
