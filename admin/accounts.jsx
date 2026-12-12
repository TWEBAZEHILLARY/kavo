// accounts.jsx — Accounts: a simple Tally-style book for KAVO Grid.
// Record sales invoices, local purchases and expenses with their invoice /
// receipt numbers and EFRIS FDN (Fiscal Document Number). The module totals
// everything per month and per financial year and prepares working figures
// for the URA VAT return, withholding tax and income tax.
// Stored in pps_accounts (entries) and pps_accounts_cfg (settings) — both
// admin-only keys on the server.
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;
  const { Card, PageHead, Button, IconBtn, Search, Select, Table, Td, Row, Empty, Field, Input, Textarea,
    Modal, ConfirmStore, ToastStore, useAuth, A_uid } = window;

  // Make "Accounts" grantable to staff accounts (Employees › permissions).
  if (Array.isArray(window.A_MODULES) && !window.A_MODULES.includes('Accounts')) {
    const i = window.A_MODULES.indexOf('Notifications');
    window.A_MODULES.splice(i >= 0 ? i : window.A_MODULES.length, 0, 'Accounts');
  }

  // ── Helpers ──────────────────────────────────────────────────────────────
  const r0 = (n) => Math.round(Number(n) || 0);
  const ugx = (n) => 'UGX ' + r0(n).toLocaleString('en-US');
  const num = (n) => r0(n).toLocaleString('en-US');
  const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const monthOf = (iso) => String(iso || '').slice(0, 7);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthLabel = (ym) => { const [y, m] = String(ym).split('-'); return m ? MONTHS[Number(m) - 1] + ' ' + y : ym; };
  const shortDate = (iso) => { const d = new Date(iso); return isNaN(d) ? (iso || '') : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); };
  const addMonths = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
  // Uganda's financial year runs 1 July – 30 June. fyOf('2026-12') -> 2026 (= FY 2026/27).
  const fyOf = (ym) => { const [y, m] = ym.split('-').map(Number); return m >= 7 ? y : y - 1; };
  const fyLabel = (y) => `FY ${y}/${String(y + 1).slice(2)}`;
  const fyMonths = (y) => Array.from({ length: 12 }, (_, i) => addMonths(y + '-07', i));
  const dueDate = (ym) => { const n = addMonths(ym, 1); return n + '-15'; };
  const daysTo = (iso) => Math.ceil((new Date(iso + 'T23:59:59').getTime() - Date.now()) / 86400000);
  const norm = (v) => String(v || '').trim().toLowerCase();

  const TYPES = {
    sale: { label: 'Sales invoice', short: 'Sale', party: 'Customer', doc: 'Invoice no.', color: T.green, wash: T.greenWash },
    purchase: { label: 'Local purchase', short: 'Purchase', party: 'Supplier', doc: 'Supplier invoice / receipt no.', color: T.blue, wash: T.blueWash },
    expense: { label: 'Expense', short: 'Expense', party: 'Paid to', doc: 'Receipt no.', color: T.amberInk || '#9A6700', wash: '#FFF3DC' },
  };
  const VAT_MODES = [
    { value: 'incl', label: 'Standard 18% — amount includes VAT' },
    { value: 'excl', label: 'Standard 18% — amount excludes VAT' },
    { value: 'zero', label: 'Zero-rated (0%)' },
    { value: 'exempt', label: 'Exempt' },
    { value: 'none', label: 'No VAT charged' },
  ];
  const PAY = ['Paid', 'Unpaid', 'Part paid'];
  const METHODS = ['Cash', 'Mobile Money', 'Bank Transfer', 'Cheque', 'Card', 'Credit'];

  // ── Stores ───────────────────────────────────────────────────────────────
  const KEY = 'pps_accounts', CFG_KEY = 'pps_accounts_cfg';
  const CFG_DEFAULT = {
    vatRegistered: null, vatRate: 18, whtRate: 6, tin: '1059988191', vatFrom: '',
    saleCats: ['Goods', 'Panel building / installation', 'Services', 'Other income'],
    purchaseCats: ['Stock for resale', 'Materials for jobs', 'Equipment / assets', 'Other purchases'],
    expenseCats: ['Rent', 'Salaries & wages', 'Transport & fuel', 'Electricity & water', 'Airtime & internet', 'Advertising', 'Bank charges', 'Repairs & maintenance', 'Stationery & printing', 'Licences & fees', 'Professional fees', 'Meals & entertainment', 'Other expenses'],
    fy: {}, // { 2026: { opening: 0, closing: 0, provisional: 0 } }
  };
  const mkStore = (key, fallback, shape) => {
    const read = () => { try { const r = JSON.parse(localStorage.getItem(key) || 'null'); return shape(r) ? r : fallback(); } catch (e) { return fallback(); } };
    let v = read(); const subs = new Set();
    const emit = () => subs.forEach((f) => f(v));
    const persist = () => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { ToastStore.push('Could not save — browser storage is full.', { title: 'Not saved', icon: 'lock', tone: 'error' }); } };
    window.addEventListener('pps-sync', (e) => { if (e.detail && e.detail.key === key) { v = read(); emit(); } });
    return { get: () => v, set: (nv) => { v = nv; persist(); emit(); }, sub: (f) => { subs.add(f); return () => subs.delete(f); } };
  };
  const EntryStore = mkStore(KEY, () => [], Array.isArray);
  const CfgStore = mkStore(CFG_KEY, () => ({ ...CFG_DEFAULT }), (r) => r && typeof r === 'object' && !Array.isArray(r));
  const getCfg = () => ({ ...CFG_DEFAULT, ...CfgStore.get() });
  const saveEntry = (x) => { const l = EntryStore.get().slice(); const i = l.findIndex((y) => y.id === x.id); x = { ...x, updatedAt: new Date().toISOString() }; if (i >= 0) l[i] = x; else l.unshift(x); EntryStore.set(l); return x; };
  const removeEntry = (id) => EntryStore.set(EntryStore.get().filter((x) => x.id !== id));
  const useStore = (S) => { const [v, set] = React.useState(S.get()); React.useEffect(() => S.sub(set), []); return v; };
  const useCfg = () => { useStore(CfgStore); return getCfg(); };

  // EFRIS-invoiced delivery notes count as sales automatically (no retyping).
  // A delivery can carry several EFRIS documents: invoices (e.g. split
  // invoicing) and credit notes (to cancel an invoice raised by mistake).
  const useDeliveryList = () => (window.useDeliveries ? window.useDeliveries() : []);
  const efrisDocs = (x) => {
    const e = x && x.efris; if (!e || !e.invoiced) return [];
    if (Array.isArray(e.invoices)) return e.invoices;
    return [{ id: 'i1', kind: 'invoice', date: e.date, invoiceNo: e.invoiceNo, fdn: e.fdn, amount: e.amount, vatMode: e.vatMode, tin: e.tin, whtOn: e.whtOn, whtRate: e.whtRate }];
  };
  // Signals that a delivery may have been invoiced twice.
  function doubleCheck(x, expected) {
    const docs = efrisDocs(x);
    const inv = docs.filter((d) => d.kind !== 'credit'), cr = docs.filter((d) => d.kind === 'credit');
    const net = inv.reduce((t, d) => t + (Number(d.amount) || 0), 0) - cr.reduce((t, d) => t + (Number(d.amount) || 0), 0);
    const same = inv.some((a, i) => inv.some((b, j) => j > i && Math.abs((Number(a.amount) || 0) - (Number(b.amount) || 0)) < 1));
    const over = expected > 0 && net > expected * 1.01 + 1;
    return { count: inv.length, credits: cr.length, net, same: same && cr.length === 0, over, expected, flag: (same && cr.length === 0) || over };
  }
  function deliveryEntries(x, cfg) {
    return efrisDocs(x).map((d) => {
      const sign = d.kind === 'credit' ? -1 : 1;
      const vatMode = cfg.vatRegistered === false ? 'none' : (d.vatMode || 'incl');
      const base = { id: 'dn:' + x.id + ':' + d.id, dnId: x.id, source: 'delivery', kind: d.kind || 'invoice', type: 'sale', date: d.date || x.date, party: (x.client && x.client.company) || '—',
        tin: d.tin != null && d.tin !== '' ? d.tin : ((x.client && x.client.tin) || ''), docNo: (d.kind === 'credit' ? 'Credit note ' : '') + (d.invoiceNo || x.number), fdn: d.fdn || '', category: 'Goods',
        description: (d.kind === 'credit' ? 'Credit note on delivery ' : 'Delivery note ') + x.number, vatMode, amount: sign * (Number(d.amount) || 0), whtOn: d.kind !== 'credit' && !!d.whtOn,
        whtRate: Number(d.whtRate) || Number(cfg.whtRate) || 6, payStatus: '', method: '', createdAt: x.createdAt || '' };
      return { ...base, ...calc(base, cfg) };
    });
  }
  function useAllEntries() {
    const list = useStore(EntryStore);
    const dns = useDeliveryList();
    const cfg = useCfg();
    return React.useMemo(() => [...list, ...dns.filter((x) => x && x.efris && x.efris.invoiced).flatMap((x) => deliveryEntries(x, cfg))], [list, dns, cfg.vatRegistered, cfg.vatRate, cfg.whtRate]);
  }
  // Expected value of a delivery (from its quotation, via the ledger).
  function useDeliveryValues() {
    const ledger = window.KG_useLedger ? window.KG_useLedger() : null;
    return React.useMemo(() => { const m = {}; ((ledger && ledger.invoices) || []).forEach((i) => { if (i.type === 'dn' && i.id) m[i.id] = Math.round(i.total || 0); }); return m; }, [ledger]);
  }

  // ── Record EFRIS invoices / credit notes for a delivery note (opened from
  //    Deliveries and from Accounts). FDNs can be added later.
  function EfrisModal({ delivery, onClose }) {
    const cfg = useCfg();
    const values = useDeliveryValues();
    const expected = values[delivery.id] || 0;
    const all = useAllEntries();
    const blankDoc = (kind, amount) => ({ id: A_uid('ei_'), kind, date: todayISO(), invoiceNo: '', fdn: '', amount: amount || '', vatMode: 'incl', tin: (delivery.client && delivery.client.tin) || '', whtOn: false, whtRate: cfg.whtRate || 6 });
    const [docs, setDocs] = React.useState(() => {
      const d = efrisDocs(delivery);
      return d.length ? d.map((x) => ({ ...blankDoc(x.kind || 'invoice'), ...x, date: x.date || delivery.date || todayISO() })) : [{ ...blankDoc('invoice', expected || ''), date: delivery.date || todayISO() }];
    });
    const [invoiced, setInvoiced] = React.useState(() => !!(delivery.efris && delivery.efris.invoiced) || !delivery.efris);
    const setDoc = (id, k, v) => setDocs((l) => l.map((d) => (d.id === id ? { ...d, [k]: v } : d)));
    const addDoc = (kind) => setDocs((l) => [...l, blankDoc(kind, kind === 'credit' && l[l.length - 1] ? l[l.length - 1].amount : '')]);
    const delDoc = (id) => setDocs((l) => (l.length > 1 ? l.filter((d) => d.id !== id) : l));
    const own = (e) => String(e.id).startsWith('dn:' + delivery.id + ':');
    const dupOf = (d) => { const f = norm(String(d.fdn || '').replace(/\s/g, '')); if (!f) return null; return all.find((e) => !own(e) && norm(e.fdn) === f) || (docs.filter((o) => norm(String(o.fdn || '').replace(/\s/g, '')) === f).length > 1 ? { party: 'another document on this delivery' } : null); };
    const chk = doubleCheck({ efris: { invoiced: true, invoices: docs } }, expected);
    const save = () => {
      if (invoiced) {
        const bad = docs.find((d) => !(Number(d.amount) > 0));
        if (bad) { ToastStore.push('Enter the total for every invoice / credit note.', { title: 'Missing amount', icon: 'doc', tone: 'error' }); return; }
        const dup = docs.find(dupOf);
        if (dup) { ToastStore.push(`FDN ${dup.fdn} is already recorded (${dupOf(dup).party}).`, { title: 'Duplicate FDN', icon: 'lock', tone: 'error' }); return; }
      }
      const cur = (window.DeliveryStore.all ? window.DeliveryStore.all() : []).find((y) => y.id === delivery.id) || delivery;
      const nx = { ...cur };
      if (invoiced) nx.efris = { invoiced: true, invoices: docs.map((d) => ({ ...d, fdn: String(d.fdn || '').replace(/\s/g, ''), invoiceNo: String(d.invoiceNo || '').trim(), amount: Number(d.amount) || 0, whtRate: Number(d.whtRate) || 0 })), at: new Date().toISOString() };
      else delete nx.efris;
      window.DeliveryStore.save(nx);
      const missing = invoiced && docs.some((d) => !String(d.fdn || '').trim());
      ToastStore.push(invoiced ? `${delivery.number}: ${chk.count} invoice${chk.count === 1 ? '' : 's'}${chk.credits ? ` and ${chk.credits} credit note${chk.credits === 1 ? '' : 's'}` : ''} saved${missing ? ' — add the FDNs when you have them' : ''}.` : `${delivery.number} marked as not invoiced.`, { title: 'EFRIS', icon: 'check', tone: 'ok' });
      onClose();
    };
    return (
      <Modal popup title={`EFRIS · ${delivery.number}`} sub={(delivery.client && delivery.client.company) || ''} width={720} onClose={onClose}
        footer={<React.Fragment><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" onClick={save}>Save</Button></React.Fragment>}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 14.5, color: T.ink, cursor: 'pointer', marginBottom: 12 }}>
          <input type="checkbox" checked={invoiced} onChange={(e) => setInvoiced(e.target.checked)} style={{ width: 18, height: 18 }} />
          This delivery has been invoiced in EFRIS
        </label>
        {invoiced && (
          <React.Fragment>
            {expected > 0 && <div style={{ fontSize: 13, fontWeight: 700, color: T.sub, marginBottom: 10 }}>Delivery value from the quotation: <b style={{ color: T.ink }}>{ugx(expected)}</b> · invoiced (after credit notes): <b style={{ color: chk.over ? T.red : T.ink }}>{ugx(chk.net)}</b></div>}
            {chk.same && <Note tone="red">Two invoices on this delivery have the same amount — it looks <b>invoiced twice</b>. If one was a mistake, issue a credit note in EFRIS and record it here with "+ Credit note", so the extra VAT is removed from your return.</Note>}
            {!chk.same && chk.over && <Note tone="red">Invoiced {ugx(chk.net)} but the delivery is worth {ugx(expected)} — check for a double invoice. Record any EFRIS credit note with "+ Credit note".</Note>}
            {docs.map((d, i) => {
              const m = calc({ ...d, vatMode: cfg.vatRegistered === false ? 'none' : d.vatMode }, cfg);
              const dup = dupOf(d); const cr = d.kind === 'credit';
              return (
                <div key={d.id} style={{ border: `1.5px solid ${cr ? T.red : T.line}`, borderRadius: 14, padding: 14, marginBottom: 12, background: cr ? T.redWash + '55' : '#fff' }}>
                  <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: cr ? T.red : T.ink }}>{cr ? 'Credit note' : `Invoice ${docs.filter((x, j) => j <= i && x.kind !== 'credit').length}`}</span>
                    <div style={{ flex: 1 }} />
                    {docs.length > 1 && <IconBtn icon="minus" tone="danger" title="Remove" onClick={() => delDoc(d.id)} />}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                    <Field label="Date"><Input type="date" value={d.date} onChange={(e) => setDoc(d.id, 'date', e.target.value)} /></Field>
                    <Field label={cr ? 'Credit note no.' : 'EFRIS invoice no.'} hint="optional"><Input value={d.invoiceNo} onChange={(e) => setDoc(d.id, 'invoiceNo', e.target.value)} /></Field>
                    <Field label="FDN" hint="optional — add later"><Input value={d.fdn} onChange={(e) => setDoc(d.id, 'fdn', e.target.value)} inputMode="numeric" style={dup ? { borderColor: T.red } : undefined} /></Field>
                    <Field label="Total incl. VAT (UGX)"><Input type="number" value={d.amount} onChange={(e) => setDoc(d.id, 'amount', e.target.value)} /></Field>
                    <Field label="VAT">{cfg.vatRegistered === false ? <div style={{ ...window.A_field, color: T.sub }}>Not VAT registered</div> : <Select value={d.vatMode} onChange={(v) => setDoc(d.id, 'vatMode', v)} options={VAT_MODES.filter((o) => o.value !== 'none')} />}</Field>
                    <Field label="Buyer TIN" hint="optional"><Input value={d.tin} onChange={(e) => setDoc(d.id, 'tin', e.target.value)} /></Field>
                  </div>
                  <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 13, fontWeight: 700, color: T.sub, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>Excl. VAT <b style={{ color: T.ink }}>{cr ? '−' : ''}{num(m.net)}</b></span><span>VAT <b style={{ color: T.ink }}>{cr ? '−' : ''}{num(m.vat)}</b></span>
                    {!cr && <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={!!d.whtOn} onChange={(e) => setDoc(d.id, 'whtOn', e.target.checked)} /> Customer withheld tax ({d.whtRate}%)</label>}
                  </div>
                  {dup && <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 800, color: T.red }}>This FDN is already recorded ({dup.party}).</div>}
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 8 }}>
              <Button size="sm" variant="ghost" icon="plus" onClick={() => addDoc('invoice')}>Another invoice</Button>
              <Button size="sm" variant="ghost" icon="plus" onClick={() => addDoc('credit')}>Credit note</Button>
            </div>
          </React.Fragment>
        )}
        <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 14, lineHeight: 1.5 }}>Use "Another invoice" when a delivery is genuinely split over two EFRIS invoices. If it was invoiced twice by mistake, cancel it in EFRIS with a credit note and record the credit note here — it reduces your sales and output VAT.</div>
      </Modal>
    );
  }

  // ── Amount maths ─────────────────────────────────────────────────────────
  function calc(e, cfg) {
    const rate = (Number(cfg.vatRate) || 18) / 100;
    const amt = Number(e.amount) || 0;
    let net = amt, vat = 0;
    if (e.vatMode === 'incl') { net = amt / (1 + rate); vat = amt - net; }
    else if (e.vatMode === 'excl') { net = amt; vat = amt * rate; }
    const gross = net + vat;
    const wht = e.whtOn ? net * ((Number(e.whtRate) || Number(cfg.whtRate) || 6) / 100) : 0;
    return { net: r0(net), vat: r0(vat), gross: r0(gross), wht: r0(wht) };
  }
  // Why an input-VAT line can't be claimed in a given return month.
  function inputIssue(e, ym, cfg) {
    if (!(e.type === 'purchase' || e.type === 'expense')) return '';
    if (!(e.vat > 0)) return '';
    if (cfg.vatRegistered === false) return 'Not VAT registered';
    if (!String(e.fdn || '').trim()) return 'No EFRIS FDN';
    if (!String(e.tin || '').trim()) return 'No supplier TIN';
    if (monthsBetween(monthOf(e.date), ym) > 6) return 'Older than 6 months';
    if (monthOf(e.date) > ym) return 'Dated after this month';
    return '';
  }
  const claimMonth = (e) => e.claimMonth || monthOf(e.date);

  // Totals for a list of entries (and the VAT return for one month).
  function summarise(list, cfg, ym) {
    const s = { sales: 0, salesNet: 0, outVat: 0, std: 0, zero: 0, exempt: 0, purch: 0, purchNet: 0, exp: 0, expNet: 0, inVat: 0, inVatBlocked: 0, whtPay: 0, whtCredit: 0, assets: 0 };
    list.forEach((e) => {
      if (e.type === 'sale') {
        s.sales += e.gross; s.salesNet += e.net; s.outVat += e.vat;
        if (e.vatMode === 'zero') s.zero += e.net; else if (e.vatMode === 'exempt') s.exempt += e.net; else s.std += e.net;
        s.whtCredit += e.wht;
      } else {
        const issue = ym ? inputIssue(e, ym, cfg) : (cfg.vatRegistered === false || !String(e.fdn || '').trim() ? 'x' : '');
        const claim = e.vat > 0 && !issue;
        // VAT you can't claim becomes part of the cost.
        const cost = claim ? e.net : e.gross;
        if (e.type === 'purchase') { s.purch += e.gross; if (e.category === 'Equipment / assets') s.assets += cost; else s.purchNet += cost; }
        else { s.exp += e.gross; s.expNet += cost; }
        if (claim) s.inVat += e.vat; else if (e.vat > 0) s.inVatBlocked += e.vat;
        s.whtPay += e.wht;
      }
    });
    s.vatNet = s.outVat - s.inVat;
    s.profit = s.salesNet - s.purchNet - s.expNet;
    return s;
  }

  // ── Excel export (SheetJS is already loaded by admin.html) ───────────────
  function exportXlsx(name, sheets) {
    if (!window.XLSX) { ToastStore.push('Excel library not loaded yet — try again in a moment.', { title: 'Export', icon: 'download', tone: 'error' }); return; }
    const wb = window.XLSX.utils.book_new();
    sheets.forEach(([title, rows]) => { const ws = window.XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = (rows[0] || []).map((h, i) => ({ wch: Math.min(48, Math.max(10, ...rows.slice(0, 200).map((r) => String(r[i] == null ? '' : r[i]).length + 2))) })); window.XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31)); });
    window.XLSX.writeFile(wb, name);
  }
  const entryRow = (e) => [e.date, TYPES[e.type].label, e.party, e.tin || '', e.docNo || '', e.fdn || '', e.category || '', e.description || '', e.net, e.vat, e.gross, e.wht || 0, e.payStatus || '', e.method || ''];
  const ENTRY_HEAD = ['Date', 'Type', 'Customer / supplier', 'TIN', 'Invoice / receipt no.', 'EFRIS FDN', 'Category', 'Description', 'Amount excl. VAT', 'VAT', 'Total', 'WHT', 'Status', 'Paid by'];

  // ── Small UI bits ────────────────────────────────────────────────────────
  const Chip = ({ on, onClick, children, color }) => (
    <button onClick={onClick} style={{ border: `1.5px solid ${on ? (color || T.blue) : T.line}`, background: on ? (color || T.blue) : '#fff', color: on ? '#fff' : T.ink, borderRadius: 999, padding: '8px 14px', fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: F, whiteSpace: 'nowrap' }}>{children}</button>
  );
  const TypeTag = ({ type }) => { const t = TYPES[type]; return <span style={{ fontSize: 11.5, fontWeight: 800, color: t.color, background: t.wash, padding: '4px 9px', borderRadius: 999, whiteSpace: 'nowrap' }}>{t.short}</span>; };
  function Stat({ label, value, sub, tone }) {
    const c = tone === 'green' ? T.green : tone === 'red' ? T.red : tone === 'blue' ? T.blue : T.ink;
    return (
      <Card pad={16} style={{ flex: '1 1 200px', minWidth: 190 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: c, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
        {sub && <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 4 }}>{sub}</div>}
      </Card>
    );
  }
  const Note = ({ tone, children }) => (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, marginBottom: 14, fontSize: 13.5, fontWeight: 600, lineHeight: 1.5,
      background: tone === 'warn' ? '#FFF3DC' : tone === 'red' ? T.redWash : T.blueWash, color: tone === 'warn' ? (T.amberInk || '#9A6700') : tone === 'red' ? T.red : T.blueDk || T.blue }}>
      <Icon name={tone === 'warn' || tone === 'red' ? 'shield' : 'doc'} size={18} color="currentColor" /><div style={{ flex: 1 }}>{children}</div>
    </div>
  );
  const Line = ({ label, value, strong, indent, tone }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '9px 0', borderBottom: `1px solid ${T.lineSoft}`, paddingLeft: indent ? 18 : 0 }}>
      <span style={{ fontSize: 14, fontWeight: strong ? 800 : 600, color: strong ? T.ink : T.sub }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 800, color: tone === 'red' ? T.red : tone === 'green' ? T.green : T.ink, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  );
  const monthOptions = (list) => {
    const set = new Set(list.map((e) => monthOf(e.date)).filter(Boolean)); set.add(monthOf(todayISO()));
    return [...set].sort().reverse().map((m) => ({ value: m, label: monthLabel(m) }));
  };

  // ── Entry form ───────────────────────────────────────────────────────────
  function EntryModal({ initial, onClose }) {
    const cfg = useCfg();
    const all = useAllEntries();
    const auth = useAuth ? useAuth() : null;
    const notVat = cfg.vatRegistered === false;
    const [f, setF] = React.useState(() => ({
      id: A_uid('ac_'), type: 'purchase', date: todayISO(), party: '', tin: '', docNo: '', fdn: '', category: '', description: '',
      amount: '', vatMode: 'incl', whtOn: false, whtRate: cfg.whtRate || 6, payStatus: 'Paid', method: 'Cash', notes: '', claimMonth: '',
      ...(initial && initial.type === 'expense' && !initial.createdAt ? { vatMode: 'none', party: '' } : {}),
      ...initial,
    }));
    const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const t = TYPES[f.type];
    const [more, setMore] = React.useState(() => !!(initial && initial.createdAt && (initial.party || initial.tin || initial.description || initial.whtOn)));
    const quick = f.type === 'expense' && !more;
    const cats = f.type === 'sale' ? cfg.saleCats : f.type === 'purchase' ? cfg.purchaseCats : cfg.expenseCats;
    const m = calc({ ...f, vatMode: notVat && f.type === 'sale' ? 'none' : f.vatMode }, cfg);
    const parties = React.useMemo(() => {
      const map = {}; all.forEach((e) => { if (e.party && (e.type === 'sale') === (f.type === 'sale')) map[norm(e.party)] = { party: e.party, tin: e.tin || '' }; });
      return Object.values(map);
    }, [all, f.type]);
    const pickParty = (v) => { const p = parties.find((x) => norm(x.party) === norm(v)); setF((s) => ({ ...s, party: v, tin: s.tin || (p ? p.tin : '') })); };
    const others = all.filter((e) => e.id !== f.id);
    const fdnDup = String(f.fdn).trim() && others.find((e) => norm(e.fdn) === norm(f.fdn));
    const docDup = String(f.docNo).trim() && others.find((e) => e.type === f.type && norm(e.docNo) === norm(f.docNo) && norm(e.party) === norm(f.party));
    const fdnOdd = String(f.fdn).trim() && !/^\d{6,25}$/.test(String(f.fdn).replace(/\s/g, ''));
    const needsFdn = f.type !== 'sale' && !notVat && m.vat > 0 && !String(f.fdn).trim();

    const save = (again) => {
      if (f.type !== 'expense' && !String(f.party).trim()) { ToastStore.push(`Enter the ${t.party.toLowerCase()} name.`, { title: 'Missing name', icon: 'doc', tone: 'error' }); return; }
      if (f.type === 'expense' && !String(f.docNo).trim() && !String(f.fdn).trim()) { ToastStore.push('Enter the receipt number or the FDN on the receipt.', { title: 'Missing receipt no.', icon: 'doc', tone: 'error' }); return; }
      if (!(Number(f.amount) > 0)) { ToastStore.push('Enter the amount.', { title: 'Missing amount', icon: 'doc', tone: 'error' }); return; }
      if (!f.date) { ToastStore.push('Enter the date.', { title: 'Missing date', icon: 'doc', tone: 'error' }); return; }
      if (fdnDup) { ToastStore.push(`This FDN is already recorded (${fdnDup.party}, ${shortDate(fdnDup.date)}).`, { title: 'Duplicate FDN', icon: 'lock', tone: 'error' }); return; }
      const vatMode = notVat && f.type === 'sale' ? 'none' : f.vatMode;
      const x = { ...f, vatMode, party: String(f.party).trim(), tin: String(f.tin).trim(), docNo: String(f.docNo).trim(), fdn: String(f.fdn).replace(/\s/g, ''),
        amount: Number(f.amount) || 0, whtRate: Number(f.whtRate) || 0, ...calc({ ...f, vatMode }, cfg),
        createdBy: f.createdBy || (auth ? [auth.firstName, auth.lastName].filter(Boolean).join(' ') || auth.username : ''), createdAt: f.createdAt || new Date().toISOString() };
      saveEntry(x);
      ToastStore.push(`${t.label} saved — ${ugx(x.gross)}.`, { title: 'Saved', icon: 'check', tone: 'ok' });
      if (again) setF((s) => ({ ...s, id: A_uid('ac_'), party: '', tin: '', docNo: '', fdn: '', description: '', amount: '', notes: '', createdAt: undefined, createdBy: undefined }));
      else onClose();
    };

    return (
      <Modal title={initial && initial.createdAt ? 'Edit entry' : 'New entry'} sub="Record it exactly as it appears on the invoice or receipt" width={980} onClose={onClose}
        footer={<React.Fragment>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {!(initial && initial.createdAt) && <Button variant="ghost" onClick={() => save(true)}>Save & add another</Button>}
          <Button icon="check" onClick={() => save(false)}>Save entry</Button>
        </React.Fragment>}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          {Object.keys(TYPES).map((k) => <Chip key={k} on={f.type === k} color={TYPES[k].color} onClick={() => setF((s) => ({ ...s, type: k, category: '', ...(k === 'expense' && !s.createdAt ? { vatMode: 'none' } : {}), ...(s.type === 'expense' && k !== 'expense' && !s.createdAt ? { vatMode: 'incl' } : {}) }))}>{TYPES[k].label}</Chip>)}
        </div>
        {quick ? (
          <React.Fragment>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <Field label="Date"><Input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
              <Field label="Receipt no."><Input value={f.docNo} onChange={(e) => set('docNo', e.target.value)} placeholder="e.g. 004512" autoFocus /></Field>
              <Field label="or EFRIS FDN"><Input value={f.fdn} onChange={(e) => set('fdn', e.target.value)} placeholder="FDN on the e-receipt" inputMode="numeric" /></Field>
              <Field label="Total amount (UGX)"><Input type="number" min="0" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0" /></Field>
              <Field label="Category" hint="optional"><Select value={f.category} onChange={(v) => set('category', v)} options={[{ value: '', label: 'Choose…' }, ...cats.map((c) => ({ value: c, label: c }))]} /></Field>
              {!notVat && <Field label="Receipt shows VAT?"><div style={{ display: 'flex', gap: 8 }}>
                <Chip on={f.vatMode === 'incl'} onClick={() => set('vatMode', 'incl')}>Yes, 18% included</Chip>
                <Chip on={f.vatMode !== 'incl'} onClick={() => set('vatMode', 'none')}>No</Chip></div></Field>}
            </div>
            <button onClick={() => setMore(true)} style={{ marginTop: 14, border: 'none', background: 'none', color: T.blue, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: F, padding: 0 }}>+ Add more details (paid to, TIN, description, WHT) — optional</button>
            {!notVat && f.vatMode === 'incl' && <div style={{ marginTop: 10, fontSize: 12.5, color: T.sub, fontWeight: 600 }}>To claim this VAT, URA needs the FDN and the supplier's TIN — add the TIN under "more details".</div>}
          </React.Fragment>
        ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <Field label="Date"><Input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label={t.party} hint={f.type === 'expense' ? 'optional' : undefined}>
            <Input list="ac-parties" value={f.party} onChange={(e) => pickParty(e.target.value)} placeholder={f.type === 'sale' ? 'e.g. Roko Construction' : 'e.g. supplier name'} />
            <datalist id="ac-parties">{parties.map((p) => <option key={p.party} value={p.party} />)}</datalist>
          </Field>
          <Field label={(f.type === 'sale' ? 'Customer' : 'Supplier') + ' TIN'} hint={f.type === 'sale' ? 'if they have one' : 'needed to claim VAT'}><Input value={f.tin} onChange={(e) => set('tin', e.target.value)} placeholder="10-digit TIN" inputMode="numeric" /></Field>
          <Field label={t.doc}><Input value={f.docNo} onChange={(e) => set('docNo', e.target.value)} placeholder={f.type === 'sale' ? 'e.g. KG-INV-0021' : 'e.g. 004512'} /></Field>
          <Field label="EFRIS FDN" hint="Fiscal Document Number on the e-invoice / e-receipt"><Input value={f.fdn} onChange={(e) => set('fdn', e.target.value)} placeholder="e.g. 3240011234567890" inputMode="numeric" /></Field>
          <Field label="Category">
            <Select value={f.category} onChange={(v) => set('category', v)} options={[{ value: '', label: 'Choose…' }, ...cats.map((c) => ({ value: c, label: c }))]} />
          </Field>
          <Field label="Description" hint={f.type === 'expense' ? 'optional' : 'type to search products'} full>
            {f.type === 'expense'
              ? <Input value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="e.g. Fuel for deliveries" />
              : <window.ProductInput value={f.description} onChange={(v) => set('description', v)} onPick={(p) => set('description', [p.brand, p.name].filter(Boolean).join(' ') + (p.sku ? ' (' + p.sku + ')' : ''))} placeholder={f.type === 'sale' ? 'e.g. Supply of contactors and MCBs' : 'e.g. 20 × Schneider LC1D18P7'} style={window.A_field} />}
          </Field>
          <Field label="Amount (UGX)"><Input type="number" min="0" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0" /></Field>
          <Field label="VAT">
            {notVat && f.type === 'sale'
              ? <div style={{ ...window.A_field, display: 'flex', alignItems: 'center', color: T.sub }}>No VAT — you are not VAT registered</div>
              : <Select value={f.vatMode} onChange={(v) => set('vatMode', v)} options={VAT_MODES} />}
          </Field>
          <Field label="Payment status"><Select value={f.payStatus} onChange={(v) => set('payStatus', v)} options={PAY} /></Field>
          <Field label="Paid by"><Select value={f.method} onChange={(v) => set('method', v)} options={METHODS} /></Field>
        </div>
        )}

        {!quick && <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, padding: '12px 14px', border: `1px solid ${T.line}`, borderRadius: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14, color: T.ink, cursor: 'pointer' }}>
            <input type="checkbox" checked={!!f.whtOn} onChange={(e) => set('whtOn', e.target.checked)} />
            {f.type === 'sale' ? 'Customer withheld tax (WHT) from this payment' : 'I withheld tax (WHT) from this payment'}
          </label>
          {f.whtOn && <React.Fragment><span style={{ color: T.sub, fontWeight: 600 }}>Rate</span><Input type="number" value={f.whtRate} onChange={(e) => set('whtRate', e.target.value)} style={{ width: 80 }} /><span style={{ color: T.sub, fontWeight: 600 }}>% of amount excl. VAT</span></React.Fragment>}
        </div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 14 }}>
          {[['Amount excl. VAT', m.net], ['VAT', m.vat], ['Total', m.gross], ['WHT', m.wht]].map(([l, v]) => (
            <div key={l} style={{ background: T.surface, borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase' }}>{l}</div>
              <div style={{ fontSize: 17, fontWeight: 800, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{num(v)}</div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: 14 }}>
          {needsFdn && <Note tone="warn">No FDN entered. URA only allows input VAT backed by an EFRIS e-invoice or e-receipt, so the VAT of {ugx(m.vat)} on this {f.type} will <b>not</b> be claimed until you add the FDN.</Note>}
          {fdnOdd && <Note tone="warn">An EFRIS FDN is normally a long number with digits only — please check it against the receipt.</Note>}
          {fdnDup && <Note tone="red">This FDN is already recorded: {fdnDup.party}, {shortDate(fdnDup.date)}, {ugx(fdnDup.gross)}. The same receipt can't be entered twice.</Note>}
          {docDup && <Note tone="warn">{t.doc} {f.docNo} from {f.party} is already recorded ({shortDate(docDup.date)}). Make sure this isn't a duplicate.</Note>}
        </div>
        {!quick && f.type !== 'sale' && !notVat && (
          <Field label="Claim input VAT in month" hint="leave as invoice month unless claiming late (max 6 months)">
            <Input type="month" value={f.claimMonth || monthOf(f.date)} onChange={(e) => set('claimMonth', e.target.value === monthOf(f.date) ? '' : e.target.value)} style={{ maxWidth: 240 }} />
          </Field>
        )}
        {!quick && <div style={{ marginTop: 14 }}><Field label="Notes"><Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Optional" /></Field></div>}
      </Modal>
    );
  }

  // ── Entries list ─────────────────────────────────────────────────────────
  function EntriesTab({ month, setMonth, openNew, openEdit }) {
    const all = useAllEntries();
    const cfg = useCfg();
    const [type, setType] = React.useState('all');
    const [q, setQ] = React.useState('');
    const [flag, setFlag] = React.useState('');
    const list = all.filter((e) => (month === 'all' || monthOf(e.date) === month || (month.startsWith('FY') && fyOf(monthOf(e.date)) === Number(month.slice(2)))) && (type === 'all' || e.type === type))
      .filter((e) => !q || [e.party, e.tin, e.docNo, e.fdn, e.description, e.category].some((v) => norm(v).includes(norm(q))))
      .filter((e) => !flag || (flag === 'nofdn' ? e.type !== 'sale' && e.vat > 0 && !e.fdn : flag === 'unpaid' ? e.payStatus !== 'Paid' : true))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
    const tot = list.reduce((s, e) => ({ net: s.net + e.net, vat: s.vat + e.vat, gross: s.gross + e.gross, wht: s.wht + (e.wht || 0) }), { net: 0, vat: 0, gross: 0, wht: 0 });
    const fys = [...new Set([...all.map((e) => fyOf(monthOf(e.date))), fyOf(monthOf(todayISO()))])].sort().reverse();
    const del = (e) => ConfirmStore.open({ title: 'Delete entry', sub: `${TYPES[e.type].label} · ${e.party}`, body: `Delete this entry of ${ugx(e.gross)}? Totals and tax figures will change.`, confirmLabel: 'Delete', danger: true,
      onConfirm: () => { removeEntry(e.id); ToastStore.push('Entry deleted.', { title: 'Deleted', icon: 'minus', tone: 'info' }); } });
    return (
      <div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <Select value={month} onChange={setMonth} width={200} options={[...monthOptions(all), ...fys.map((y) => ({ value: 'FY' + y, label: fyLabel(y) + ' (whole year)' })), { value: 'all', label: 'All dates' }]} />
          <Search value={q} onChange={setQ} placeholder="Search name, TIN, receipt no., FDN…" width={300} />
          <Select value={flag} onChange={setFlag} width={190} options={[{ value: '', label: 'All entries' }, { value: 'nofdn', label: 'Missing FDN' }, { value: 'unpaid', label: 'Not fully paid' }]} />
          <div style={{ flex: 1 }} />
          <Button variant="ghost" icon="download" onClick={() => exportXlsx(`KAVO-Accounts-${month}.xlsx`, [['Entries', [ENTRY_HEAD, ...list.map(entryRow), [], ['', '', '', '', '', '', '', 'TOTAL', tot.net, tot.vat, tot.gross, tot.wht]]]])}>Export Excel</Button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <Chip on={type === 'all'} onClick={() => setType('all')}>All</Chip>
          {Object.keys(TYPES).map((k) => <Chip key={k} on={type === k} color={TYPES[k].color} onClick={() => setType(k)}>{TYPES[k].label}s</Chip>)}
          <div style={{ flex: 1 }} />
          {Object.keys(TYPES).map((k) => <Button key={k} size="sm" variant="ghost" icon="plus" onClick={() => openNew(k)}>{TYPES[k].short}</Button>)}
        </div>
        {list.length === 0 ? <Card><Empty icon="doc" title="No entries here yet" sub="Add a sales invoice, local purchase or expense to start." /></Card> : (
          <Table columns={[{ label: 'Date' }, { label: 'Type' }, { label: 'Customer / supplier' }, { label: 'Receipt / invoice no.' }, { label: 'EFRIS FDN' }, { label: 'Excl. VAT', align: 'right' }, { label: 'VAT', align: 'right' }, { label: 'Total', align: 'right' }, { label: 'Status' }, { label: '', width: 80 }]}>
            {list.map((e, i) => {
              const issue = inputIssue(e, claimMonth(e), cfg);
              return (
                <Row key={e.id} i={i} onClick={() => openEdit(e)}>
                  <Td style={{ whiteSpace: 'nowrap' }}>{shortDate(e.date)}</Td>
                  <Td><TypeTag type={e.type} /></Td>
                  <Td><div style={{ fontWeight: 800 }}>{e.party || e.category || 'Expense'}</div><div style={{ fontSize: 12, color: T.sub }}>{[e.category, e.tin && 'TIN ' + e.tin].filter(Boolean).join(' · ')}</div></Td>
                  <Td>{e.docNo || <span style={{ color: T.faint }}>—</span>}</Td>
                  <Td>{e.fdn ? <span style={{ fontVariantNumeric: 'tabular-nums' }}>{e.fdn}</span> : (e.type !== 'sale' && e.vat > 0 ? <span style={{ color: T.red, fontWeight: 800, fontSize: 12 }}>Missing</span> : <span style={{ color: T.faint }}>—</span>)}</Td>
                  <Td align="right">{num(e.net)}</Td>
                  <Td align="right"><span title={issue ? 'Not claimable: ' + issue : ''} style={{ color: issue ? T.red : T.ink }}>{num(e.vat)}</span></Td>
                  <Td align="right" style={{ fontWeight: 800 }}>{num(e.gross)}</Td>
                  <Td>{e.source === 'delivery' ? <span style={{ fontSize: 11.5, fontWeight: 800, color: e.kind === 'credit' ? T.red : T.green, background: e.kind === 'credit' ? T.redWash : T.greenWash, padding: '3px 8px', borderRadius: 999 }}>{e.kind === 'credit' ? 'Credit note' : 'EFRIS'}</span> : <span style={{ fontSize: 12, fontWeight: 800, color: e.payStatus === 'Paid' ? T.green : T.amberInk || '#9A6700' }}>{e.payStatus}</span>}</Td>
                  <Td>{e.source === 'delivery' ? <span style={{ fontSize: 11, fontWeight: 800, color: T.sub }}>From delivery</span> : <span onClick={(ev) => ev.stopPropagation()}><IconBtn icon="minus" title="Delete" tone="danger" onClick={() => del(e)} /></span>}</Td>
                </Row>
              );
            })}
            <tr style={{ background: T.surface }}>
              <Td style={{ fontWeight: 800 }}>Total</Td><Td /><Td style={{ color: T.sub }}>{list.length} entries</Td><Td /><Td />
              <Td align="right" style={{ fontWeight: 800 }}>{num(tot.net)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(tot.vat)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(tot.gross)}</Td><Td /><Td />
            </tr>
          </Table>
        )}
      </div>
    );
  }

  // ── Overview ─────────────────────────────────────────────────────────────
  function OverviewTab({ month, setMonth, go }) {
    const all = useAllEntries();
    const cfg = useCfg();
    const receipts = window.useReceipts ? window.useReceipts() : [];
    const ym = month.length === 7 ? month : monthOf(todayISO());
    const inMonth = all.filter((e) => monthOf(e.date) === ym);
    const forVat = all.filter((e) => e.type === 'sale' ? monthOf(e.date) === ym : claimMonth(e) === ym);
    const s = summarise(inMonth, cfg, null);
    const v = summarise(forVat, cfg, ym);
    const missing = all.filter((e) => e.type !== 'sale' && e.vat > 0 && !e.fdn && monthsBetween(monthOf(e.date), monthOf(todayISO())) <= 6);
    const rcpt = receipts.filter((r) => monthOf(r.date) === ym).reduce((t, r) => t + (Number(r.amountPaid) || 0), 0);
    const fy = fyOf(ym);
    const rows = fyMonths(fy).map((m) => { const x = summarise(all.filter((e) => monthOf(e.date) === m), cfg, null); const y = summarise(all.filter((e) => e.type === 'sale' ? monthOf(e.date) === m : claimMonth(e) === m), cfg, m); return { m, ...x, vatNet: y.vatNet }; });
    const yt = rows.reduce((a, r) => ({ sales: a.sales + r.sales, purch: a.purch + r.purch, exp: a.exp + r.exp, profit: a.profit + r.profit, vatNet: a.vatNet + r.vatNet }), { sales: 0, purch: 0, exp: 0, profit: 0, vatNet: 0 });
    const due = dueDate(ym), dd = daysTo(due);
    return (
      <div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <Select value={ym} onChange={setMonth} width={220} options={monthOptions(all)} />
          {cfg.vatRegistered !== false && <span style={{ fontSize: 13.5, fontWeight: 700, color: dd < 0 ? T.sub : dd <= 5 ? T.red : T.sub }}>
            {monthLabel(ym)} VAT & WHT returns due by {shortDate(due)}{dd >= 0 ? ` · ${dd} day${dd === 1 ? '' : 's'} left` : ''}</span>}
        </div>
        {missing.length > 0 && cfg.vatRegistered !== false && (
          <Note tone="warn">{missing.length} purchase{missing.length === 1 ? '' : 's'}/expense{missing.length === 1 ? '' : 's'} in the last 6 months have VAT but no EFRIS FDN — {ugx(missing.reduce((t, e) => t + e.vat, 0))} of VAT you can't claim yet. <a href="#" onClick={(e) => { e.preventDefault(); go('entries', 'nofdn'); }} style={{ color: 'inherit', fontWeight: 800 }}>Add the FDNs</a></Note>
        )}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <Stat label="Sales" value={ugx(s.sales)} sub={`Excl. VAT ${num(s.salesNet)}`} tone="green" />
          <Stat label="Local purchases" value={ugx(s.purch)} sub={`${inMonth.filter((e) => e.type === 'purchase').length} entries`} tone="blue" />
          <Stat label="Expenses" value={ugx(s.exp)} sub={`${inMonth.filter((e) => e.type === 'expense').length} entries`} />
          <Stat label="Profit (estimate)" value={ugx(s.profit)} sub="Sales − purchases − expenses, excl. VAT" tone={s.profit >= 0 ? 'green' : 'red'} />
        </div>
        {cfg.vatRegistered !== false && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <Stat label="Output VAT (on sales)" value={ugx(v.outVat)} />
            <Stat label="Input VAT you can claim" value={ugx(v.inVat)} sub={v.inVatBlocked ? `${ugx(v.inVatBlocked)} blocked (no FDN / TIN)` : 'All backed by FDN'} />
            <Stat label={v.vatNet >= 0 ? 'VAT to pay' : 'VAT credit'} value={ugx(Math.abs(v.vatNet))} sub={`Due ${shortDate(due)}`} tone={v.vatNet > 0 ? 'red' : 'green'} />
            <Stat label="WHT to pay to URA" value={ugx(v.whtPay)} sub={v.whtCredit ? `WHT credits from customers ${num(v.whtCredit)}` : 'Withheld from suppliers'} />
          </div>
        )}
        <Card pad={0} style={{ overflow: 'hidden', marginTop: 6 }}>
          <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.line}` }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: T.ink }}>{fyLabel(fy)} month by month</div><div style={{ flex: 1 }} />
            <span style={{ fontSize: 12.5, color: T.sub, fontWeight: 600 }}>Receipts page this month: {ugx(rcpt)} collected</span>
          </div>
          <Table columns={[{ label: 'Month' }, { label: 'Sales', align: 'right' }, { label: 'Purchases', align: 'right' }, { label: 'Expenses', align: 'right' }, { label: 'Profit (est.)', align: 'right' }, ...(cfg.vatRegistered !== false ? [{ label: 'VAT payable', align: 'right' }] : [])]}>
            {rows.map((r, i) => (
              <Row key={r.m} i={i} onClick={() => setMonth(r.m)}>
                <Td style={{ fontWeight: r.m === ym ? 800 : 600 }}>{monthLabel(r.m)}</Td>
                <Td align="right">{num(r.sales)}</Td><Td align="right">{num(r.purch)}</Td><Td align="right">{num(r.exp)}</Td>
                <Td align="right" style={{ color: r.profit < 0 ? T.red : T.ink }}>{num(r.profit)}</Td>
                {cfg.vatRegistered !== false && <Td align="right" style={{ color: r.vatNet < 0 ? T.green : T.ink }}>{num(r.vatNet)}</Td>}
              </Row>
            ))}
            <tr style={{ background: T.surface }}>
              <Td style={{ fontWeight: 800 }}>Year to date</Td><Td align="right" style={{ fontWeight: 800 }}>{num(yt.sales)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(yt.purch)}</Td>
              <Td align="right" style={{ fontWeight: 800 }}>{num(yt.exp)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(yt.profit)}</Td>{cfg.vatRegistered !== false && <Td align="right" style={{ fontWeight: 800 }}>{num(yt.vatNet)}</Td>}
            </tr>
          </Table>
        </Card>
      </div>
    );
  }

  // ── Tax returns ──────────────────────────────────────────────────────────
  function VatReturn({ ym, onEfris }) {
    const dns = useDeliveryList();
    const dvals = useDeliveryValues();
    const all = useAllEntries();
    const cfg = useCfg();
    if (cfg.vatRegistered === false) return <Note>You've marked KAVO Grid as <b>not VAT registered</b>, so there is no VAT return to file. Change this in Accounts › Settings if you register.</Note>;
    const sales = all.filter((e) => e.type === 'sale' && monthOf(e.date) === ym);
    const ins = all.filter((e) => e.type !== 'sale' && claimMonth(e) === ym && e.vat > 0);
    const ok = ins.filter((e) => !inputIssue(e, ym, cfg)), bad = ins.filter((e) => inputIssue(e, ym, cfg));
    const s = summarise([...sales, ...ins], cfg, ym);
    const due = dueDate(ym);
    const doExport = () => exportXlsx(`KAVO-VAT-${ym}.xlsx`, [
      ['Summary', [['KAVO GRID (U) LIMITED — VAT working schedule', ''], ['TIN', cfg.tin], ['Period', monthLabel(ym)], ['Due date', due], [],
        ['Standard-rated sales (excl. VAT)', s.std], ['Zero-rated sales', s.zero], ['Exempt sales', s.exempt], ['Output VAT', s.outVat], [],
        ['Input VAT claimable (with FDN)', s.inVat], ['Input VAT not claimable', s.inVatBlocked], [], [s.vatNet >= 0 ? 'VAT payable' : 'VAT credit', Math.abs(s.vatNet)]]],
      ['Sales schedule', [['Customer TIN', 'Customer name', 'Invoice date', 'Invoice no.', 'EFRIS FDN', 'Description', 'VAT type', 'Amount excl. VAT', 'VAT'], ...sales.map((e) => [e.tin || '', e.party, e.date, e.docNo || '', e.fdn || '', e.description || '', e.vatMode, e.net, e.vat])]],
      ['Purchases schedule', [['Supplier TIN', 'Supplier name', 'Invoice date', 'Invoice / receipt no.', 'EFRIS FDN', 'Description', 'Amount excl. VAT', 'VAT', 'Claimable'], ...ins.map((e) => [e.tin || '', e.party, e.date, e.docNo || '', e.fdn || '', e.description || e.category || '', e.net, e.vat, inputIssue(e, ym, cfg) || 'Yes'])]],
    ]);
    return (
      <div>
        <Note>Working figures for the <b>{monthLabel(ym)}</b> VAT return, due on the URA portal by <b>{shortDate(due)}</b> (file earlier if the 15th is a weekend or holiday). EFRIS pre-fills your return — compare it with these figures before you submit, and file a nil return even when there's nothing to pay.</Note>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Output VAT — sales</div>
            <Line label="Standard-rated sales (excl. VAT)" value={num(s.std)} />
            <Line label="Zero-rated sales" value={num(s.zero)} />
            <Line label="Exempt sales" value={num(s.exempt)} />
            <Line label="Output VAT" value={num(s.outVat)} strong />
            <div style={{ fontWeight: 800, fontSize: 15, margin: '18px 0 6px' }}>Input VAT — purchases & expenses</div>
            <Line label={`Claimable (${ok.length} with FDN & TIN)`} value={num(s.inVat)} strong />
            <Line label={`Not claimable (${bad.length})`} value={num(s.inVatBlocked)} tone={bad.length ? 'red' : undefined} />
            <div style={{ marginTop: 14, padding: '14px 16px', borderRadius: 12, background: s.vatNet > 0 ? T.redWash : T.greenWash, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 800, color: T.ink }}>{s.vatNet >= 0 ? 'VAT payable to URA' : 'VAT credit carried forward'}</span>
              <span style={{ fontWeight: 800, fontSize: 20, color: s.vatNet > 0 ? T.red : T.green }}>{ugx(Math.abs(s.vatNet))}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}><Button icon="download" onClick={doExport}>Export VAT schedules (Excel)</Button></div>
          </Card>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Fix before filing</div>
            {bad.length === 0 ? <div style={{ color: T.green, fontWeight: 700, fontSize: 14, padding: '8px 0' }}>Every purchase with VAT this month has an FDN and supplier TIN.</div>
              : bad.map((e) => <Line key={e.id} label={`${shortDate(e.date)} · ${e.party} — ${inputIssue(e, ym, cfg)}`} value={num(e.vat)} tone="red" />)}
            {(() => {
              const notInv = dns.filter((x) => x.status === 'Delivered' && monthOf(x.date) === ym && !(x.efris && x.efris.invoiced));
              const noFdn = sales.filter((e, i, arr) => e.source === 'delivery' && !e.fdn && arr.findIndex((y) => y.dnId === e.dnId && y.source === 'delivery' && !y.fdn) === i);
              const dbl = dns.filter((x) => efrisDocs(x).some((d) => monthOf(d.date || x.date) === ym) && doubleCheck(x, dvals[x.id] || 0).flag);
              return (
                <React.Fragment>
                  <div style={{ fontWeight: 800, fontSize: 14, margin: '16px 0 4px' }}>Deliveries — EFRIS check</div>
                  <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginBottom: 4 }}>{sales.filter((e) => e.source === 'delivery').length} EFRIS-invoiced deliveries are included in sales above.</div>
                  {dbl.map((x) => { const c = doubleCheck(x, dvals[x.id] || 0); return (
                    <div key={'d' + x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${T.lineSoft}` }}>
                      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: T.ink }}>{x.number} · {x.client && x.client.company} — <span style={{ color: T.red, fontWeight: 800 }}>{c.same ? `invoiced ${c.count} times with the same amount` : `invoiced ${num(c.net)} vs value ${num(c.expected)}`}</span></span>
                      {onEfris && <Button size="sm" variant="ghost" onClick={() => onEfris(x)}>Check</Button>}
                    </div>); })}
                  {notInv.length === 0 && noFdn.length === 0 && dbl.length === 0 && <div style={{ color: T.green, fontWeight: 700, fontSize: 13.5, padding: '6px 0' }}>Every delivered note this month is invoiced in EFRIS.</div>}
                  {notInv.map((x) => (
                    <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${T.lineSoft}` }}>
                      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: T.ink }}>{x.number} · {x.client && x.client.company} — <span style={{ color: T.red, fontWeight: 800 }}>not invoiced in EFRIS</span></span>
                      {onEfris && <Button size="sm" variant="ghost" onClick={() => onEfris(x)}>Mark invoiced</Button>}
                    </div>
                  ))}
                  {noFdn.map((e) => (
                    <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${T.lineSoft}` }}>
                      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600, color: T.ink }}>{e.docNo} · {e.party} — <span style={{ color: T.amberInk || '#9A6700', fontWeight: 800 }}>FDN not added yet</span></span>
                      {onEfris && <Button size="sm" variant="ghost" onClick={() => { const x = dns.find((y) => y.id === e.dnId); if (x) onEfris(x); }}>Add FDN</Button>}
                    </div>
                  ))}
                </React.Fragment>
              );
            })()}
            <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 12, lineHeight: 1.55 }}>
              Input VAT is only allowed with an EFRIS e-invoice or e-receipt, and must be claimed within 6 months of the invoice date. To claim an older invoice, open it and set "Claim input VAT in month".
            </div>
          </Card>
        </div>
      </div>
    );
  }

  function WhtReturn({ ym }) {
    const all = useAllEntries();
    const pay = all.filter((e) => e.type !== 'sale' && e.wht > 0 && monthOf(e.date) === ym);
    const cred = all.filter((e) => e.type === 'sale' && e.wht > 0 && monthOf(e.date) === ym);
    const tp = pay.reduce((t, e) => t + e.wht, 0), tc = cred.reduce((t, e) => t + e.wht, 0);
    return (
      <div>
        <Note>Tax you withheld from suppliers in {monthLabel(ym)} must be paid to URA, with the WHT return, by <b>{shortDate(dueDate(ym))}</b>. Tax your customers withheld from you is a credit against your income tax — keep their WHT certificates.</Note>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Withheld by you — pay to URA</div>
            {pay.length === 0 ? <div style={{ color: T.sub, fontWeight: 600, padding: '8px 0' }}>None this month.</div> : pay.map((e) => <Line key={e.id} label={`${e.party}${e.tin ? ' · TIN ' + e.tin : ''} · ${num(e.net)} @ ${e.whtRate}%`} value={num(e.wht)} />)}
            <Line label="Total WHT payable" value={ugx(tp)} strong />
          </Card>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>Withheld by customers — your credits</div>
            {cred.length === 0 ? <div style={{ color: T.sub, fontWeight: 600, padding: '8px 0' }}>None this month.</div> : cred.map((e) => <Line key={e.id} label={`${e.party} · invoice ${e.docNo || '—'}`} value={num(e.wht)} />)}
            <Line label="Total WHT credits" value={ugx(tc)} strong />
          </Card>
        </div>
        <div style={{ marginTop: 14 }}><Button variant="ghost" icon="download" onClick={() => exportXlsx(`KAVO-WHT-${ym}.xlsx`, [['WHT payable', [['Payee', 'TIN', 'Date', 'Invoice / receipt no.', 'Amount excl. VAT', 'Rate %', 'WHT'], ...pay.map((e) => [e.party, e.tin || '', e.date, e.docNo || '', e.net, e.whtRate, e.wht])]], ['WHT credits', [['Customer', 'TIN', 'Date', 'Invoice no.', 'Amount excl. VAT', 'Rate %', 'WHT'], ...cred.map((e) => [e.party, e.tin || '', e.date, e.docNo || '', e.net, e.whtRate, e.wht])]]])}>Export WHT schedule</Button></div>
      </div>
    );
  }

  function IncomeTax({ fy }) {
    const all = useAllEntries();
    const cfg = useCfg();
    const fyc = (cfg.fy || {})[fy] || {};
    const [f, setF] = React.useState({ opening: fyc.opening || '', closing: fyc.closing || '', provisional: fyc.provisional || '' });
    React.useEffect(() => { setF({ opening: fyc.opening || '', closing: fyc.closing || '', provisional: fyc.provisional || '' }); }, [fy]);
    const saveFy = (k, v) => { setF((s) => ({ ...s, [k]: v })); const c = getCfg(); CfgStore.set({ ...c, fy: { ...(c.fy || {}), [fy]: { ...((c.fy || {})[fy] || {}), [k]: Number(v) || 0 } } }); };
    const list = all.filter((e) => fyOf(monthOf(e.date)) === fy);
    const s = summarise(list, cfg, null);
    const byCat = {}; list.filter((e) => e.type === 'expense').forEach((e) => { const k = e.category || 'Other expenses'; byCat[k] = (byCat[k] || 0) + (cfg.vatRegistered !== false && e.fdn && e.vat > 0 ? e.net : e.gross); });
    const cogs = (Number(f.opening) || 0) + s.purchNet - (Number(f.closing) || 0);
    const gp = s.salesNet - cogs;
    const profit = gp - s.expNet;
    const tax = Math.max(0, profit) * 0.30;
    const due = tax - s.whtCredit - (Number(f.provisional) || 0);
    return (
      <div>
        <Note>Estimated income statement for <b>{fyLabel(fy)}</b> (1 July {fy} – 30 June {fy + 1}). The annual company return is due by 31 December {fy + 1}; provisional returns are filed during the year. Use this as a working draft for you or your accountant — capital allowances, non-deductible costs and stock counts can change the final figure.</Note>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <Card>
            <Line label="Sales (excl. VAT)" value={num(s.salesNet)} strong />
            <Line label="Opening stock" value={num(f.opening)} indent />
            <Line label="+ Purchases for resale & jobs" value={num(s.purchNet)} indent />
            <Line label="− Closing stock" value={num(f.closing)} indent />
            <Line label="Cost of sales" value={num(cogs)} strong />
            <Line label="Gross profit" value={num(gp)} strong tone={gp < 0 ? 'red' : undefined} />
            {Object.keys(byCat).sort().map((k) => <Line key={k} label={k} value={num(byCat[k])} indent />)}
            <Line label="Total expenses" value={num(s.expNet)} strong />
            <Line label="Net profit before tax (estimate)" value={num(profit)} strong tone={profit < 0 ? 'red' : 'green'} />
            <Line label="Income tax at 30%" value={num(tax)} />
            <Line label="− WHT credits (customers)" value={num(s.whtCredit)} indent />
            <Line label="− Provisional tax already paid" value={num(f.provisional)} indent />
            <div style={{ marginTop: 14, padding: '14px 16px', borderRadius: 12, background: due > 0 ? T.redWash : T.greenWash, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 800 }}>{due >= 0 ? 'Estimated tax still to pay' : 'Estimated overpayment'}</span>
              <span style={{ fontWeight: 800, fontSize: 20, color: due > 0 ? T.red : T.green }}>{ugx(Math.abs(due))}</span>
            </div>
            {s.assets > 0 && <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 10 }}>Equipment / assets bought this year ({ugx(s.assets)}) are left out of expenses — they are claimed through capital allowances.</div>}
          </Card>
          <Card>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Year figures you enter</div>
            <div style={{ display: 'grid', gap: 12 }}>
              <Field label="Opening stock value (1 July)"><Input type="number" value={f.opening} onChange={(e) => saveFy('opening', e.target.value)} placeholder="0" /></Field>
              <Field label="Closing stock value (30 June)" hint="count your stock at year end"><Input type="number" value={f.closing} onChange={(e) => saveFy('closing', e.target.value)} placeholder="0" /></Field>
              <Field label="Provisional tax paid this year"><Input type="number" value={f.provisional} onChange={(e) => saveFy('provisional', e.target.value)} placeholder="0" /></Field>
            </div>
            <div style={{ marginTop: 14 }}><Button variant="ghost" icon="download" onClick={() => exportXlsx(`KAVO-Income-${fyLabel(fy).replace(/[ /]/g, '-')}.xlsx`, [
              ['Income statement', [['KAVO GRID (U) LIMITED — ' + fyLabel(fy) + ' (estimate)', ''], ['Sales (excl. VAT)', s.salesNet], ['Opening stock', Number(f.opening) || 0], ['Purchases', s.purchNet], ['Closing stock', Number(f.closing) || 0], ['Cost of sales', cogs], ['Gross profit', gp], [], ...Object.keys(byCat).sort().map((k) => [k, byCat[k]]), ['Total expenses', s.expNet], [], ['Net profit', profit], ['Tax at 30%', tax], ['WHT credits', s.whtCredit], ['Provisional paid', Number(f.provisional) || 0], ['Balance', due]]],
              ['All entries', [ENTRY_HEAD, ...list.map(entryRow)]]])}>Export year to Excel</Button></div>
          </Card>
        </div>
      </div>
    );
  }

  function TaxTab({ month, setMonth, onEfris }) {
    const all = useAllEntries();
    const [sub, setSub] = React.useState('vat');
    const ym = month.length === 7 ? month : monthOf(todayISO());
    const [fy, setFy] = React.useState(fyOf(ym));
    const fys = [...new Set([...all.map((e) => fyOf(monthOf(e.date))), fyOf(monthOf(todayISO()))])].sort().reverse();
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <Chip on={sub === 'vat'} onClick={() => setSub('vat')}>VAT return</Chip>
          <Chip on={sub === 'wht'} onClick={() => setSub('wht')}>Withholding tax</Chip>
          <Chip on={sub === 'income'} onClick={() => setSub('income')}>Income tax</Chip>
          <div style={{ flex: 1 }} />
          {sub === 'income' ? <Select value={String(fy)} onChange={(v) => setFy(Number(v))} width={180} options={fys.map((y) => ({ value: String(y), label: fyLabel(y) }))} />
            : <Select value={ym} onChange={setMonth} width={200} options={monthOptions(all)} />}
        </div>
        {sub === 'vat' && <VatReturn ym={ym} onEfris={onEfris} />}
        {sub === 'wht' && <WhtReturn ym={ym} />}
        {sub === 'income' && <IncomeTax fy={fy} />}
      </div>
    );
  }

  // ── Settings ─────────────────────────────────────────────────────────────
  function SettingsTab() {
    const cfg = useCfg();
    const auth = useAuth ? useAuth() : null;
    const isAdmin = !!auth && auth.role === 'admin';
    const [f, setF] = React.useState({ tin: cfg.tin, vatRate: cfg.vatRate, whtRate: cfg.whtRate, vatFrom: cfg.vatFrom, saleCats: cfg.saleCats.join('\n'), purchaseCats: cfg.purchaseCats.join('\n'), expenseCats: cfg.expenseCats.join('\n') });
    const lines = (s) => String(s).split('\n').map((x) => x.trim()).filter(Boolean);
    const save = () => { CfgStore.set({ ...getCfg(), tin: f.tin, vatRate: Number(f.vatRate) || 18, whtRate: Number(f.whtRate) || 6, vatFrom: f.vatFrom, saleCats: lines(f.saleCats), purchaseCats: lines(f.purchaseCats), expenseCats: lines(f.expenseCats) }); ToastStore.push('Accounts settings saved.', { title: 'Saved', icon: 'check', tone: 'ok' }); };
    return (
      <Card>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
          <Field label="VAT registered?">
            <div style={{ display: 'flex', gap: 8 }}>
              <Chip on={cfg.vatRegistered === true} onClick={() => isAdmin && CfgStore.set({ ...getCfg(), vatRegistered: true })}>Yes</Chip>
              <Chip on={cfg.vatRegistered === false} onClick={() => isAdmin && CfgStore.set({ ...getCfg(), vatRegistered: false })}>No</Chip>
            </div>
          </Field>
          <Field label="Company TIN"><Input value={f.tin} onChange={(e) => setF({ ...f, tin: e.target.value })} /></Field>
          <Field label="VAT registered from" hint="date on VAT certificate"><Input type="date" value={f.vatFrom} onChange={(e) => setF({ ...f, vatFrom: e.target.value })} /></Field>
          <Field label="VAT rate %"><Input type="number" value={f.vatRate} onChange={(e) => setF({ ...f, vatRate: e.target.value })} /></Field>
          <Field label="Default WHT rate %"><Input type="number" value={f.whtRate} onChange={(e) => setF({ ...f, whtRate: e.target.value })} /></Field>
          <div />
          <Field label="Sales categories" hint="one per line"><Textarea rows={6} value={f.saleCats} onChange={(e) => setF({ ...f, saleCats: e.target.value })} /></Field>
          <Field label="Purchase categories" hint="one per line"><Textarea rows={6} value={f.purchaseCats} onChange={(e) => setF({ ...f, purchaseCats: e.target.value })} /></Field>
          <Field label="Expense categories" hint="one per line"><Textarea rows={6} value={f.expenseCats} onChange={(e) => setF({ ...f, expenseCats: e.target.value })} /></Field>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>{isAdmin ? <Button icon="check" onClick={save}>Save settings</Button> : <span style={{ color: T.sub, fontWeight: 600 }}>Only the admin can change these settings.</span>}</div>
      </Card>
    );
  }

  // ── Page ─────────────────────────────────────────────────────────────────
  function AdminAccounts() {
    const cfg = useCfg();
    const auth = useAuth ? useAuth() : null;
    const [tab, setTab] = React.useState('overview');
    const [month, setMonth] = React.useState(monthOf(todayISO()));
    const [edit, setEdit] = React.useState(null);
    const [efris, setEfris] = React.useState(null);
    const dns = useDeliveryList();
    const openNew = (type) => setEdit({ type });
    const openEdit = (e) => { if (e.source === 'delivery') { const x = dns.find((y) => y.id === e.dnId); if (x) setEfris(x); } else setEdit(e); };
    const go = (t) => setTab(t);
    const TABS = [{ id: 'overview', label: 'Overview' }, { id: 'entries', label: 'Sales, purchases & expenses' }, { id: 'tax', label: 'Tax returns' }, { id: 'settings', label: 'Settings' }];
    return (
      <div>
        <PageHead title="Accounts" sub="Sales invoices, local purchases and expenses — with receipt numbers, EFRIS FDNs and tax figures">
          <Button variant="ghost" icon="plus" onClick={() => openNew('sale')}>Sales invoice</Button>
          <Button variant="ghost" icon="plus" onClick={() => openNew('expense')}>Expense</Button>
          <Button icon="plus" onClick={() => openNew('purchase')}>Local purchase</Button>
        </PageHead>
        {cfg.vatRegistered == null && (
          <Note tone="warn">
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Is KAVO Grid registered for VAT?</div>
            This decides whether sales carry 18% VAT and whether VAT on purchases can be claimed. Check your URA registration (VAT appears as a tax head on your TIN certificate).
            {auth && auth.role === 'admin' && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Button size="sm" onClick={() => CfgStore.set({ ...getCfg(), vatRegistered: true })}>Yes, VAT registered</Button>
              <Button size="sm" variant="ghost" onClick={() => CfgStore.set({ ...getCfg(), vatRegistered: false })}>No, not VAT registered</Button>
            </div>}
          </Note>
        )}
        <div style={{ display: 'flex', gap: 6, borderBottom: `1px solid ${T.line}`, marginBottom: 18, overflowX: 'auto' }}>
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{ border: 'none', background: 'none', padding: '11px 14px', fontFamily: F, fontSize: 14, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap',
              color: tab === t.id ? T.blue : T.sub, borderBottom: `2.5px solid ${tab === t.id ? T.blue : 'transparent'}`, marginBottom: -1 }}>{t.label}</button>
          ))}
        </div>
        {tab === 'overview' && <OverviewTab month={month} setMonth={setMonth} go={go} />}
        {tab === 'entries' && <EntriesTab month={month} setMonth={setMonth} openNew={openNew} openEdit={openEdit} />}
        {tab === 'tax' && <TaxTab month={month} setMonth={setMonth} onEfris={setEfris} />}
        {tab === 'settings' && <SettingsTab />}
        {edit && <EntryModal initial={edit} onClose={() => setEdit(null)} />}
        {efris && <EfrisModal delivery={efris} onClose={() => setEfris(null)} />}
      </div>
    );
  }

  Object.assign(window, { KG_EfrisModal: EfrisModal, KG_efrisDocs: efrisDocs, KG_efrisDouble: doubleCheck, KG_useDeliveryValues: useDeliveryValues, AdminAccounts, A_accountsCalc: calc, A_accountsSummarise: summarise });
})();
