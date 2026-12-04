// monitor.jsx — "Visitors": who is online right now (staff, clients, visitors)
// and website visitor analytics, from the server (/api/online, /api/analytics).
// Also exports KG_useOnline for the Employees page (online / last seen).
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;
  const { Card, PageHead, Button, Search, Select, Table, Td, Row, Empty, ToastStore } = window;

  // Grantable to staff (Employees › permissions).
  if (Array.isArray(window.A_MODULES) && !window.A_MODULES.includes('Visitors')) {
    const i = window.A_MODULES.indexOf('Notifications');
    window.A_MODULES.splice(i >= 0 ? i : window.A_MODULES.length, 0, 'Visitors');
  }

  const hdrs = () => {
    const h = { 'content-type': 'application/json' };
    try { const t = localStorage.getItem('pps_sync_token') || localStorage.getItem('pps_staff_token'); if (t) h['x-admin-token'] = t; } catch (e) {}
    return h;
  };
  const getJSON = (u) => fetch(u, { cache: 'no-store', headers: hdrs() }).then((r) => (r.status === 401 ? Promise.reject(401) : r.ok ? r.json() : Promise.reject(r.status)));

  const ago = (t, now) => {
    if (!t) return '—';
    const s = Math.max(0, Math.round(((now || Date.now()) - t) / 1000));
    if (s < 60) return 'just now'; const m = Math.round(s / 60); if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; const d = Math.round(h / 24); return d + ' day' + (d === 1 ? '' : 's') + ' ago';
  };
  const dur = (a, b) => { const m = Math.max(0, Math.round((b - a) / 60000)); return m < 1 ? '< 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const when = (t) => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const flag = (cc) => (cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : '');
  const place = (r) => [r.city, r.country].filter(Boolean).join(', ');
  const pageName = (p) => { p = String(p || '/'); if (/^\/admin/.test(p)) { const h = p.split('#')[1]; return 'Admin console' + (h ? ' · ' + h.replace(/^\/?/, '') : ''); } if (p === '/' || p === '/index.html') return 'Home'; return p.replace(/^\//, '').replace(/^#\/?/, '') || 'Home'; };
  const refHost = (r) => { try { return r ? new URL(r).host.replace(/^www\./, '') : 'Direct'; } catch (e) { return r || 'Direct'; } };

  // ── Shared online poller (one request every 10 s for the whole console) ──
  const OnlineStore = (() => {
    let data = null, err = null, timer = null; const subs = new Set();
    const load = () => getJSON('/api/online').then((d) => { data = d; err = null; }).catch((e) => { err = e; })
      .then(() => subs.forEach((f) => f({ data, err })));
    return {
      sub: (f) => { subs.add(f); if (!timer) { load(); timer = setInterval(load, 10000); } f({ data, err }); return () => { subs.delete(f); if (!subs.size) { clearInterval(timer); timer = null; } }; },
      refresh: load,
    };
  })();
  function useOnline() { const [s, set] = React.useState({ data: null, err: null }); React.useEffect(() => OnlineStore.sub(set), []); return s; }

  // ── Small UI pieces ──────────────────────────────────────────────────────
  const KIND = {
    staff: { label: 'Staff', c: '#7C3AED', b: '#F1EAFE' },
    client: { label: 'Client', c: T.green, b: T.greenWash },
    visitor: { label: 'Visitor', c: T.blueDk || T.blue, b: T.blueWash },
  };
  const KindPill = ({ k }) => { const x = KIND[k] || KIND.visitor; return <span style={{ fontSize: 11.5, fontWeight: 800, color: x.c, background: x.b, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>{x.label}</span>; };
  const Dot = ({ on }) => <span style={{ width: 9, height: 9, borderRadius: 999, background: on ? T.green : T.line, display: 'inline-block', boxShadow: on ? `0 0 0 3px ${T.greenWash}` : 'none', flexShrink: 0 }} />;
  function Stat({ label, value, sub, color, live }) {
    return (
      <Card style={{ padding: '15px 17px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.5 }}>{live && <Dot on />}{label}</div>
        <div style={{ fontSize: 26, fontWeight: 800, color: color || T.ink, marginTop: 6, letterSpacing: -0.5, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
        {sub && <div style={{ fontSize: 12, fontWeight: 600, color: T.faint, marginTop: 3 }}>{sub}</div>}
      </Card>
    );
  }
  function BarList({ title, rows, fmt }) {
    const max = Math.max(1, ...rows.map((r) => r.n));
    return (
      <Card style={{ padding: '15px 17px' }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink, marginBottom: 10 }}>{title}</div>
        {rows.length === 0 ? <div style={{ fontSize: 12.5, color: T.faint, fontWeight: 600 }}>No data yet</div> : rows.map((r) => (
          <div key={r.k} style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, fontWeight: 700, color: T.ink }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fmt ? fmt(r.k) : r.k}</span><span style={{ color: T.sub, fontVariantNumeric: 'tabular-nums' }}>{r.n}</span></div>
            <div style={{ height: 6, background: T.surface, borderRadius: 99, marginTop: 4 }}><div style={{ width: (r.n / max) * 100 + '%', height: 6, background: T.blue, borderRadius: 99 }} /></div>
          </div>
        ))}
      </Card>
    );
  }
  function DayChart({ series, from, days }) {
    const map = {}; (series || []).forEach((s) => { map[Math.round(s.day / 864e5)] = s; });
    const pts = []; for (let i = 0; i < days; i++) { const t = from + i * 864e5; const s = map[Math.round(t / 864e5)] || { visits: 0, unique: 0 }; pts.push({ t, v: s.visits, u: s.unique }); }
    const max = Math.max(1, ...pts.map((p) => p.v));
    const W = 760, H = 170, pad = 26, padR = 18, bw = (W - pad - padR) / pts.length;
    return (
      <Card style={{ padding: '15px 17px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>Visits per day</div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: T.sub }}><i style={{ width: 10, height: 10, borderRadius: 3, background: T.blue, display: 'inline-block' }} />Visits</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: T.sub }}><i style={{ width: 10, height: 3, background: T.amber, display: 'inline-block' }} />Unique visitors</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H + 22}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0, 0.5, 1].map((g) => <g key={g}><line x1={pad} x2={W - padR} y1={H - g * (H - 10)} y2={H - g * (H - 10)} stroke={T.lineSoft || '#EDF1F7'} /><text x={pad - 6} y={H - g * (H - 10) + 4} fontSize="10" textAnchor="end" fill={T.faint}>{Math.round(max * g)}</text></g>)}
          {pts.map((p, i) => { const h = (p.v / max) * (H - 10); return <rect key={i} x={pad + i * bw + bw * 0.18} y={H - h} width={bw * 0.64} height={Math.max(0, h)} rx="2" fill={T.blue} opacity={i === pts.length - 1 ? 1 : 0.85}><title>{new Date(p.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}: {p.v} visits, {p.u} unique</title></rect>; })}
          <polyline fill="none" stroke={T.amber} strokeWidth="2" points={pts.map((p, i) => `${pad + i * bw + bw / 2},${H - (p.u / max) * (H - 10)}`).join(' ')} />
          {pts.map((p, i) => (i % Math.ceil(pts.length / 10) === 0 || i === pts.length - 1) && <text key={'l' + i} x={pad + i * bw + bw / 2} y={H + 15} fontSize="10" textAnchor="middle" fill={T.faint}>{new Date(p.t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</text>)}
        </svg>
      </Card>
    );
  }

  // ── CSV ──────────────────────────────────────────────────────────────────
  function csv(name, head, rows) {
    const e = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const blob = new Blob(['﻿' + [head, ...rows].map((r) => r.map(e).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 200);
    ToastStore.push(name + ' downloaded.', { title: 'Export ready', icon: 'download', tone: 'ok' });
  }

  // ════════════════════════════ ONLINE NOW ════════════════════════════════
  function OnlineNow() {
    const { data, err } = useOnline();
    const [kind, setKind] = React.useState('All');
    if (err === 401) return <Card><Empty icon="lock" title="Not connected" sub="Sign in again, or enter the admin password in Settings › Cloud sync, to see live data." /></Card>;
    if (!data) return <Card><Empty icon="clock" title="Loading live data…" /></Card>;
    const now = data.now, on = data.online || [];
    const by = (k) => on.filter((x) => x.kind === k);
    const list = kind === 'All' ? on : on.filter((x) => x.kind === kind.toLowerCase());
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <Stat live label="Online now" value={on.length} sub="active in the last minute" color={T.green} />
          <Stat label="Staff online" value={by('staff').length} sub={by('staff').map((x) => x.name).filter(Boolean).slice(0, 3).join(', ') || '—'} />
          <Stat label="Clients online" value={by('client').length} sub="signed-in customers" />
          <Stat label="Visitors online" value={by('visitor').length} sub="not signed in" />
        </div>
        <Card pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '14px 16px', borderBottom: `1px solid ${T.line}` }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: T.ink }}>Who is online</div>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.faint }}>updates every 10 seconds</span>
            <div style={{ flex: 1 }} />
            <Select value={kind} onChange={setKind} options={['All', 'Staff', 'Client', 'Visitor']} width={140} />
          </div>
          {list.length === 0 ? <Empty icon="user" title="Nobody online right now" sub="People appear here within 30 seconds of opening the website or admin." /> : (
            <Table columns={[{ label: 'Who' }, { label: 'Type' }, { label: 'Viewing' }, { label: 'Location' }, { label: 'Device' }, { label: 'On site', align: 'right' }]}>
              {list.map((x, i) => (
                <Row key={x.sid} i={i}>
                  <Td><div style={{ display: 'flex', alignItems: 'center', gap: 9 }}><Dot on /><div><div style={{ fontWeight: 800 }}>{x.name || (x.kind === 'visitor' ? 'Anonymous visitor' : '—')}</div>{x.email && <div style={{ fontSize: 12, color: T.sub, fontWeight: 600 }}>{x.email}</div>}</div></div></Td>
                  <Td><KindPill k={x.kind} /></Td>
                  <Td style={{ fontWeight: 700 }}>{pageName(x.path)}</Td>
                  <Td style={{ fontWeight: 600 }}>{flag(x.country)} {place(x) || '—'}</Td>
                  <Td style={{ fontWeight: 600, color: T.sub }}>{[x.device, x.browser, x.os].filter(Boolean).join(' · ')}</Td>
                  <Td align="right" style={{ fontWeight: 700, color: T.sub, whiteSpace: 'nowrap' }}>{dur(x.first_at, now)}</Td>
                </Row>
              ))}
            </Table>
          )}
        </Card>
      </div>
    );
  }

  // ════════════════════════════ VISITOR REPORT ════════════════════════════
  function VisitorReport() {
    const [days, setDays] = React.useState(30);
    const [d, setD] = React.useState(null);
    const [err, setErr] = React.useState(null);
    const [q, setQ] = React.useState('');
    const [kind, setKind] = React.useState('All');
    const load = React.useCallback(() => getJSON('/api/analytics?days=' + days).then((x) => { setD(x); setErr(null); }).catch((e) => setErr(e)), [days]);
    React.useEffect(() => { setD(null); load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
    if (err === 401) return <Card><Empty icon="lock" title="Not connected" sub="Sign in again, or enter the admin password in Settings › Cloud sync." /></Card>;
    if (err) return <Card><Empty icon="minus" title="Could not load visitor data" sub="The server may still be updating. Try again in a minute." /></Card>;
    if (!d) return <Card><Empty icon="clock" title="Loading visitor data…" /></Card>;
    const term = q.trim().toLowerCase();
    const rows = d.recent.filter((r) => (kind === 'All' || r.kind === kind.toLowerCase())
      && (!term || [r.name, r.email, r.city, r.country, r.path, r.ref, r.browser, r.os, r.device].join(' ').toLowerCase().includes(term)));
    const exp = () => csv('kavogrid-visitors-' + days + 'd.csv', ['Date & time', 'Type', 'Name', 'Email', 'Page', 'Came from', 'City', 'Region', 'Country', 'Device', 'Browser', 'OS', 'Language', 'Screen', 'Visitor ID'],
      rows.map((r) => [new Date(r.at).toISOString(), r.kind || 'visitor', r.name, r.email, r.path, refHost(r.ref), r.city, r.region, r.country, r.device, r.browser, r.os, r.lang, r.screen, r.vid]));
    return (
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
          <Stat label="Visits today" value={d.today.visits} sub={d.today.unique + ' unique visitor' + (d.today.unique === 1 ? '' : 's')} color={T.blue} />
          <Stat label="Last 7 days" value={d.week.visits} sub={d.week.unique + ' unique'} />
          <Stat label={'Last ' + days + ' days'} value={d.period.visits} sub={d.period.unique + ' unique'} />
          <Stat label="Signed-in clients" value={d.clients.length} sub={'visited in ' + days + ' days'} color={T.green} />
        </div>
        <DayChart series={d.series} from={d.from} days={d.days} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          <BarList title="Top pages" rows={d.pages} fmt={pageName} />
          <BarList title="Countries" rows={d.countries} fmt={(k) => flag(k) + ' ' + k} />
          <BarList title="Cities" rows={d.cities} />
          <BarList title="Came from" rows={Object.values(d.refs.reduce((m, r) => { const k = refHost(r.k); m[k] = { k, n: (m[k] ? m[k].n : 0) + r.n }; return m; }, {})).sort((a, b) => b.n - a.n)} />
          <BarList title="Devices" rows={d.devices} />
          <BarList title="Browsers" rows={d.browsers} />
        </div>
        {d.clients.length > 0 && (
          <Card pad={0} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: `1px solid ${T.line}`, fontSize: 15.5, fontWeight: 800 }}>Clients who visited</div>
            <Table columns={[{ label: 'Client' }, { label: 'Visits', align: 'right' }, { label: 'Last visit', align: 'right' }]}>
              {d.clients.map((c, i) => <Row key={c.email} i={i}><Td><div style={{ fontWeight: 800 }}>{c.name || c.email}</div><div style={{ fontSize: 12, color: T.sub, fontWeight: 600 }}>{c.email}</div></Td><Td align="right" style={{ fontWeight: 800 }}>{c.n}</Td><Td align="right" style={{ color: T.sub, fontWeight: 600 }}>{ago(c.last, d.now)}</Td></Row>)}
            </Table>
          </Card>
        )}
        <Card pad={0} style={{ overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '14px 16px', borderBottom: `1px solid ${T.line}` }}>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: T.ink }}>Visit log</div>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.faint }}>latest {d.recent.length}</span>
            <div style={{ flex: 1 }} />
            <Search value={q} onChange={setQ} placeholder="Search city, page, client…" width={240} />
            <Select value={kind} onChange={setKind} options={['All', 'Client', 'Visitor']} width={130} />
            <Select value={String(days)} onChange={(v) => setDays(Number(v))} options={[{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} width={120} />
            <Button size="sm" variant="dark" icon="download" onClick={exp}>Export CSV</Button>
          </div>
          {rows.length === 0 ? <Empty icon="search" title="No visits match" /> : (
            <Table columns={[{ label: 'When' }, { label: 'Who' }, { label: 'Page' }, { label: 'Came from' }, { label: 'Location' }, { label: 'Device' }]}>
              {rows.map((r, i) => (
                <Row key={r.id} i={i}>
                  <Td style={{ whiteSpace: 'nowrap', fontWeight: 600, color: T.sub }}>{when(r.at)}</Td>
                  <Td>{r.email ? <div><div style={{ fontWeight: 800 }}>{r.name || r.email}</div><div style={{ fontSize: 12, color: T.sub, fontWeight: 600 }}>{r.email}</div></div> : <KindPill k="visitor" />}</Td>
                  <Td style={{ fontWeight: 700 }}>{pageName(r.path)}</Td>
                  <Td style={{ fontWeight: 600, color: T.sub }}>{refHost(r.ref)}</Td>
                  <Td style={{ fontWeight: 600 }}>{flag(r.country)} {place(r) || '—'}</Td>
                  <Td style={{ fontWeight: 600, color: T.sub }}>{[r.device, r.browser, r.os].filter(Boolean).join(' · ')}</Td>
                </Row>
              ))}
            </Table>
          )}
        </Card>
        <div style={{ fontSize: 12, fontWeight: 600, color: T.faint, lineHeight: 1.6 }}>
          Location is approximate (from the visitor’s internet connection). Names and emails appear only for clients signed in to their kavogrid.org account. Visit records are kept for 90 days.
        </div>
      </div>
    );
  }

  function AdminVisitors() {
    const [tab, setTab] = React.useState('online');
    const TABS = [{ id: 'online', label: 'Online now', icon: 'clock' }, { id: 'report', label: 'Visitor report', icon: 'filter' }];
    return (
      <div>
        <PageHead title="Visitors" sub="Live activity on kavogrid.org and the admin console" />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          {TABS.map((t) => {
            const on = t.id === tab;
            return <button key={t.id} onClick={() => setTab(t.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: `1.5px solid ${on ? T.blue : T.line}`, background: on ? T.blue : '#fff', color: on ? '#fff' : T.ink, cursor: 'pointer', fontFamily: F, padding: '9px 14px', borderRadius: 999, fontSize: 13.5, fontWeight: 800 }}>
              <Icon name={t.icon} size={16} color={on ? '#fff' : T.sub} stroke={2.1} />{t.label}</button>;
          })}
        </div>
        {tab === 'online' ? <OnlineNow /> : <VisitorReport />}
      </div>
    );
  }

  Object.assign(window, { AdminVisitors, KG_useOnline: useOnline, KG_OnlineStore: OnlineStore, KG_ago: ago, KG_apiHeaders: hdrs });
})();
