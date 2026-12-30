// accounts.jsx — Accounts: a simple Tally-style book for KAVO Grid.
// Record sales invoices, local purchases and expenses with their invoice /
// receipt numbers and EFRIS FDN (Fiscal Document Number). The module totals
// everything per month and per financial year and prepares working figures
// for the URA VAT return, withholding tax and income tax.
// Stored in pps_accounts (entries) and pps_accounts_cfg (settings) — both
// admin-only keys on the server.
// v53: full double-entry books on top (vouchers in pps_vouchers): Day Book,
// ledgers, cash & bank books, Trial Balance, P&L, Balance Sheet, receivables /
// payables ageing, bank reconciliation, payroll, period lock and audit trail.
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
  const saveEntry = (x) => { const l = EntryStore.get().slice(); const i = l.findIndex((y) => y.id === x.id); x = logged({ ...x, updatedAt: new Date().toISOString() }, i >= 0 ? 'edited' : 'created', i >= 0 ? l[i] : null); if (i >= 0) l[i] = x; else l.unshift(x); EntryStore.set(l); return x; };
  // v53: deleting keeps a tombstone so the audit trail shows who removed what.
  const removeEntry = (id) => EntryStore.set(EntryStore.get().map((x) => (x.id === id ? logged({ ...x, deletedAt: new Date().toISOString() }, 'deleted', x) : x)));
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
    const listAll = useStore(EntryStore);
    const list = React.useMemo(() => listAll.filter((x) => x && !x.deletedAt && TYPES[x.type]), [listAll]);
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
    const moneyOpts = moneyLedgers(ledgerIndex(cfg, [], [])).map((l) => ({ value: l.id, label: l.name }));
    const locked = lockedOn(cfg, f.date);

    const save = (again) => {
      if (f.type !== 'expense' && !String(f.party).trim()) { ToastStore.push(`Enter the ${t.party.toLowerCase()} name.`, { title: 'Missing name', icon: 'doc', tone: 'error' }); return; }
      if (f.type === 'expense' && !String(f.docNo).trim() && !String(f.fdn).trim()) { ToastStore.push('Enter the receipt number or the FDN on the receipt.', { title: 'Missing receipt no.', icon: 'doc', tone: 'error' }); return; }
      if (!(Number(f.amount) > 0)) { ToastStore.push('Enter the amount.', { title: 'Missing amount', icon: 'doc', tone: 'error' }); return; }
      if (!f.date) { ToastStore.push('Enter the date.', { title: 'Missing date', icon: 'doc', tone: 'error' }); return; }
      if (fdnDup) { ToastStore.push(`This FDN is already recorded (${fdnDup.party}, ${shortDate(fdnDup.date)}).`, { title: 'Duplicate FDN', icon: 'lock', tone: 'error' }); return; }
      if (lockedOn(cfg, f.date) || (initial && initial.createdAt && lockedOn(cfg, initial.date))) { ToastStore.push(lockMsg(cfg), { title: 'Period locked', icon: 'lock', tone: 'error' }); return; }
      if (f.payStatus === 'Part paid' && !(Number(f.paidAmount) > 0)) { ToastStore.push('Enter how much was paid now.', { title: 'Part payment', icon: 'doc', tone: 'error' }); return; }
      const vatMode = notVat && f.type === 'sale' ? 'none' : f.vatMode;
      const x = { ...f, vatMode, party: String(f.party).trim(), tin: String(f.tin).trim(), docNo: String(f.docNo).trim(), fdn: String(f.fdn).replace(/\s/g, ''),
        amount: Number(f.amount) || 0, whtRate: Number(f.whtRate) || 0, paidAmount: f.payStatus === 'Part paid' ? Number(f.paidAmount) || 0 : undefined, payLedger: f.payStatus === 'Unpaid' ? undefined : (f.payLedger || undefined), ...calc({ ...f, vatMode }, cfg),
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
              <Field label="Paid from"><Select value={f.payLedger || payLedgerOf(f.method, null, cfg)} onChange={(v) => set('payLedger', v)} options={moneyOpts} /></Field>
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
          <Field label="Payment status" hint={f.type === 'sale' ? 'at the time of the invoice' : 'at the time of the bill'}><Select value={f.payStatus} onChange={(v) => set('payStatus', v)} options={PAY} /></Field>
          {f.payStatus !== 'Unpaid' && <Field label="Paid by"><Select value={f.method} onChange={(v) => setF((s) => ({ ...s, method: v, payLedger: '' }))} options={METHODS.filter((x) => x !== 'Credit')} /></Field>}
          {f.payStatus !== 'Unpaid' && <Field label={f.type === 'sale' ? 'Received into' : 'Paid from'}><Select value={f.payLedger || payLedgerOf(f.method, null, cfg)} onChange={(v) => set('payLedger', v)} options={moneyOpts} /></Field>}
          {f.payStatus === 'Part paid' && <Field label="Amount paid now (UGX)" hint="the rest stays owed"><Input type="number" min="0" value={f.paidAmount || ''} onChange={(e) => set('paidAmount', e.target.value)} placeholder="0" /></Field>}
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
          {locked && <Note tone="red">{lockMsg(cfg)}</Note>}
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
    const outst = useOutstanding();
    const [type, setType] = React.useState('all');
    const [q, setQ] = React.useState('');
    const [flag, setFlag] = React.useState('');
    const list = all.filter((e) => (month === 'all' || monthOf(e.date) === month || (month.startsWith('FY') && fyOf(monthOf(e.date)) === Number(month.slice(2)))) && (type === 'all' || e.type === type))
      .filter((e) => !q || [e.party, e.tin, e.docNo, e.fdn, e.description, e.category].some((v) => norm(v).includes(norm(q))))
      .filter((e) => !flag || (flag === 'nofdn' ? e.type !== 'sale' && e.vat > 0 && !e.fdn : flag === 'unpaid' ? statusOf(e, outst) && statusOf(e, outst) !== 'Paid' : true))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
    const tot = list.reduce((s, e) => ({ net: s.net + e.net, vat: s.vat + e.vat, gross: s.gross + e.gross, wht: s.wht + (e.wht || 0) }), { net: 0, vat: 0, gross: 0, wht: 0 });
    const fys = [...new Set([...all.map((e) => fyOf(monthOf(e.date))), fyOf(monthOf(todayISO()))])].sort().reverse();
    const del = (e) => lockedOn(cfg, e.date) ? ToastStore.push(lockMsg(cfg), { title: 'Period locked', icon: 'lock', tone: 'error' }) : ConfirmStore.open({ title: 'Delete entry', sub: `${TYPES[e.type].label} · ${e.party}`, body: `Delete this entry of ${ugx(e.gross)}? Totals and tax figures will change.`, confirmLabel: 'Delete', danger: true,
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
                  <Td>{e.source === 'delivery' ? <span style={{ fontSize: 11.5, fontWeight: 800, color: e.kind === 'credit' ? T.red : T.green, background: e.kind === 'credit' ? T.redWash : T.greenWash, padding: '3px 8px', borderRadius: 999 }}>{e.kind === 'credit' ? 'Credit note' : 'EFRIS'}</span> : (() => { const st = statusOf(e, outst); return <span title={st !== 'Paid' ? 'Still owed: ' + num(outst[e.id] || 0) : ''} style={{ fontSize: 12, fontWeight: 800, color: st === 'Paid' ? T.green : st === 'Part paid' ? T.blue : T.amberInk || '#9A6700' }}>{st}</span>; })()}</Td>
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
        <MoneyPosition go={go} />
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
          <Field label="Books start date" hint="date of your opening balances"><Input type="date" value={cfg.booksFrom || ''} disabled={!isAdmin} onChange={(e) => CfgStore.set({ ...getCfg(), booksFrom: e.target.value })} /></Field>
          <Field label="Lock the books up to" hint="no adding, editing or deleting before this date">
            <div style={{ display: 'flex', gap: 8 }}><Input type="date" value={cfg.lockBefore ? addDays(cfg.lockBefore, -1) : ''} disabled={!isAdmin} onChange={(e) => CfgStore.set({ ...getCfg(), lockBefore: e.target.value ? addDays(e.target.value, 1) : '' })} />
            {cfg.lockBefore && isAdmin && <Button size="sm" variant="ghost" onClick={() => CfgStore.set({ ...getCfg(), lockBefore: '' })}>Unlock</Button>}</div>
          </Field>
          <Field label="Payment methods go to" hint="which cash / bank account each method uses" full>
            <div style={{ display: 'grid', gap: 6 }}>{['Cash', 'Mobile Money', 'Bank Transfer', 'Cheque', 'Card'].map((m) => (
              <div key={m} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><span style={{ width: 110, fontSize: 13, fontWeight: 700 }}>{m}</span>
                <div style={{ flex: 1, minWidth: 0 }}><Select value={payLedgerOf(m, null, cfg)} onChange={(v) => isAdmin && CfgStore.set({ ...getCfg(), payLedgers: { ...(getCfg().payLedgers || {}), [m]: v } })} options={moneyLedgers(ledgerIndex(cfg, [], [])).map((l) => ({ value: l.id, label: l.name }))} /></div></div>))}
              <span style={{ fontSize: 12, color: T.sub, fontWeight: 600 }}>Add more bank accounts in Books › Ledgers (group "Bank & mobile money").</span></div>
          </Field>
          <Field label="Sales categories" hint="one per line"><Textarea rows={6} value={f.saleCats} onChange={(e) => setF({ ...f, saleCats: e.target.value })} /></Field>
          <Field label="Purchase categories" hint="one per line"><Textarea rows={6} value={f.purchaseCats} onChange={(e) => setF({ ...f, purchaseCats: e.target.value })} /></Field>
          <Field label="Expense categories" hint="one per line"><Textarea rows={6} value={f.expenseCats} onChange={(e) => setF({ ...f, expenseCats: e.target.value })} /></Field>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>{isAdmin ? <Button icon="check" onClick={save}>Save settings</Button> : <span style={{ color: T.sub, fontWeight: 600 }}>Only the admin can change these settings.</span>}</div>
      </Card>
    );
  }

  // ═════════════════════ BOOKS — double entry (Tally-style) ═════════════════════
  // v53. Every sale, purchase and expense above, every EFRIS-invoiced delivery,
  // every customer receipt linked to such a delivery, and every voucher below is
  // posted to ledgers by double entry (Dr = Cr). From those postings come the
  // Day Book, ledger statements, cash & bank books, Trial Balance, Profit & Loss,
  // Balance Sheet, receivables & payables with ageing and bank reconciliation.
  // Vouchers live in pps_vouchers; ledger masters, opening balances, the period
  // lock and bank reconciliation marks live in pps_accounts_cfg.
  const VoucherStore = mkStore('pps_vouchers', () => [], Array.isArray);
  const whoAmI = () => {
    try { const a = window.AuthStore && window.AuthStore.get && window.AuthStore.get(); if (a) return [a.firstName, a.lastName].filter(Boolean).join(' ') || a.username || 'Admin'; } catch (e) {}
    return 'Admin';
  };
  const logged = (x, act, prev) => ({ ...x, log: [...((prev && prev.log) || x.log || []), { at: new Date().toISOString(), by: whoAmI(), act, amount: x.gross != null ? x.gross : x.total }].slice(-30) });
  const lockedOn = (cfg, iso) => !!(cfg.lockBefore && iso && String(iso) < cfg.lockBefore);
  const lockMsg = (cfg) => `The books are locked up to ${shortDate(addDays(cfg.lockBefore, -1))}. Unlock in Accounts › Settings to change older records.`;
  const addDays = (iso, k) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + k); return d.toISOString().slice(0, 10); };
  const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'other';

  // Tally's standard groups. side: A = asset, L = liability / capital, I = income, E = expense.
  const GROUPS = {
    capital: { label: 'Capital account', side: 'L' }, loans: { label: 'Loans (liability)', side: 'L' },
    curLiab: { label: 'Current liabilities', side: 'L' }, duties: { label: 'Duties & taxes', side: 'L' }, creditors: { label: 'Sundry creditors (suppliers)', side: 'L' },
    fixed: { label: 'Fixed assets', side: 'A' }, bank: { label: 'Bank & mobile money', side: 'A' }, cash: { label: 'Cash in hand', side: 'A' },
    debtors: { label: 'Sundry debtors (customers)', side: 'A' }, curAssets: { label: 'Current assets', side: 'A' }, stock: { label: 'Stock in hand', side: 'A' },
    sales: { label: 'Sales accounts', side: 'I' }, dirInc: { label: 'Direct income', side: 'I' }, indInc: { label: 'Other income', side: 'I' },
    purchases: { label: 'Purchase accounts', side: 'E' }, dirExp: { label: 'Direct expenses', side: 'E' }, indExp: { label: 'Indirect expenses', side: 'E' },
  };
  const GROUP_OPTS = Object.keys(GROUPS).map((k) => ({ value: k, label: GROUPS[k].label }));
  const SYS_LEDGERS = [
    ['L_CASH', 'Cash', 'cash'], ['L_BANK', 'Bank account', 'bank'], ['L_MOMO', 'Mobile Money', 'bank'],
    ['L_CAPITAL', "Capital (owner's money)", 'capital'], ['L_DRAW', 'Drawings', 'capital'], ['L_STOCK', 'Stock in hand (opening)', 'stock'],
    ['L_VAT_OUT', 'Output VAT (on sales)', 'duties'], ['L_VAT_IN', 'Input VAT (on purchases)', 'duties'], ['L_WHT_PAY', 'WHT payable to URA', 'duties'],
    ['L_PAYE', 'PAYE payable', 'duties'], ['L_NSSF', 'NSSF payable', 'duties'], ['L_ITAX', 'Income tax payable', 'duties'],
    ['L_WHT_REC', 'WHT withheld by customers', 'curAssets'], ['L_SAL_PAY', 'Salaries payable', 'curLiab'], ['L_SUSPENSE', 'Suspense', 'curLiab'],
    ['L_ACCDEP', 'Accumulated depreciation', 'fixed'], ['L_DEPR', 'Depreciation', 'indExp'], ['L_NSSF_ER', 'NSSF employer 10%', 'indExp'],
    ['L_DISC_REC', 'Discount received', 'indInc'], ['L_DISC_ALL', 'Discount allowed', 'indExp'],
  ];
  const catLedger = (type, cat) => {
    if (type === 'sale') return 'S:' + slug(cat || 'Goods');
    if (type === 'purchase') return 'P:' + slug(cat || 'Stock for resale');
    return 'E:' + slug(cat || 'Other expenses');
  };
  const partyId = (side, name) => (side === 'D' ? 'D:' : 'C:') + (norm(name) || (side === 'D' ? 'cash customers' : 'cash suppliers'));
  const payLedgerOf = (method, explicit, cfg) => {
    if (explicit) return explicit;
    const m = (cfg.payLedgers || {})[method]; if (m) return m;
    const s = norm(method);
    if (/cash/.test(s) && !/delivery/.test(s)) return 'L_CASH';
    if (/mo(bile)?\s*money|momo|mtn|airtel/.test(s)) return 'L_MOMO';
    if (/delivery/.test(s)) return 'L_CASH';
    return 'L_BANK';
  };

  // All ledgers: system + category + parties (from data) + ones you created.
  function ledgerIndex(cfg, entries, vouchers) {
    const idx = {};
    const put = (id, name, group, extra) => { if (!idx[id]) idx[id] = { id, name, group, opening: 0, sys: false, ...extra }; };
    SYS_LEDGERS.forEach(([id, name, group]) => put(id, name, group, { sys: true }));
    (cfg.saleCats || []).forEach((c) => put(catLedger('sale', c), 'Sales — ' + c, /other income/i.test(c) ? 'indInc' : 'sales', { sys: true }));
    (cfg.purchaseCats || []).forEach((c) => put(catLedger('purchase', c), /equipment|asset/i.test(c) ? 'Equipment & assets' : 'Purchases — ' + c, /equipment|asset/i.test(c) ? 'fixed' : 'purchases', { sys: true }));
    (cfg.expenseCats || []).forEach((c) => put(catLedger('expense', c), c, 'indExp', { sys: true }));
    (cfg.ledgers || []).forEach((l) => { if (l && l.id && !l.deleted) idx[l.id] = { ...(idx[l.id] || {}), ...l, opening: 0, custom: true }; });
    entries.forEach((e) => {
      const nm = (e.party || '').trim();
      if (e.type === 'sale') put(partyId('D', nm), nm || 'Cash customers', 'debtors', { party: true });
      else put(partyId('C', nm), nm || 'Cash suppliers', 'creditors', { party: true });
      put(catLedger(e.type, e.category), e.category || (e.type === 'sale' ? 'Sales' : e.type === 'purchase' ? 'Purchases' : 'Other expenses'), e.type === 'sale' ? 'sales' : e.type === 'purchase' ? 'purchases' : 'indExp');
    });
    vouchers.forEach((v) => (v.lines || []).forEach((ln) => { if (ln.l && !idx[ln.l]) put(ln.l, ln.name || ln.l.slice(2), ln.l.startsWith('D:') ? 'debtors' : ln.l.startsWith('C:') ? 'creditors' : 'curLiab', { party: /^[DC]:/.test(ln.l) }); }));
    Object.keys(cfg.names || {}).forEach((id) => { if (idx[id] && cfg.names[id]) idx[id].name = cfg.names[id]; });
    Object.keys(cfg.openings || {}).forEach((id) => { if (idx[id]) idx[id].opening = Number(cfg.openings[id]) || 0; });
    return idx;
  }

  // Turn every record into balanced postings. amt > 0 is Dr, amt < 0 is Cr.
  function buildPostings(entries, vouchers, receipts, cfg) {
    const out = [];
    const regd = cfg.vatRegistered !== false;
    entries.forEach((e) => {
      const lines = []; const add = (l, a, bill) => { if (Math.abs(a) >= 0.5) lines.push({ l, amt: r0(a), bill }); };
      const gross = Number(e.gross) || 0, net = Number(e.net) || 0, vat = Number(e.vat) || 0, wht = Number(e.wht) || 0;
      const paidNow = e.source === 'delivery' ? 0 : e.payStatus === 'Paid' ? gross - wht : e.payStatus === 'Part paid' ? Math.min(Number(e.paidAmount) || 0, gross - wht) : 0;
      const payL = payLedgerOf(e.method, e.payLedger, cfg);
      if (e.type === 'sale') {
        const D = partyId('D', e.party);
        add(D, gross, e.id); add(catLedger('sale', e.category), -net); add('L_VAT_OUT', -vat);
        if (wht) { add('L_WHT_REC', wht); add(D, -wht, e.id); }
        if (paidNow) { add(payL, paidNow); add(D, -paidNow, e.id); }
      } else {
        const C = partyId('C', e.party);
        const claim = regd && vat > 0 && String(e.fdn || '').trim();
        add(catLedger(e.type, e.category), claim ? net : gross); if (claim) add('L_VAT_IN', vat);
        add(C, -gross, e.id);
        if (wht) { add(C, wht, e.id); add('L_WHT_PAY', -wht); }
        if (paidNow) { add(C, paidNow, e.id); add(payL, -paidNow); }
      }
      out.push({ key: 'e:' + e.id, date: e.date, vtype: e.source === 'delivery' ? (e.kind === 'credit' ? 'Credit note' : 'Sales (EFRIS)') : TYPES[e.type].label, no: e.docNo || '', narration: [e.party, e.description || e.category].filter(Boolean).join(' — '),
        src: e.source === 'delivery' ? 'delivery' : 'entry', ref: e, lines, billLabel: e.docNo || shortDate(e.date), created: e.createdAt || '' });
    });
    // Customer receipts (Receipts page) that pay an EFRIS-invoiced delivery in the books.
    const dnSale = {}; entries.forEach((e) => { if (e.source === 'delivery' && e.kind !== 'credit' && !dnSale[e.dnId]) dnSale[e.dnId] = e; });
    const booked = new Set(vouchers.filter((v) => v.receiptId && !v.deletedAt).map((v) => v.receiptId));
    receipts.forEach((r) => {
      const m = /^dn:(.+)$/.exec(r.sourceKey || ''); const e = m && dnSale[m[1]];
      if (!e || booked.has(r.id)) return;
      const amt = Number(r.amountPaid) || 0; if (!(amt > 0)) return;
      const D = partyId('D', e.party);
      out.push({ key: 'r:' + r.id, date: String(r.date || '').slice(0, 10), vtype: 'Receipt (customer)', no: r.number || '', narration: `${r.clientName || e.party} — ${r.method || ''} for ${e.docNo}`,
        src: 'receipt', ref: r, lines: [{ l: payLedgerOf(r.method, null, cfg), amt: r0(amt) }, { l: D, amt: -r0(amt), bill: e.id }], created: r.createdAt || '' });
    });
    vouchers.filter((v) => !v.deletedAt).forEach((v) => {
      out.push({ key: 'v:' + v.id, date: v.date, vtype: v.vtype, no: v.no, narration: v.narration || '', src: 'voucher', ref: v,
        lines: (v.lines || []).map((ln) => ({ l: ln.l, amt: r0((Number(ln.dr) || 0) - (Number(ln.cr) || 0)), bill: ln.bill || undefined })).filter((ln) => ln.amt), created: v.createdAt || '' });
    });
    out.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.created || '').localeCompare(b.created || ''));
    return out;
  }

  function useBooks() {
    const entries = useAllEntries();
    const vouchersAll = useStore(VoucherStore);
    const receipts = window.useReceipts ? window.useReceipts() : [];
    const cfgRaw = useStore(CfgStore);
    const cfg = React.useMemo(() => getCfg(), [cfgRaw]);
    return React.useMemo(() => {
      const vouchers = vouchersAll.filter((v) => !v.deletedAt);
      const postings = buildPostings(entries, vouchers, receipts, cfg);
      const L = ledgerIndex(cfg, entries, vouchers);
      postings.forEach((p) => p.lines.forEach((ln) => { if (!L[ln.l]) L[ln.l] = { id: ln.l, name: ln.l.replace(/^[A-Z]+:/, ''), group: ln.l.startsWith('D:') ? 'debtors' : ln.l.startsWith('C:') ? 'creditors' : 'curLiab', opening: 0 }; }));
      const openDiff = Object.values(L).reduce((t, l) => t + (Number(l.opening) || 0), 0);
      const balance = (id, upto, from) => { let b = from ? 0 : (L[id] ? Number(L[id].opening) || 0 : 0); postings.forEach((p) => { if ((upto && p.date > upto) || (from && p.date < from)) return; p.lines.forEach((ln) => { if (ln.l === id) b += ln.amt; }); }); return b; };
      // Balances of every ledger up to a date (one pass).
      const balancesAt = (upto, from) => { const b = {}; Object.keys(L).forEach((id) => { b[id] = from ? 0 : Number(L[id].opening) || 0; }); postings.forEach((p) => { if ((upto && p.date > upto) || (from && p.date < from)) return; p.lines.forEach((ln) => { b[ln.l] = (b[ln.l] || 0) + ln.amt; }); }); return b; };
      return { entries, vouchers, vouchersAll, receipts, cfg, postings, L, openDiff, balance, balancesAt };
    }, [entries, vouchersAll, receipts, cfg]);
  }
  const moneyLedgers = (L) => Object.values(L).filter((l) => l.group === 'cash' || l.group === 'bank').sort((a, b) => (a.group === 'cash' ? -1 : 1) - (b.group === 'cash' ? -1 : 1) || a.name.localeCompare(b.name));
  const dc = (v) => (Math.abs(v) < 0.5 ? '—' : num(Math.abs(v)) + (v > 0 ? ' Dr' : ' Cr'));

  // Bills still open for a party (bill-wise, like Tally). Unallocated payments
  // are applied to the oldest bills first.
  function billsOf(books, ledgerId, upto) {
    const bills = {}, order = []; let onAcc = 0;
    const op = Number((books.L[ledgerId] || {}).opening) || 0;
    if (op) { bills.__open = { id: '__open', label: 'Opening balance', date: books.cfg.booksFrom || '', amt: op }; order.push('__open'); }
    books.postings.forEach((p) => { if (upto && p.date > upto) return; p.lines.forEach((ln) => {
      if (ln.l !== ledgerId) return;
      if (ln.bill) { if (!bills[ln.bill]) { bills[ln.bill] = { id: ln.bill, label: p.billLabel || p.no || shortDate(p.date), date: p.date, amt: 0, narration: p.narration }; order.push(ln.bill); } bills[ln.bill].amt += ln.amt; if (p.key === 'e:' + ln.bill) { bills[ln.bill].label = p.billLabel || bills[ln.bill].label; bills[ln.bill].date = p.date; } }
      else onAcc += ln.amt;
    }); });
    const list = order.map((k) => bills[k]).filter((b) => Math.abs(b.amt) >= 1).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    list.forEach((b) => { if (!onAcc || Math.sign(onAcc) === Math.sign(b.amt)) return; const take = Math.sign(b.amt) * Math.min(Math.abs(b.amt), Math.abs(onAcc)); b.amt -= take; onAcc += take; });
    return { bills: list.filter((b) => Math.abs(b.amt) >= 1), onAccount: onAcc };
  }
  // Remaining balance on each sale / purchase / expense (for "Paid / Part paid / Unpaid").
  function useOutstanding() {
    const books = useBooks();
    return React.useMemo(() => {
      const m = {}; const seen = new Set();
      books.entries.forEach((e) => { const id = partyId(e.type === 'sale' ? 'D' : 'C', e.party); if (seen.has(id)) return; seen.add(id); billsOf(books, id).bills.forEach((b) => { m[b.id] = Math.abs(b.amt); }); });
      return m;
    }, [books]);
  }
  const statusOf = (e, out) => {
    if (e.source === 'delivery') return null;
    const due = (Number(e.gross) || 0) - (Number(e.wht) || 0); const left = out[e.id] || 0;
    return left < 1 ? 'Paid' : left < due - 1 ? 'Part paid' : 'Unpaid';
  };

  // ── Period helpers ───────────────────────────────────────────────────────
  const fyStart = (y) => y + '-07-01', fyEnd = (y) => (y + 1) + '-06-30';
  const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return ym + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0'); };
  function PeriodPicker({ from, to, set, single }) {
    const t = todayISO(), ym = monthOf(t), fy = fyOf(ym);
    const presets = single
      ? [['Today', t], ['End of last month', monthEnd(addMonths(ym, -1))], [`End of ${fyLabel(fy - 1)}`, fyEnd(fy - 1)]]
      : [['This month', ym + '-01', t], ['Last month', addMonths(ym, -1) + '-01', monthEnd(addMonths(ym, -1))], [fyLabel(fy), fyStart(fy), fyEnd(fy)], [fyLabel(fy - 1), fyStart(fy - 1), fyEnd(fy - 1)]];
    return (
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {!single && <Input type="date" value={from} onChange={(e) => set(e.target.value, to)} style={{ width: 160 }} />}
        {!single && <span style={{ color: T.sub, fontWeight: 700 }}>to</span>}
        <Input type="date" value={to} onChange={(e) => set(single ? null : from, e.target.value)} style={{ width: 160 }} />
        {presets.map((p) => <Chip key={p[0]} on={single ? to === p[1] : from === p[1] && to === p[2]} onClick={() => (single ? set(null, p[1]) : set(p[1], p[2]))}>{p[0]}</Chip>)}
      </div>
    );
  }
  const usePeriod = () => { const t = todayISO(); const fy = fyOf(monthOf(t)); const [p, setP] = React.useState({ from: fyStart(fy), to: t }); return [p, (f, to) => setP((s) => ({ from: f == null ? s.from : f, to: to == null ? s.to : to }))]; };

  // ── Print (a clean A4 page) ──────────────────────────────────────────────
  function printReport(title, sub, head, rows, foot) {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const isNum = (v) => typeof v === 'number' || /^[\d,.\- ]+(Dr|Cr)?$/.test(String(v || '')) && /\d/.test(String(v || ''));
    const cell = (v, th) => `<${th ? 'th' : 'td'} class="${!th && isNum(v) ? 'n' : ''}">${esc(typeof v === 'number' ? num(v) : v)}</${th ? 'th' : 'td'}>`;
    const w = window.open('', '_blank'); if (!w) { ToastStore.push('Allow pop-ups to print.', { title: 'Print', icon: 'doc', tone: 'warn' }); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      body{font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#0B1A33;margin:28px;font-size:12px}h1{font-size:18px;margin:0}.s{color:#5A6B85;margin:4px 0 16px;font-weight:600}
      table{width:100%;border-collapse:collapse}th{background:#0B1A33;color:#fff;text-align:left;padding:7px 8px;font-size:11px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      td{padding:6px 8px;border-bottom:1px solid #E4E9F2}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}tr.b td{font-weight:800;background:#F2F5FA;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .f{margin-top:18px;color:#8A98B0;font-size:10.5px}@page{size:A4;margin:14mm}</style></head><body>
      <h1>KAVO GRID (U) LIMITED — ${esc(title)}</h1><div class="s">${esc(sub)}</div>
      <table><thead><tr>${head.map((h) => cell(h, true)).join('')}</tr></thead><tbody>${rows.map((r) => `<tr class="${r.bold ? 'b' : ''}">${(r.cells || r).map((c) => cell(c)).join('')}</tr>`).join('')}</tbody></table>
      ${foot ? `<div class="s" style="margin-top:12px">${esc(foot)}</div>` : ''}<div class="f">Printed ${new Date().toLocaleString('en-GB')} by ${esc(whoAmI())}</div>
      <script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  }
  const ReportBar = ({ children, onExport, onPrint }) => (
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
      {children}<div style={{ flex: 1 }} />
      {onPrint && <Button variant="ghost" icon="doc" onClick={onPrint}>Print</Button>}
      {onExport && <Button variant="ghost" icon="download" onClick={onExport}>Excel</Button>}
    </div>
  );
  const LedgerLink = ({ books, id, onOpen }) => <span onClick={(e) => { e.stopPropagation(); onOpen && onOpen(id); }} style={{ color: T.blue, fontWeight: 700, cursor: onOpen ? 'pointer' : 'default' }}>{(books.L[id] || {}).name || id}</span>;

  // ── Voucher entry (Payment / Receipt / Contra / Journal / Payroll) ────────
  const VTYPES = {
    Payment: { prefix: 'PV', label: 'Payment', help: 'Money going out — suppliers, expenses, salaries, URA, drawings.', color: T.red },
    Receipt: { prefix: 'RV', label: 'Receipt', help: 'Money coming in — customers, capital, loans, other income.', color: T.green },
    Contra: { prefix: 'CV', label: 'Contra', help: 'Moving money between cash, bank and mobile money (deposits, withdrawals).', color: T.blue },
    Journal: { prefix: 'JV', label: 'Journal', help: 'Adjustments with no cash: depreciation, accruals, corrections, write-offs.', color: T.purple || '#6D28D9' },
    Payroll: { prefix: 'PR', label: 'Payroll', help: 'Monthly salaries with PAYE and NSSF.', color: T.teal || '#0F766E' },
  };
  const nextVoucherNo = (vtype, date, list) => {
    const fy = fyOf(monthOf(date || todayISO())), tag = `${VTYPES[vtype].prefix}/${String(fy).slice(2)}-${String(fy + 1).slice(2)}/`;
    const n = list.filter((v) => String(v.no || '').startsWith(tag)).reduce((m, v) => Math.max(m, parseInt(String(v.no).slice(tag.length), 10) || 0), 0);
    return tag + String(n + 1).padStart(4, '0');
  };
  // Uganda resident monthly PAYE: bands from 1 July 2026 (Income Tax (Amendment) Act 2026); older months use the previous bands.
  function payeOf(gross, ym) {
    const x = Number(gross) || 0; let t;
    if (ym >= '2026-07') t = x <= 335000 ? 0 : x <= 410000 ? (x - 335000) * 0.2 : x <= 485000 ? 15000 + (x - 410000) * 0.25 : 33750 + (x - 485000) * 0.3;
    else t = x <= 235000 ? 0 : x <= 335000 ? (x - 235000) * 0.1 : x <= 410000 ? 10000 + (x - 335000) * 0.2 : 25000 + (x - 410000) * 0.3;
    if (x > 10000000) t += (x - 10000000) * 0.1;
    return r0(t);
  }
  const TEMPLATES = [
    { label: 'Pay a supplier', vtype: 'Payment', note: 'Pick the supplier and the bill you are paying.' },
    { label: 'Pay VAT / WHT / PAYE to URA', vtype: 'Payment', rows: [{ l: 'L_VAT_OUT' }, { l: 'L_WHT_PAY' }, { l: 'L_PAYE' }], narration: 'Payment to URA' },
    { label: 'Pay NSSF', vtype: 'Payment', rows: [{ l: 'L_NSSF' }], narration: 'NSSF contributions' },
    { label: 'Pay salaries (after payroll)', vtype: 'Payment', rows: [{ l: 'L_SAL_PAY' }], narration: 'Salaries paid' },
    { label: 'Owner took money (drawings)', vtype: 'Payment', rows: [{ l: 'L_DRAW' }], narration: 'Drawings' },
    { label: 'Customer paid us', vtype: 'Receipt', note: 'Pick the customer and the invoice being paid.' },
    { label: 'Owner put in money (capital)', vtype: 'Receipt', rows: [{ l: 'L_CAPITAL' }], narration: 'Capital introduced' },
    { label: 'Bank deposit / withdrawal', vtype: 'Contra' },
    { label: 'Depreciation for the year', vtype: 'Journal', rows: [{ l: 'L_DEPR', side: 'dr' }, { l: 'L_ACCDEP', side: 'cr' }], narration: 'Depreciation' },
    { label: 'Monthly payroll', vtype: 'Payroll' },
  ];

  function AccountPicker({ books, value, onChange, filter, placeholder, autoFocus }) {
    const opts = React.useMemo(() => Object.values(books.L).filter((l) => !filter || filter(l)).sort((a, b) => a.name.localeCompare(b.name)), [books, filter]);
    const id = React.useMemo(() => 'acp' + Math.random().toString(36).slice(2, 8), []);
    const [txt, setTxt] = React.useState(value ? (books.L[value] || {}).name || '' : '');
    React.useEffect(() => { if (value && books.L[value] && books.L[value].name !== txt) setTxt(books.L[value].name); }, [value]);
    const resolve = (t) => { const hit = opts.find((l) => norm(l.name) === norm(t)); onChange(hit ? hit.id : '', t); };
    return (
      <React.Fragment>
        <Input list={id} value={txt} autoFocus={autoFocus} onChange={(e) => { setTxt(e.target.value); resolve(e.target.value); }} placeholder={placeholder || 'Type to search accounts…'} />
        <datalist id={id}>{opts.map((l) => <option key={l.id} value={l.name}>{GROUPS[l.group] ? GROUPS[l.group].label : ''}</option>)}</datalist>
      </React.Fragment>
    );
  }

  function VoucherModal({ initial, onClose }) {
    const books = useBooks(); const cfg = books.cfg;
    const editing = !!(initial && initial.createdAt);
    const money = moneyLedgers(books.L);
    const blankRow = (x) => ({ key: A_uid('vr_'), l: '', name: '', amt: '', bill: '', dr: '', cr: '', ...x });
    const [f, setF] = React.useState(() => {
      const vtype = (initial && initial.vtype) || 'Payment';
      const init = Object.fromEntries(Object.entries(initial || {}).filter(([, v]) => v !== undefined));
      const base = { id: A_uid('v_'), vtype, date: todayISO(), narration: '', cashL: money[0] ? money[0].id : 'L_CASH', toL: money[1] ? money[1].id : 'L_BANK', rows: [blankRow()], staff: [{ key: A_uid('st_'), name: '', gross: '', paye: '' }], nssf: true, ...init };
      if (editing && Array.isArray(initial.staff)) base.staff = initial.staff.map((x) => ({ key: A_uid('st_'), name: x.name || '', gross: String(x.g || x.gross || ''), paye: String(x.paye != null ? x.paye : '') }));
      if (editing && initial.lines) {
        const ls = initial.lines;
        if (vtype === 'Payment') { const c = ls.find((x) => Number(x.cr) > 0); base.cashL = c ? c.l : base.cashL; base.rows = ls.filter((x) => Number(x.dr) > 0).map((x) => blankRow({ l: x.l, name: (books.L[x.l] || {}).name || '', amt: String(x.dr), bill: x.bill || '' })); }
        else if (vtype === 'Receipt') { const c = ls.find((x) => Number(x.dr) > 0); base.cashL = c ? c.l : base.cashL; base.rows = ls.filter((x) => Number(x.cr) > 0).map((x) => blankRow({ l: x.l, name: (books.L[x.l] || {}).name || '', amt: String(x.cr), bill: x.bill || '' })); }
        else if (vtype === 'Contra') { const a = ls.find((x) => Number(x.cr) > 0), b = ls.find((x) => Number(x.dr) > 0); base.cashL = a ? a.l : base.cashL; base.toL = b ? b.l : base.toL; base.rows = [blankRow({ amt: String(b ? b.dr : '') })]; }
        else base.rows = ls.map((x) => blankRow({ l: x.l, name: (books.L[x.l] || {}).name || '', dr: x.dr ? String(x.dr) : '', cr: x.cr ? String(x.cr) : '', bill: x.bill || '' }));
      } else if (initial && initial.rows) base.rows = initial.rows.map((x) => blankRow({ ...x, name: x.name || (books.L[x.l] || {}).name || '', dr: x.side === 'dr' ? '' : '', cr: '' }));
      return base;
    });
    const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
    const setRow = (key, patch) => setF((s) => ({ ...s, rows: s.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
    const vt = VTYPES[f.vtype];
    const ym = monthOf(f.date);
    const sideFor = f.vtype === 'Receipt' ? 'D' : 'C';
    const rowLedger = (r) => r.l || (String(r.name || '').trim() ? partyId(sideFor, r.name) : '');
    const isParty = (id) => /^[DC]:/.test(id || '');

    // Payroll maths
    const pay = f.staff.map((s) => { const g = Number(s.gross) || 0; const paye = s.paye === '' ? payeOf(g, ym) : Number(s.paye) || 0; const ee = f.nssf ? r0(g * 0.05) : 0, er = f.nssf ? r0(g * 0.10) : 0; return { ...s, g, paye, ee, er, net: g - paye - ee }; });
    const pt = pay.reduce((a, s) => ({ g: a.g + s.g, paye: a.paye + s.paye, ee: a.ee + s.ee, er: a.er + s.er, net: a.net + s.net }), { g: 0, paye: 0, ee: 0, er: 0, net: 0 });

    const lines = (() => {
      if (f.vtype === 'Payment' || f.vtype === 'Receipt') {
        const rows = f.rows.filter((r) => rowLedger(r) && Number(r.amt) > 0);
        const tot = rows.reduce((t, r) => t + Number(r.amt), 0);
        const ls = rows.map((r) => ({ l: rowLedger(r), name: r.name, bill: r.bill || undefined, [f.vtype === 'Payment' ? 'dr' : 'cr']: r0(r.amt) }));
        if (tot) ls.push({ l: f.cashL, [f.vtype === 'Payment' ? 'cr' : 'dr']: r0(tot) });
        return ls;
      }
      if (f.vtype === 'Contra') { const a = r0(f.rows[0] && f.rows[0].amt); return a ? [{ l: f.toL, dr: a }, { l: f.cashL, cr: a }] : []; }
      if (f.vtype === 'Payroll') {
        if (!pt.g) return [];
        const sal = catLedger('expense', (cfg.expenseCats || []).find((c) => /salar/i.test(c)) || 'Salaries & wages');
        return [{ l: sal, dr: pt.g }, ...(pt.er ? [{ l: 'L_NSSF_ER', dr: pt.er }] : []), ...(pt.paye ? [{ l: 'L_PAYE', cr: pt.paye }] : []), ...(pt.ee + pt.er ? [{ l: 'L_NSSF', cr: pt.ee + pt.er }] : []), { l: 'L_SAL_PAY', cr: pt.net }];
      }
      return f.rows.filter((r) => rowLedger(r) && (Number(r.dr) > 0 || Number(r.cr) > 0)).map((r) => ({ l: rowLedger(r), name: r.name, bill: r.bill || undefined, dr: r0(r.dr), cr: r0(r.cr) }));
    })();
    const tDr = lines.reduce((t, x) => t + (Number(x.dr) || 0), 0), tCr = lines.reduce((t, x) => t + (Number(x.cr) || 0), 0);
    const cashAfter = (f.vtype === 'Payment' || f.vtype === 'Contra') ? books.balance(f.cashL, f.date) - (editing ? 0 : (f.vtype === 'Contra' ? r0(f.rows[0] && f.rows[0].amt) : tDr)) : null;

    const save = () => {
      if (!f.date) return ToastStore.push('Enter the date.', { title: 'Missing date', icon: 'doc', tone: 'error' });
      if (lockedOn(cfg, f.date) || (editing && lockedOn(cfg, initial.date))) return ToastStore.push(lockMsg(cfg), { title: 'Period locked', icon: 'lock', tone: 'error' });
      if ((f.vtype === 'Payment' || f.vtype === 'Receipt') && f.rows.some((r) => Number(r.amt) > 0 && !rowLedger(r))) return ToastStore.push('Choose the account for every line.', { title: 'Missing account', icon: 'doc', tone: 'error' });
      if (f.vtype === 'Journal' && f.rows.some((r) => (Number(r.dr) > 0 || Number(r.cr) > 0) && !r.l)) return ToastStore.push('Every journal line needs an existing account. Create new accounts under Books › Ledgers.', { title: 'Unknown account', icon: 'doc', tone: 'error' });
      if (f.vtype === 'Contra' && f.cashL === f.toL) return ToastStore.push('Choose two different accounts.', { title: 'Same account', icon: 'doc', tone: 'error' });
      if (!lines.length || !tDr) return ToastStore.push('Enter the amount.', { title: 'Nothing to save', icon: 'doc', tone: 'error' });
      if (Math.abs(tDr - tCr) >= 1) return ToastStore.push(`Debits (${num(tDr)}) and credits (${num(tCr)}) must be equal.`, { title: 'Not balanced', icon: 'doc', tone: 'error' });
      const prev = editing ? VoucherStore.get().find((v) => v.id === f.id) : null;
      const x = logged({ id: f.id, vtype: f.vtype, date: f.date, no: (prev && prev.no) || nextVoucherNo(f.vtype, f.date, VoucherStore.get()), narration: String(f.narration || '').trim(),
        lines, total: tDr, receiptId: f.receiptId || undefined, staff: f.vtype === 'Payroll' ? pay.map(({ key, ...s }) => s) : undefined, nssf: f.vtype === 'Payroll' ? f.nssf : undefined,
        createdAt: (prev && prev.createdAt) || new Date().toISOString(), createdBy: (prev && prev.createdBy) || whoAmI(), updatedAt: new Date().toISOString() }, editing ? 'edited' : 'created', prev);
      const l = VoucherStore.get().slice(); const i = l.findIndex((v) => v.id === x.id); if (i >= 0) l[i] = x; else l.unshift(x); VoucherStore.set(l);
      ToastStore.push(`${vt.label} ${x.no} saved — ${ugx(tDr)}.`, { title: 'Voucher saved', icon: 'check', tone: 'ok' });
      onClose();
    };
    const del = () => ConfirmStore.open({ title: 'Delete voucher', sub: `${f.vtype} ${initial.no}`, body: 'The voucher is removed from the books. It stays in the audit trail.', confirmLabel: 'Delete', danger: true, onConfirm: () => {
      if (lockedOn(cfg, initial.date)) return ToastStore.push(lockMsg(cfg), { title: 'Period locked', icon: 'lock', tone: 'error' });
      VoucherStore.set(VoucherStore.get().map((v) => (v.id === initial.id ? logged({ ...v, deletedAt: new Date().toISOString() }, 'deleted', v) : v))); onClose();
      ToastStore.push('Voucher deleted.', { title: 'Deleted', icon: 'minus', tone: 'info' }); } });

    const billOpts = (r) => { const id = rowLedger(r); if (!isParty(id)) return null; const b = billsOf(books, id).bills.filter((x) => (f.vtype === 'Payment' ? x.amt < 0 : x.amt > 0) || x.id === r.bill);
      return [{ value: '', label: 'On account (no specific bill)' }, ...b.map((x) => ({ value: x.id, label: `${x.label} · ${shortDate(x.date)} · ${num(Math.abs(x.amt))} due` }))]; };
    const moneyOpts = money.map((l) => ({ value: l.id, label: `${l.name} (${dc(books.balance(l.id))})` }));
    const cell = { fontSize: 11.5, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.3 };

    return (
      <Modal title={editing ? `${f.vtype} voucher ${initial.no}` : 'New voucher'} sub={vt.help} width={980} onClose={onClose}
        footer={<React.Fragment>
          {editing && <Button variant="danger" onClick={del}>Delete</Button>}<div style={{ flex: 1 }} />
          <Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" onClick={save}>Save voucher</Button>
        </React.Fragment>}>
        {!editing && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {Object.keys(VTYPES).map((k) => <Chip key={k} on={f.vtype === k} color={VTYPES[k].color} onClick={() => setF((s) => ({ ...s, vtype: k, rows: [blankRow()] }))}>{VTYPES[k].label}</Chip>)}
        </div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 16 }}>
          <Field label="Date"><Input type="date" value={f.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Voucher no."><Input value={editing ? initial.no : nextVoucherNo(f.vtype, f.date, VoucherStore.get())} disabled style={{ background: T.surface, color: T.sub }} /></Field>
          {(f.vtype === 'Payment' || f.vtype === 'Contra') && <Field label={f.vtype === 'Contra' ? 'From (money leaves)' : 'Paid from'}><Select value={f.cashL} onChange={(v) => set('cashL', v)} options={moneyOpts} /></Field>}
          {f.vtype === 'Receipt' && <Field label="Received into"><Select value={f.cashL} onChange={(v) => set('cashL', v)} options={moneyOpts} /></Field>}
          {f.vtype === 'Contra' && <Field label="To (money arrives)"><Select value={f.toL} onChange={(v) => set('toL', v)} options={moneyOpts} /></Field>}
          {f.vtype === 'Payroll' && <Field label="NSSF"><div style={{ display: 'flex', gap: 8 }}><Chip on={f.nssf} onClick={() => set('nssf', true)}>5% + 10%</Chip><Chip on={!f.nssf} onClick={() => set('nssf', false)}>Not registered</Chip></div></Field>}
        </div>

        {(f.vtype === 'Payment' || f.vtype === 'Receipt') && (
          <div style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 34px', gap: 10, marginBottom: 6 }}><span style={cell}>{f.vtype === 'Payment' ? 'Paid to (account / supplier)' : 'Received from (account / customer)'}</span><span style={cell}>Against bill</span><span style={cell}>Amount (UGX)</span><span /></div>
            {f.rows.map((r, i) => { const bo = billOpts(r); const id = rowLedger(r); return (
              <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr 34px', gap: 10, marginBottom: 8, alignItems: 'center' }}>
                <div>
                  <AccountPicker books={books} value={r.l} autoFocus={i === 0 && !editing} onChange={(l, name) => setRow(r.key, { l, name, bill: '' })} filter={(l) => l.group !== 'cash' && l.group !== 'bank'} placeholder={f.vtype === 'Payment' ? 'e.g. Rent, a supplier, PAYE payable' : 'e.g. a customer, Capital'} />
                  {!r.l && String(r.name || '').trim() && <div style={{ fontSize: 11.5, color: T.sub, fontWeight: 600, marginTop: 3 }}>New {f.vtype === 'Payment' ? 'supplier' : 'customer'} account</div>}
                </div>
                {bo ? <Select value={r.bill} onChange={(v) => { const b = billsOf(books, id).bills.find((x) => x.id === v); setRow(r.key, { bill: v, ...(b && !r.amt ? { amt: String(Math.abs(r0(b.amt))) } : {}) }); }} options={bo} /> : <span style={{ color: T.faint, fontSize: 13 }}>—</span>}
                <Input type="number" min="0" value={r.amt} onChange={(e) => setRow(r.key, { amt: e.target.value })} placeholder="0" />
                <IconBtn icon="minus" tone="danger" title="Remove line" onClick={() => setF((s) => ({ ...s, rows: s.rows.length > 1 ? s.rows.filter((x) => x.key !== r.key) : [blankRow()] }))} />
              </div>); })}
            <Button size="sm" variant="ghost" icon="plus" onClick={() => setF((s) => ({ ...s, rows: [...s.rows, blankRow()] }))}>Add line</Button>
          </div>
        )}
        {f.vtype === 'Contra' && <Field label="Amount (UGX)"><Input type="number" min="0" value={f.rows[0].amt} onChange={(e) => setRow(f.rows[0].key, { amt: e.target.value })} placeholder="0" style={{ maxWidth: 260 }} autoFocus={!editing} /></Field>}
        {f.vtype === 'Journal' && (
          <div style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 34px', gap: 10, marginBottom: 6 }}><span style={cell}>Account</span><span style={cell}>Debit</span><span style={cell}>Credit</span><span /></div>
            {f.rows.map((r) => (
              <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '3fr 1fr 1fr 34px', gap: 10, marginBottom: 8 }}>
                <AccountPicker books={books} value={r.l} onChange={(l, name) => setRow(r.key, { l, name })} />
                <Input type="number" min="0" value={r.dr} onChange={(e) => setRow(r.key, { dr: e.target.value, cr: e.target.value ? '' : r.cr })} placeholder="0" />
                <Input type="number" min="0" value={r.cr} onChange={(e) => setRow(r.key, { cr: e.target.value, dr: e.target.value ? '' : r.dr })} placeholder="0" />
                <IconBtn icon="minus" tone="danger" title="Remove line" onClick={() => setF((s) => ({ ...s, rows: s.rows.length > 1 ? s.rows.filter((x) => x.key !== r.key) : [blankRow()] }))} />
              </div>))}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Button size="sm" variant="ghost" icon="plus" onClick={() => setF((s) => ({ ...s, rows: [...s.rows, blankRow()] }))}>Add line</Button>
              <div style={{ flex: 1 }} /><span style={{ fontWeight: 800, color: Math.abs(tDr - tCr) < 1 ? T.green : T.red }}>Dr {num(tDr)} · Cr {num(tCr)}{Math.abs(tDr - tCr) >= 1 ? ` · difference ${num(Math.abs(tDr - tCr))}` : ' · balanced'}</span>
            </div>
          </div>
        )}
        {f.vtype === 'Payroll' && (
          <div style={{ border: `1px solid ${T.line}`, borderRadius: 14, padding: 14, overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1.1fr 1fr 1fr 1.1fr 34px', gap: 8, marginBottom: 6, minWidth: 760 }}>{['Employee', 'Gross pay', 'PAYE', 'NSSF 5%', 'NSSF 10% (co.)', 'Net pay', ''].map((h) => <span key={h} style={cell}>{h}</span>)}</div>
            {pay.map((s) => (
              <div key={s.key} style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr 1.1fr 1fr 1fr 1.1fr 34px', gap: 8, marginBottom: 8, alignItems: 'center', minWidth: 760 }}>
                <Input value={s.name} onChange={(e) => setF((x) => ({ ...x, staff: x.staff.map((y) => (y.key === s.key ? { ...y, name: e.target.value } : y)) }))} placeholder="Name" />
                <Input type="number" min="0" value={s.gross} onChange={(e) => setF((x) => ({ ...x, staff: x.staff.map((y) => (y.key === s.key ? { ...y, gross: e.target.value } : y)) }))} placeholder="0" />
                <Input type="number" min="0" value={s.paye === '' ? '' : s.paye} onChange={(e) => setF((x) => ({ ...x, staff: x.staff.map((y) => (y.key === s.key ? { ...y, paye: e.target.value } : y)) }))} placeholder={String(payeOf(s.g, ym))} title="Worked out from the URA bands — type to override" />
                <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{num(s.ee)}</span><span style={{ fontWeight: 700, color: T.sub, fontVariantNumeric: 'tabular-nums' }}>{num(s.er)}</span>
                <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{num(s.net)}</span>
                <IconBtn icon="minus" tone="danger" title="Remove" onClick={() => setF((x) => ({ ...x, staff: x.staff.length > 1 ? x.staff.filter((y) => y.key !== s.key) : x.staff }))} />
              </div>))}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <Button size="sm" variant="ghost" icon="plus" onClick={() => setF((x) => ({ ...x, staff: [...x.staff, { key: A_uid('st_'), name: '', gross: '', paye: '' }] }))}>Add employee</Button>
              <div style={{ flex: 1 }} /><span style={{ fontWeight: 800 }}>Gross {num(pt.g)} · PAYE {num(pt.paye)} · NSSF {num(pt.ee + pt.er)} · Net {num(pt.net)}</span>
            </div>
            <div style={{ fontSize: 12, color: T.sub, fontWeight: 600, marginTop: 10, lineHeight: 1.5 }}>PAYE uses URA's resident monthly bands ({ym >= '2026-07' ? 'from 1 July 2026: nil to 335,000, then 20%, 25%, 30%' : 'before July 2026: nil to 235,000, then 10%, 20%, 30%'}; +10% above 10 million). Type over any figure for non-residents or special cases. Pay the net salaries later with a Payment from "Salaries payable", and PAYE / NSSF by the 15th of next month.</div>
          </div>
        )}

        <div style={{ marginTop: 14 }}><Field label="Narration" hint="what this is for"><Textarea rows={2} value={f.narration} onChange={(e) => set('narration', e.target.value)} placeholder={f.vtype === 'Payroll' ? `Salaries for ${monthLabel(ym)}` : 'e.g. Paid Rayi invoice 1234 by bank'} /></Field></div>
        {lines.length > 0 && (
          <div style={{ marginTop: 14, background: T.surface, borderRadius: 12, padding: '10px 14px' }}>
            <div style={{ ...cell, marginBottom: 6 }}>Posting</div>
            {lines.map((x, i) => <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13.5, fontWeight: 600, padding: '3px 0', paddingLeft: Number(x.cr) > 0 ? 26 : 0 }}><span style={{ flex: 1 }}>{Number(x.dr) > 0 ? 'Dr' : 'Cr'} {(books.L[x.l] || {}).name || x.name || x.l}</span><span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>{num(x.dr || x.cr)}</span></div>)}
          </div>
        )}
        {cashAfter != null && cashAfter < 0 && (books.L[f.cashL] || {}).group === 'cash' && <div style={{ marginTop: 12 }}><Note tone="warn">After this, {(books.L[f.cashL] || {}).name} will show a negative balance ({dc(cashAfter)}). Cash can't go below zero — check for a missing receipt or deposit.</Note></div>}
        {editing && Array.isArray(initial.log) && <div style={{ marginTop: 12, fontSize: 12, color: T.sub, fontWeight: 600 }}>{initial.log.map((g) => `${g.act} by ${g.by}, ${new Date(g.at).toLocaleString('en-GB')}`).join(' · ')}</div>}
      </Modal>
    );
  }

  // ── Vouchers list ─────────────────────────────────────────────────────────
  function VouchersTab({ open }) {
    const books = useBooks();
    const [vt, setVt] = React.useState('all'); const [q, setQ] = React.useState('');
    const [p, setP] = usePeriod();
    const list = books.vouchers.filter((v) => (vt === 'all' || v.vtype === vt) && v.date >= p.from && v.date <= p.to && (!q || [v.no, v.narration, ...(v.lines || []).map((l) => (books.L[l.l] || {}).name)].some((x) => norm(x).includes(norm(q)))))
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.no || '').localeCompare(a.no || ''));
    const unbooked = books.receipts.filter((r) => !books.postings.some((x) => x.key === 'r:' + r.id) && !books.vouchers.some((v) => v.receiptId === r.id) && Number(r.amountPaid) > 0);
    return (
      <div>
        <Card pad={14} style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 10 }}>Quick vouchers</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{TEMPLATES.map((t) => <Button key={t.label} size="sm" variant="ghost" onClick={() => open({ vtype: t.vtype, rows: t.rows, narration: t.narration || '' })}>{t.label}</Button>)}</div>
        </Card>
        {unbooked.length > 0 && <Note tone="warn">{unbooked.length} customer receipt{unbooked.length === 1 ? '' : 's'} from the Receipts page {unbooked.length === 1 ? 'is' : 'are'} not in the books yet (they don't pay an EFRIS-invoiced delivery). Book each one as a Receipt voucher:
          <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>{unbooked.slice(0, 8).map((r) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1 }}>{r.number} · {shortDate(r.date)} · {r.clientName} · {r.method} · <b>{ugx(r.amountPaid)}</b></span>
              <Button size="sm" variant="ghost" onClick={() => open({ vtype: 'Receipt', date: String(r.date || '').slice(0, 10) || todayISO(), receiptId: r.id, cashL: payLedgerOf(r.method, null, books.cfg), narration: `Receipt ${r.number} — ${r.clientName}`, rows: [{ l: '', name: r.clientName || '', amt: String(r0(r.amountPaid)) }] })}>Book</Button></div>))}
            {unbooked.length > 8 && <span>…and {unbooked.length - 8} more.</span>}</div></Note>}
        <ReportBar onExport={() => exportXlsx('KAVO-Vouchers.xlsx', [['Vouchers', [['Date', 'Type', 'No.', 'Narration', 'Account', 'Debit', 'Credit'], ...list.flatMap((v) => (v.lines || []).map((l, i) => [i ? '' : v.date, i ? '' : v.vtype, i ? '' : v.no, i ? '' : v.narration, (books.L[l.l] || {}).name || l.l, l.dr || '', l.cr || '']))]]])}>
          <PeriodPicker from={p.from} to={p.to} set={setP} />
        </ReportBar>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <Chip on={vt === 'all'} onClick={() => setVt('all')}>All</Chip>{Object.keys(VTYPES).map((k) => <Chip key={k} on={vt === k} color={VTYPES[k].color} onClick={() => setVt(k)}>{VTYPES[k].label}</Chip>)}
          <div style={{ flex: 1 }} /><Search value={q} onChange={setQ} placeholder="Search no., narration, account…" width={280} />
        </div>
        {list.length === 0 ? <Card><Empty icon="doc" title="No vouchers in this period" sub="Use the quick vouchers above, or New voucher." /></Card> : (
          <Table columns={[{ label: 'Date' }, { label: 'Voucher' }, { label: 'Accounts' }, { label: 'Narration' }, { label: 'Amount', align: 'right' }, { label: 'By' }]}>
            {list.map((v, i) => (
              <Row key={v.id} i={i} onClick={() => open(v)}>
                <Td style={{ whiteSpace: 'nowrap' }}>{shortDate(v.date)}</Td>
                <Td><div style={{ fontWeight: 800, color: (VTYPES[v.vtype] || {}).color }}>{v.vtype}</div><div style={{ fontSize: 12, color: T.sub }}>{v.no}</div></Td>
                <Td style={{ fontSize: 12.5 }}>{(v.lines || []).map((l, j) => <div key={j}>{Number(l.dr) > 0 ? 'Dr ' : 'Cr '}{(books.L[l.l] || {}).name || l.l}</div>)}</Td>
                <Td style={{ color: T.sub, maxWidth: 260 }}>{v.narration}</Td>
                <Td align="right" style={{ fontWeight: 800 }}>{num(v.total)}</Td>
                <Td style={{ fontSize: 12, color: T.sub }}>{v.createdBy}</Td>
              </Row>))}
          </Table>
        )}
      </div>
    );
  }

  // ── Day Book ─────────────────────────────────────────────────────────────
  function DayBook({ books, openSrc, openLedger }) {
    const [p, setP] = usePeriod(); const [vt, setVt] = React.useState('all');
    const types = [...new Set(books.postings.map((x) => x.vtype))].sort();
    const list = books.postings.filter((x) => x.date >= p.from && x.date <= p.to && (vt === 'all' || x.vtype === vt)).slice().reverse();
    const rows = list.flatMap((x) => x.lines.map((ln, i) => [i ? '' : x.date, i ? '' : x.vtype, i ? '' : x.no, (books.L[ln.l] || {}).name || ln.l, ln.amt > 0 ? ln.amt : '', ln.amt < 0 ? -ln.amt : '', i ? '' : x.narration]));
    return (
      <div>
        <ReportBar onPrint={() => printReport('Day Book', `${shortDate(p.from)} – ${shortDate(p.to)}`, ['Date', 'Type', 'No.', 'Account', 'Debit', 'Credit', 'Narration'], rows)}
          onExport={() => exportXlsx(`KAVO-DayBook-${p.from}-${p.to}.xlsx`, [['Day Book', [['Date', 'Type', 'No.', 'Account', 'Debit', 'Credit', 'Narration'], ...rows]]])}>
          <PeriodPicker from={p.from} to={p.to} set={setP} />
          <Select value={vt} onChange={setVt} width={190} options={[{ value: 'all', label: 'All voucher types' }, ...types.map((t) => ({ value: t, label: t }))]} />
        </ReportBar>
        {list.length === 0 ? <Card><Empty icon="doc" title="Nothing recorded in this period" /></Card> : (
          <Table columns={[{ label: 'Date' }, { label: 'Type / no.' }, { label: 'Account' }, { label: 'Debit', align: 'right' }, { label: 'Credit', align: 'right' }]}>
            {list.map((x, i) => (
              <Row key={x.key} i={i} onClick={() => openSrc(x)}>
                <Td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{shortDate(x.date)}</Td>
                <Td style={{ verticalAlign: 'top' }}><div style={{ fontWeight: 800 }}>{x.vtype}</div><div style={{ fontSize: 12, color: T.sub }}>{x.no}</div><div style={{ fontSize: 12, color: T.sub, maxWidth: 240 }}>{x.narration}</div></Td>
                <Td>{x.lines.map((ln, j) => <div key={j} style={{ padding: `2px 0 2px ${ln.amt < 0 ? 22 : 0}px` }}><LedgerLink books={books} id={ln.l} onOpen={openLedger} /></div>)}</Td>
                <Td align="right">{x.lines.map((ln, j) => <div key={j} style={{ padding: '2px 0' }}>{ln.amt > 0 ? num(ln.amt) : '\u00a0'}</div>)}</Td>
                <Td align="right">{x.lines.map((ln, j) => <div key={j} style={{ padding: '2px 0' }}>{ln.amt < 0 ? num(-ln.amt) : '\u00a0'}</div>)}</Td>
              </Row>))}
          </Table>
        )}
      </div>
    );
  }

  // ── Ledgers: masters + statements ─────────────────────────────────────────
  function LedgerEdit({ books, ledger, onClose }) {
    const cfg = books.cfg; const isNew = !ledger;
    const [f, setF] = React.useState(() => ({ name: ledger ? ledger.name : '', group: ledger ? ledger.group : 'indExp', opening: ledger ? String(Math.abs(Number(ledger.opening) || 0) || '') : '', side: ledger && Number(ledger.opening) < 0 ? 'Cr' : (ledger ? (GROUPS[ledger.group] && GROUPS[ledger.group].side === 'L' ? 'Cr' : 'Dr') : 'Dr') }));
    const canRename = isNew || ledger.custom || ['L_CASH', 'L_BANK', 'L_MOMO'].includes(ledger.id);
    const save = () => {
      const name = String(f.name).trim(); if (!name) return ToastStore.push('Enter a name.', { title: 'Missing name', icon: 'doc', tone: 'error' });
      if (Object.values(books.L).some((l) => norm(l.name) === norm(name) && (!ledger || l.id !== ledger.id))) return ToastStore.push('An account with this name already exists.', { title: 'Duplicate', icon: 'doc', tone: 'error' });
      const c = getCfg(); const op = (Number(f.opening) || 0) * (f.side === 'Cr' ? -1 : 1);
      let ledgers = (c.ledgers || []).slice(), names = { ...(c.names || {}) }, openings = { ...(c.openings || {}) };
      let id = ledger ? ledger.id : (f.group === 'debtors' ? partyId('D', name) : f.group === 'creditors' ? partyId('C', name) : 'U_' + slug(name) + '_' + Math.random().toString(36).slice(2, 6));
      if (isNew || ledger.custom) { const rec = { id, name, group: f.group }; const i = ledgers.findIndex((l) => l.id === id); if (i >= 0) ledgers[i] = { ...ledgers[i], ...rec }; else ledgers.push(rec); }
      else if (canRename) names[id] = name;
      if (op) openings[id] = op; else delete openings[id];
      CfgStore.set({ ...c, ledgers, names, openings });
      ToastStore.push(`${name} saved.`, { title: 'Account saved', icon: 'check', tone: 'ok' }); onClose();
    };
    return (
      <Modal title={isNew ? 'New account (ledger)' : ledger.name} sub="Ledger master — name, group and opening balance" width={620} onClose={onClose}
        footer={<React.Fragment><Button variant="ghost" onClick={onClose}>Cancel</Button><Button icon="check" onClick={save}>Save</Button></React.Fragment>}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field label="Name" full><Input value={f.name} disabled={!canRename} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Stanbic Bank — current account" style={canRename ? null : { background: T.surface, color: T.sub }} autoFocus={isNew} /></Field>
          <Field label="Group" full>{isNew || ledger.custom ? <Select value={f.group} onChange={(v) => setF({ ...f, group: v })} options={GROUP_OPTS} /> : <Input value={(GROUPS[f.group] || {}).label || f.group} disabled style={{ background: T.surface, color: T.sub }} />}</Field>
          <Field label="Opening balance (UGX)" hint={cfg.booksFrom ? 'as at ' + shortDate(cfg.booksFrom) : 'when you start using the books'}><Input type="number" min="0" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} placeholder="0" /></Field>
          <Field label="Dr / Cr"><div style={{ display: 'flex', gap: 8 }}><Chip on={f.side === 'Dr'} onClick={() => setF({ ...f, side: 'Dr' })}>Dr (asset / owed to us)</Chip><Chip on={f.side === 'Cr'} onClick={() => setF({ ...f, side: 'Cr' })}>Cr (liability / we owe)</Chip></div></Field>
        </div>
        {!isNew && !ledger.custom && !canRename && <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 12 }}>Category accounts take their names from the categories in Settings.</div>}
      </Modal>
    );
  }
  function LedgerStatement({ books, id, back, openSrc }) {
    const [p, setP] = usePeriod(); const l = books.L[id] || { name: id };
    const opening = books.balance(id, addDays(p.from, -1));
    let run = opening; const rows = [];
    books.postings.forEach((x) => { if (x.date < p.from || x.date > p.to) return; x.lines.forEach((ln) => { if (ln.l !== id) return; run += ln.amt;
      rows.push({ x, amt: ln.amt, run, other: x.lines.filter((o) => o.l !== id && Math.sign(o.amt) !== Math.sign(ln.amt)).map((o) => (books.L[o.l] || {}).name || o.l).join(', ') }); }); });
    const dr = rows.reduce((t, r) => t + (r.amt > 0 ? r.amt : 0), 0), cr = rows.reduce((t, r) => t + (r.amt < 0 ? -r.amt : 0), 0);
    const ex = [['Date', 'Particulars', 'Type', 'No.', 'Debit', 'Credit', 'Balance'], ['', 'Opening balance', '', '', '', '', dc(opening)], ...rows.map((r) => [r.x.date, r.other || r.x.narration, r.x.vtype, r.x.no, r.amt > 0 ? r.amt : '', r.amt < 0 ? -r.amt : '', dc(r.run)]), ['', 'Totals / closing', '', '', dr, cr, dc(run)]];
    const party = /^[DC]:/.test(id); const bills = party ? billsOf(books, id, p.to) : null;
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Button size="sm" variant="ghost" onClick={back}>← All accounts</Button>
          <div><div style={{ fontWeight: 800, fontSize: 18 }}>{l.name}</div><div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600 }}>{(GROUPS[l.group] || {}).label}</div></div>
        </div>
        <ReportBar onPrint={() => printReport('Ledger: ' + l.name, `${shortDate(p.from)} – ${shortDate(p.to)}`, ex[0], ex.slice(1).map((r, i, a) => (i === 0 || i === a.length - 1 ? { bold: true, cells: r } : r)))}
          onExport={() => exportXlsx(`KAVO-Ledger-${slug(l.name)}.xlsx`, [[l.name.slice(0, 31), ex]])}>
          <PeriodPicker from={p.from} to={p.to} set={setP} />
        </ReportBar>
        <Table columns={[{ label: 'Date' }, { label: 'Particulars' }, { label: 'Type / no.' }, { label: 'Debit', align: 'right' }, { label: 'Credit', align: 'right' }, { label: 'Balance', align: 'right' }]}>
          <tr style={{ background: T.surface }}><Td /><Td style={{ fontWeight: 800 }}>Opening balance</Td><Td /><Td /><Td /><Td align="right" style={{ fontWeight: 800 }}>{dc(opening)}</Td></tr>
          {rows.map((r, i) => (
            <Row key={r.x.key + i} i={i} onClick={() => openSrc(r.x)}>
              <Td style={{ whiteSpace: 'nowrap' }}>{shortDate(r.x.date)}</Td>
              <Td><div style={{ fontWeight: 700 }}>{r.other || '—'}</div><div style={{ fontSize: 12, color: T.sub, maxWidth: 320 }}>{r.x.narration}</div></Td>
              <Td><div style={{ fontWeight: 700 }}>{r.x.vtype}</div><div style={{ fontSize: 12, color: T.sub }}>{r.x.no}</div></Td>
              <Td align="right">{r.amt > 0 ? num(r.amt) : ''}</Td><Td align="right">{r.amt < 0 ? num(-r.amt) : ''}</Td>
              <Td align="right" style={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{dc(r.run)}</Td>
            </Row>))}
          <tr style={{ background: T.surface }}><Td /><Td style={{ fontWeight: 800 }}>Totals · closing balance</Td><Td /><Td align="right" style={{ fontWeight: 800 }}>{num(dr)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(cr)}</Td><Td align="right" style={{ fontWeight: 800 }}>{dc(run)}</Td></tr>
        </Table>
        {bills && (bills.bills.length > 0 || Math.abs(bills.onAccount) >= 1) && (
          <Card style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Open bills at {shortDate(p.to)}</div>
            {bills.bills.map((b) => <Line key={b.id} label={`${b.label} · ${shortDate(b.date)} · ${daysOld(b.date, p.to)} days`} value={dc(b.amt)} />)}
            {Math.abs(bills.onAccount) >= 1 && <Line label="On account (not matched to a bill)" value={dc(bills.onAccount)} />}
          </Card>
        )}
      </div>
    );
  }
  const daysOld = (iso, upto) => Math.max(0, Math.floor((new Date((upto || todayISO()) + 'T12:00:00') - new Date((iso || upto || todayISO()) + 'T12:00:00')) / 86400000));
  function LedgersView({ books, openLedger }) {
    const [q, setQ] = React.useState(''); const [g, setG] = React.useState(''); const [edit, setEdit] = React.useState(null);
    const bal = React.useMemo(() => books.balancesAt(todayISO()), [books]);
    const list = Object.values(books.L).filter((l) => (!g || l.group === g) && (!q || norm(l.name).includes(norm(q)))).sort((a, b) => Object.keys(GROUPS).indexOf(a.group) - Object.keys(GROUPS).indexOf(b.group) || a.name.localeCompare(b.name));
    return (
      <div>
        <ReportBar onExport={() => exportXlsx('KAVO-Chart-of-accounts.xlsx', [['Accounts', [['Account', 'Group', 'Opening', 'Balance today'], ...list.map((l) => [l.name, (GROUPS[l.group] || {}).label, dc(Number(l.opening) || 0), dc(bal[l.id] || 0)])]]])}>
          <Search value={q} onChange={setQ} placeholder="Search accounts…" width={260} />
          <Select value={g} onChange={setG} width={240} options={[{ value: '', label: 'All groups' }, ...GROUP_OPTS]} />
          <Button icon="plus" onClick={() => setEdit('new')}>New account</Button>
        </ReportBar>
        {Math.abs(books.openDiff) >= 1 && <Note tone="red">Opening balances don't agree: Dr and Cr differ by {dc(books.openDiff)}. Correct an opening balance, or put the difference on Capital.</Note>}
        <Table columns={[{ label: 'Account' }, { label: 'Group' }, { label: 'Opening', align: 'right' }, { label: 'Balance today', align: 'right' }, { label: '', width: 60 }]}>
          {list.map((l, i) => (
            <Row key={l.id} i={i} onClick={() => openLedger(l.id)}>
              <Td style={{ fontWeight: 800 }}>{l.name}</Td>
              <Td style={{ color: T.sub, fontSize: 12.5 }}>{(GROUPS[l.group] || {}).label}</Td>
              <Td align="right" style={{ color: T.sub }}>{dc(Number(l.opening) || 0)}</Td>
              <Td align="right" style={{ fontWeight: 800 }}>{dc(bal[l.id] || 0)}</Td>
              <Td><span onClick={(e) => e.stopPropagation()}><IconBtn icon="doc" tone="blue" title="Edit account / opening balance" onClick={() => setEdit(l)} /></span></Td>
            </Row>))}
        </Table>
        {edit && <LedgerEdit books={books} ledger={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      </div>
    );
  }

  // ── Trial balance ─────────────────────────────────────────────────────────
  function TrialBalance({ books, openLedger }) {
    const [p, setP] = React.useState({ to: todayISO() });
    const bal = books.balancesAt(p.to);
    const groups = Object.keys(GROUPS).map((g) => ({ g, items: Object.values(books.L).filter((l) => l.group === g && Math.abs(bal[l.id] || 0) >= 1).sort((a, b) => a.name.localeCompare(b.name)) })).filter((x) => x.items.length);
    const tDr = Object.values(bal).reduce((t, v) => t + (v > 0 ? v : 0), 0), tCr = Object.values(bal).reduce((t, v) => t + (v < 0 ? -v : 0), 0);
    const rows = groups.flatMap((x) => [{ bold: true, cells: [GROUPS[x.g].label, '', ''] }, ...x.items.map((l) => ['   ' + l.name, bal[l.id] > 0 ? bal[l.id] : '', bal[l.id] < 0 ? -bal[l.id] : ''])]);
    rows.push({ bold: true, cells: ['Total', tDr, tCr] });
    return (
      <div>
        <ReportBar onPrint={() => printReport('Trial Balance', 'As at ' + shortDate(p.to), ['Account', 'Debit', 'Credit'], rows)} onExport={() => exportXlsx(`KAVO-TrialBalance-${p.to}.xlsx`, [['Trial Balance', [['Account', 'Debit', 'Credit'], ...rows.map((r) => r.cells || r)]]])}>
          <span style={{ fontWeight: 800, color: T.sub }}>As at</span><PeriodPicker to={p.to} set={(a, b) => setP({ to: b })} single />
        </ReportBar>
        {Math.abs(tDr - tCr) >= 1 ? <Note tone="red">Debits and credits differ by {num(Math.abs(tDr - tCr))}. This comes from opening balances that don't agree — fix them in Books › Ledgers.</Note> : <Note>Debits equal credits — the books balance.</Note>}
        <Table columns={[{ label: 'Account' }, { label: 'Debit', align: 'right' }, { label: 'Credit', align: 'right' }]}>
          {groups.map((x) => (
            <React.Fragment key={x.g}>
              <tr style={{ background: T.surface }}><Td style={{ fontWeight: 800 }}>{GROUPS[x.g].label}</Td><Td /><Td /></tr>
              {x.items.map((l, i) => <Row key={l.id} i={i} onClick={() => openLedger(l.id)}><Td style={{ paddingLeft: 32 }}>{l.name}</Td><Td align="right">{bal[l.id] > 0 ? num(bal[l.id]) : ''}</Td><Td align="right">{bal[l.id] < 0 ? num(-bal[l.id]) : ''}</Td></Row>)}
            </React.Fragment>))}
          <tr style={{ background: T.surface }}><Td style={{ fontWeight: 800 }}>Total</Td><Td align="right" style={{ fontWeight: 800 }}>{num(tDr)}</Td><Td align="right" style={{ fontWeight: 800 }}>{num(tCr)}</Td></tr>
        </Table>
      </div>
    );
  }

  // ── Stock values used by P&L and Balance Sheet ────────────────────────────
  const stockAtFyStart = (books, fy) => { const c = books.cfg.fy || {}; if (c[fy] && Number(c[fy].opening)) return Number(c[fy].opening); if (c[fy - 1] && Number(c[fy - 1].closing)) return Number(c[fy - 1].closing); return books.balance('L_STOCK', fyStart(fy)); };
  const stockAt = (books, iso) => { const fy = fyOf(monthOf(iso)); const c = (books.cfg.fy || {})[fy]; return iso >= fyEnd(fy) && c && Number(c.closing) ? Number(c.closing) : stockAtFyStart(books, fy); };
  function plFigures(books, from, to, closing) {
    const mv = books.balancesAt(to, from); const by = (g) => Object.values(books.L).filter((l) => l.group === g).map((l) => ({ l, v: mv[l.id] || 0 })).filter((x) => Math.abs(x.v) >= 1);
    const sum = (a) => a.reduce((t, x) => t + x.v, 0);
    const sales = by('sales'), dirInc = by('dirInc'), indInc = by('indInc'), purch = by('purchases'), dirExp = by('dirExp'), indExp = by('indExp');
    const openingStock = stockAtFyStart(books, fyOf(monthOf(from)));
    const closingStock = closing != null && closing !== '' ? Number(closing) : stockAt(books, to);
    const income = -sum(sales) - sum(dirInc);
    const cogs = openingStock + sum(purch) + sum(dirExp) - closingStock;
    const gp = income - cogs; const net = gp - sum(indInc) - sum(indExp);
    return { sales, dirInc, indInc, purch, dirExp, indExp, openingStock, closingStock, income, cogs, gp, net, sum };
  }
  function ProfitLoss({ books, openLedger }) {
    const [p, setP] = usePeriod(); const [closing, setClosing] = React.useState('');
    const x = plFigures(books, p.from, p.to, closing);
    const block = (title, items, sign) => items.length ? [{ bold: true, cells: [title, ''] }, ...items.map((i) => ['   ' + i.l.name, sign * i.v])] : [];
    const rows = [...block('Sales', x.sales, -1), ...block('Direct income', x.dirInc, -1), { bold: true, cells: ['Total sales & direct income', x.income] },
      ['Opening stock', x.openingStock], ...block('Purchases', x.purch, 1), ...block('Direct expenses', x.dirExp, 1), ['Less closing stock', -x.closingStock], { bold: true, cells: ['Cost of sales', x.cogs] },
      { bold: true, cells: ['Gross profit', x.gp] }, ...block('Other income', x.indInc, -1), ...block('Indirect expenses', x.indExp, 1), { bold: true, cells: [x.net >= 0 ? 'Net profit' : 'Net loss', x.net] }];
    const L2 = (label, v, o = {}) => <Line label={label} value={num(v)} {...o} />;
    return (
      <div>
        <ReportBar onPrint={() => printReport('Profit & Loss', `${shortDate(p.from)} – ${shortDate(p.to)}`, ['Particulars', 'UGX'], rows)} onExport={() => exportXlsx(`KAVO-ProfitLoss-${p.from}-${p.to}.xlsx`, [['Profit & Loss', [['Particulars', 'UGX'], ...rows.map((r) => r.cells || r)]]])}>
          <PeriodPicker from={p.from} to={p.to} set={setP} />
        </ReportBar>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14 }}>
          <Card>
            {x.sales.map((i) => <Line key={i.l.id} label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(-i.v)} />)}
            {x.dirInc.map((i) => <Line key={i.l.id} label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(-i.v)} />)}
            {L2('Sales & direct income', x.income, { strong: true })}
            {L2('Opening stock', x.openingStock, { indent: true })}
            {[...x.purch, ...x.dirExp].map((i) => <Line key={i.l.id} indent label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(i.v)} />)}
            {L2('Less closing stock', -x.closingStock, { indent: true })}
            {L2('Cost of sales', x.cogs, { strong: true })}
            {L2('Gross profit', x.gp, { strong: true, tone: x.gp < 0 ? 'red' : 'green' })}
            {x.indInc.map((i) => <Line key={i.l.id} label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(-i.v)} />)}
            {x.indExp.map((i) => <Line key={i.l.id} indent label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(i.v)} />)}
            {L2('Total indirect expenses', x.sum(x.indExp), { strong: true })}
            <div style={{ marginTop: 14, padding: '14px 16px', borderRadius: 12, background: x.net >= 0 ? T.greenWash : T.redWash, display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 800 }}>{x.net >= 0 ? 'Net profit' : 'Net loss'}</span><span style={{ fontWeight: 800, fontSize: 20, color: x.net >= 0 ? T.green : T.red }}>{ugx(Math.abs(x.net))}</span>
            </div>
          </Card>
          <Card>
            <div style={{ fontWeight: 800, marginBottom: 10 }}>Closing stock</div>
            <Field label={`Stock value on ${shortDate(p.to)}`} hint="count it, value at cost"><Input type="number" min="0" value={closing} onChange={(e) => setClosing(e.target.value)} placeholder={String(x.closingStock)} /></Field>
            <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 10, lineHeight: 1.55 }}>Without a count, closing stock is taken as the opening stock (no change). Year-end stock values are saved under Tax returns › Income tax. Equipment bought is not an expense here — depreciate it with a Journal (Depreciation / Accumulated depreciation).</div>
          </Card>
        </div>
      </div>
    );
  }

  // ── Balance sheet ─────────────────────────────────────────────────────────
  function BalanceSheet({ books, openLedger }) {
    const [p, setP] = React.useState({ to: todayISO() });
    const bal = books.balancesAt(p.to);
    const closing = stockAt(books, p.to);
    const ie = Object.values(books.L).filter((l) => ['I', 'E'].includes((GROUPS[l.group] || {}).side)).reduce((t, l) => t + (bal[l.id] || 0), 0);
    const stockBal = Object.values(books.L).filter((l) => l.group === 'stock').reduce((t, l) => t + (bal[l.id] || 0), 0);
    const plAcc = -ie - stockBal + closing; // accumulated profit to date (stock ledgers are replaced by the counted closing stock)
    const side = (s) => Object.keys(GROUPS).filter((g) => GROUPS[g].side === s && g !== 'stock').map((g) => ({ g, items: Object.values(books.L).filter((l) => l.group === g && Math.abs(bal[l.id] || 0) >= 1).map((l) => ({ l, v: s === 'A' ? bal[l.id] : -bal[l.id] })) })).filter((x) => x.items.length);
    const A = side('A'), Lb = side('L');
    const tA = A.reduce((t, x) => t + x.items.reduce((u, i) => u + i.v, 0), 0) + closing;
    const tL = Lb.reduce((t, x) => t + x.items.reduce((u, i) => u + i.v, 0), 0) + plAcc;
    const rows = (list, extra) => [...list.flatMap((x) => [{ bold: true, cells: [GROUPS[x.g].label, x.items.reduce((u, i) => u + i.v, 0)] }, ...x.items.map((i) => ['   ' + i.l.name, i.v])]), ...extra];
    const ra = rows(A, [['Closing stock', closing]]), rl = rows(Lb, [['Profit & loss account (accumulated)', plAcc]]);
    const Col = ({ title, list, extra, total }) => (
      <Card>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 6 }}>{title}</div>
        {list.map((x) => (<div key={x.g} style={{ marginBottom: 6 }}>
          <Line label={GROUPS[x.g].label} value={num(x.items.reduce((u, i) => u + i.v, 0))} strong />
          {x.items.map((i) => <Line key={i.l.id} indent label={<LedgerLink books={books} id={i.l.id} onOpen={openLedger} />} value={num(i.v)} />)}
        </div>))}
        {extra}
        <div style={{ marginTop: 10, padding: '12px 14px', borderRadius: 12, background: T.surface, display: 'flex', justifyContent: 'space-between' }}><span style={{ fontWeight: 800 }}>Total</span><span style={{ fontWeight: 800, fontSize: 18 }}>{ugx(total)}</span></div>
      </Card>
    );
    return (
      <div>
        <ReportBar onPrint={() => printReport('Balance Sheet', 'As at ' + shortDate(p.to), ['Liabilities & capital', 'UGX'], [...rl, { bold: true, cells: ['Total', tL] }, ['', ''], { bold: true, cells: ['ASSETS', ''] }, ...ra, { bold: true, cells: ['Total', tA] }])}
          onExport={() => exportXlsx(`KAVO-BalanceSheet-${p.to}.xlsx`, [['Balance Sheet', [['Liabilities & capital', 'UGX'], ...rl.map((r) => r.cells || r), ['Total', tL], [], ['Assets', 'UGX'], ...ra.map((r) => r.cells || r), ['Total', tA]]]])}>
          <span style={{ fontWeight: 800, color: T.sub }}>As at</span><PeriodPicker to={p.to} set={(a, b) => setP({ to: b })} single />
        </ReportBar>
        {Math.abs(tA - tL) >= 1 ? <Note tone="red">The balance sheet is out by {num(Math.abs(tA - tL))} — the opening balances don't agree. Fix them in Books › Ledgers.</Note> : null}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14 }}>
          <Col title="Capital & liabilities" list={Lb} total={tL} extra={<Line label="Profit & loss account (accumulated)" value={num(plAcc)} strong tone={plAcc < 0 ? 'red' : undefined} />} />
          <Col title="Assets" list={A} total={tA} extra={<Line label="Closing stock" value={num(closing)} strong />} />
        </div>
      </div>
    );
  }

  // ── Receivables & payables (bill-wise, with ageing) ──────────────────────
  function AgeingView({ books, openLedger }) {
    const [side, setSide] = React.useState('D'); const [p, setP] = React.useState({ to: todayISO() });
    const parties = Object.values(books.L).filter((l) => l.id.startsWith(side + ':'));
    const rows = parties.map((l) => { const b = billsOf(books, l.id, p.to); const sign = side === 'D' ? 1 : -1; const buckets = [0, 0, 0, 0];
      b.bills.forEach((x) => { const d = daysOld(x.date, p.to); const i = d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : 3; buckets[i] += sign * x.amt; });
      buckets[0] += sign * b.onAccount; const total = buckets.reduce((t, v) => t + v, 0); return { l, buckets, total, bills: b.bills }; })
      .filter((r) => Math.abs(r.total) >= 1).sort((a, b) => b.total - a.total);
    const tot = rows.reduce((t, r) => r.buckets.map((v, i) => t[i] + v), [0, 0, 0, 0]); const grand = tot.reduce((t, v) => t + v, 0);
    const head = [side === 'D' ? 'Customer' : 'Supplier', '0–30 days', '31–60', '61–90', 'Over 90', 'Total'];
    const ex = [...rows.map((r) => [r.l.name, ...r.buckets, r.total]), { bold: true, cells: ['Total', ...tot, grand] }];
    return (
      <div>
        <ReportBar onPrint={() => printReport(side === 'D' ? 'Receivables (customers owe us)' : 'Payables (we owe suppliers)', 'Ageing at ' + shortDate(p.to), head, ex)} onExport={() => exportXlsx(`KAVO-${side === 'D' ? 'Receivables' : 'Payables'}-${p.to}.xlsx`, [['Ageing', [head, ...ex.map((r) => r.cells || r)]]])}>
          <Chip on={side === 'D'} onClick={() => setSide('D')}>Customers owe us</Chip><Chip on={side === 'C'} onClick={() => setSide('C')}>We owe suppliers</Chip>
          <span style={{ fontWeight: 800, color: T.sub, marginLeft: 8 }}>As at</span><PeriodPicker to={p.to} set={(a, b) => setP({ to: b })} single />
        </ReportBar>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <Stat label={side === 'D' ? 'Total receivable' : 'Total payable'} value={ugx(grand)} tone={side === 'D' ? 'green' : 'red'} />
          <Stat label="Over 60 days" value={ugx(tot[2] + tot[3])} sub={side === 'D' ? 'follow these up' : 'pay or agree terms'} tone={tot[2] + tot[3] > 0 ? 'red' : undefined} />
        </div>
        {rows.length === 0 ? <Card><Empty icon="check" title={side === 'D' ? 'No customer owes you money' : 'You owe no supplier'} /></Card> : (
          <Table columns={head.map((h, i) => ({ label: h, align: i ? 'right' : 'left' }))}>
            {rows.map((r, i) => (
              <Row key={r.l.id} i={i} onClick={() => openLedger(r.l.id)}>
                <Td><div style={{ fontWeight: 800 }}>{r.l.name}</div><div style={{ fontSize: 12, color: T.sub }}>{r.bills.length} open bill{r.bills.length === 1 ? '' : 's'}</div></Td>
                {r.buckets.map((v, j) => <Td key={j} align="right" style={{ color: j >= 2 && v > 0 ? T.red : T.ink }}>{Math.abs(v) >= 1 ? num(v) : '—'}</Td>)}
                <Td align="right" style={{ fontWeight: 800 }}>{num(r.total)}</Td>
              </Row>))}
            <tr style={{ background: T.surface }}><Td style={{ fontWeight: 800 }}>Total</Td>{tot.map((v, j) => <Td key={j} align="right" style={{ fontWeight: 800 }}>{num(v)}</Td>)}<Td align="right" style={{ fontWeight: 800 }}>{num(grand)}</Td></tr>
          </Table>
        )}
        <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 10 }}>Payments not linked to a bill are set against the oldest bills first. Click a name for the full statement — print it and send it to the customer or supplier.</div>
      </div>
    );
  }

  // ── Bank reconciliation ──────────────────────────────────────────────────
  function BankRecon({ books }) {
    const cfg = books.cfg; const money = moneyLedgers(books.L).filter((l) => l.group === 'bank');
    const [lid, setLid] = React.useState(money[0] ? money[0].id : 'L_BANK');
    const [to, setTo] = React.useState(todayISO()); const [stmt, setStmt] = React.useState('');
    const recon = cfg.recon || {};
    const items = []; books.postings.forEach((x) => { if (x.date > to) return; x.lines.forEach((ln, j) => { if (ln.l === lid) items.push({ k: x.key + '|' + j + '|' + lid, x, amt: ln.amt }); }); });
    const open = items.filter((i) => !recon[i.k] || recon[i.k] > to);
    const books_ = books.balance(lid, to);
    const unDr = open.filter((i) => i.amt > 0).reduce((t, i) => t + i.amt, 0), unCr = open.filter((i) => i.amt < 0).reduce((t, i) => t - i.amt, 0);
    const perBank = books_ - unDr + unCr;
    const mark = (k, v) => { const c = getCfg(); const r = { ...(c.recon || {}) }; if (v) r[k] = v; else delete r[k]; CfgStore.set({ ...c, recon: r }); };
    return (
      <div>
        <ReportBar>
          <Select value={lid} onChange={setLid} width={260} options={money.map((l) => ({ value: l.id, label: l.name }))} />
          <span style={{ fontWeight: 800, color: T.sub }}>Statement date</span><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 170 }} />
          <Input type="number" value={stmt} onChange={(e) => setStmt(e.target.value)} placeholder="Balance on bank statement" style={{ width: 230 }} />
        </ReportBar>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <Stat label="Balance in the books" value={dc(books_)} />
          <Stat label="Not yet on the statement" value={`+${num(unCr)} / −${num(unDr)}`} sub="payments out / money in" />
          <Stat label="Should show on the statement" value={dc(perBank)} tone="blue" />
          {stmt !== '' && <Stat label="Difference" value={num(Number(stmt) - perBank)} tone={Math.abs(Number(stmt) - perBank) < 1 ? 'green' : 'red'} sub={Math.abs(Number(stmt) - perBank) < 1 ? 'Reconciled' : 'Find the missing item'} />}
        </div>
        <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, marginBottom: 10 }}>Tick each item when it appears on the bank statement. Unticked items explain the difference between the books and the bank.</div>
        {open.length === 0 ? <Card><Empty icon="check" title="Everything up to this date is on the statement" /></Card> : (
          <Table columns={[{ label: '' }, { label: 'Date' }, { label: 'Particulars' }, { label: 'Money in', align: 'right' }, { label: 'Money out', align: 'right' }]}>
            {open.map((i, n) => (
              <Row key={i.k} i={n}>
                <Td><input type="checkbox" checked={false} onChange={() => mark(i.k, to)} title="On the statement" /></Td>
                <Td style={{ whiteSpace: 'nowrap' }}>{shortDate(i.x.date)}</Td>
                <Td><div style={{ fontWeight: 700 }}>{i.x.vtype} {i.x.no}</div><div style={{ fontSize: 12, color: T.sub }}>{i.x.narration}</div></Td>
                <Td align="right">{i.amt > 0 ? num(i.amt) : ''}</Td><Td align="right">{i.amt < 0 ? num(-i.amt) : ''}</Td>
              </Row>))}
          </Table>
        )}
        {items.some((i) => recon[i.k] && recon[i.k] <= to) && <div style={{ marginTop: 12 }}><Button size="sm" variant="ghost" onClick={() => { const c = getCfg(); const r = { ...(c.recon || {}) }; items.forEach((i) => { if (r[i.k] === to) delete r[i.k]; }); CfgStore.set({ ...c, recon: r }); }}>Undo ticks made for {shortDate(to)}</Button></div>}
      </div>
    );
  }

  // ── Audit trail ──────────────────────────────────────────────────────────
  function AuditTrail({ books }) {
    const all = [...EntryStore.get().map((e) => ({ kind: TYPES[e.type] ? TYPES[e.type].label : 'Entry', ref: [e.party, e.docNo].filter(Boolean).join(' · '), date: e.date, log: e.log || [{ at: e.createdAt, by: e.createdBy || '—', act: 'created', amount: e.gross }] })),
      ...books.vouchersAll.map((v) => ({ kind: v.vtype + ' voucher', ref: v.no + (v.narration ? ' · ' + v.narration : ''), date: v.date, log: v.log || [] }))]
      .flatMap((r) => r.log.filter((g) => g && g.at).map((g) => ({ ...g, kind: r.kind, ref: r.ref, date: r.date }))).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const [q, setQ] = React.useState('');
    const list = all.filter((g) => !q || [g.by, g.act, g.kind, g.ref].some((v) => norm(v).includes(norm(q)))).slice(0, 400);
    return (
      <div>
        <ReportBar onExport={() => exportXlsx('KAVO-Audit-trail.xlsx', [['Audit trail', [['When', 'Who', 'Action', 'Record', 'Reference', 'Record date', 'Amount'], ...list.map((g) => [new Date(g.at).toLocaleString('en-GB'), g.by, g.act, g.kind, g.ref, g.date, g.amount || ''])]]])}>
          <Search value={q} onChange={setQ} placeholder="Search person, action, record…" width={300} />
        </ReportBar>
        <Note>Every new, changed and deleted entry and voucher is recorded here with who did it and when. Deleted vouchers leave the books but stay in this trail.</Note>
        {list.length === 0 ? <Card><Empty icon="doc" title="No activity yet" /></Card> : (
          <Table columns={[{ label: 'When' }, { label: 'Who' }, { label: 'Action' }, { label: 'Record' }, { label: 'Amount', align: 'right' }]}>
            {list.map((g, i) => (
              <Row key={i} i={i}>
                <Td style={{ whiteSpace: 'nowrap' }}>{new Date(g.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</Td>
                <Td style={{ fontWeight: 700 }}>{g.by}</Td>
                <Td><span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 9px', borderRadius: 999, color: g.act === 'deleted' ? T.red : g.act === 'edited' ? (T.amberInk || '#9A6700') : T.green, background: g.act === 'deleted' ? T.redWash : g.act === 'edited' ? '#FFF3DC' : T.greenWash }}>{g.act}</span></Td>
                <Td><div style={{ fontWeight: 700 }}>{g.kind}</div><div style={{ fontSize: 12, color: T.sub }}>{g.ref} · {shortDate(g.date)}</div></Td>
                <Td align="right">{g.amount != null ? num(g.amount) : ''}</Td>
              </Row>))}
          </Table>
        )}
      </div>
    );
  }

  // ── Books tab (all reports) ──────────────────────────────────────────────
  function BooksTab({ openSrc, initial, initialLedger }) {
    const books = useBooks();
    const [sub, setSub] = React.useState(initialLedger ? 'ledgers' : (initial === 'daybook' ? 'ledgers' : initial) || 'tb');
    const [ledger, setLedger] = React.useState(initialLedger || null);
    const openLedger = (id) => { setLedger(id); setSub('ledgers'); };
    const SUBS = [['ledgers', 'Ledgers, cash & bank books'], ['tb', 'Trial balance'], ['ageing', 'Receivables & payables'], ['recon', 'Bank reconciliation'], ['pl', 'Profit & loss (Tally view)'], ['bs', 'Balance sheet (Tally view)'], ['audit', 'Audit trail']];
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>{SUBS.map(([k, l]) => <Chip key={k} on={sub === k} onClick={() => { setSub(k); setLedger(null); }}>{l}</Chip>)}</div>
        {sub === 'ledgers' && (ledger ? <LedgerStatement books={books} id={ledger} back={() => setLedger(null)} openSrc={openSrc} /> : <LedgersView books={books} openLedger={openLedger} />)}
        {sub === 'tb' && <TrialBalance books={books} openLedger={openLedger} />}
        {sub === 'pl' && <ProfitLoss books={books} openLedger={openLedger} />}
        {sub === 'bs' && <BalanceSheet books={books} openLedger={openLedger} />}
        {sub === 'ageing' && <AgeingView books={books} openLedger={openLedger} />}
        {sub === 'recon' && <BankRecon books={books} />}
        {sub === 'audit' && <AuditTrail books={books} />}
      </div>
    );
  }

  // v59: everything you record, in one place.
  function TransactionsTab({ month, setMonth, openNew, openEdit, openVoucher, openSrc, initial, onLedger }) {
    const [sub, setSub] = React.useState(initial || 'entries');
    const books = useBooks();
    const SUBS = [['entries', 'Sales, purchases & expenses'], ['vouchers', 'Vouchers (payments, receipts, journals, payroll)'], ['daybook', 'Day book']];
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>{SUBS.map(([k, l]) => <Chip key={k} on={sub === k} onClick={() => setSub(k)}>{l}</Chip>)}</div>
        {sub === 'entries' && <EntriesTab month={month} setMonth={setMonth} openNew={openNew} openEdit={openEdit} />}
        {sub === 'vouchers' && <VouchersTab open={openVoucher} />}
        {sub === 'daybook' && <DayBook books={books} openSrc={openSrc} openLedger={onLedger} />}
      </div>
    );
  }

  // Cash, bank, receivables and payables at a glance (Overview).
  function MoneyPosition({ go }) {
    const books = useBooks(); const bal = books.balancesAt(todayISO());
    const money = moneyLedgers(books.L);
    const rec = Object.values(books.L).filter((l) => l.group === 'debtors').reduce((t, l) => t + Math.max(0, bal[l.id] || 0), 0);
    const pay = Object.values(books.L).filter((l) => l.group === 'creditors').reduce((t, l) => t + Math.max(0, -(bal[l.id] || 0)), 0);
    return (
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        {money.filter((l) => Math.abs(bal[l.id] || 0) >= 1 || ['L_CASH', 'L_BANK', 'L_MOMO'].includes(l.id)).map((l) => <Stat key={l.id} label={l.name} value={ugx(bal[l.id] || 0)} sub="balance in the books" tone={(bal[l.id] || 0) < 0 ? 'red' : 'blue'} />)}
        <Stat label="Customers owe us" value={ugx(rec)} sub={<a href="#" onClick={(e) => { e.preventDefault(); go('books', 'ageing'); }} style={{ color: T.blue, fontWeight: 800 }}>See who</a>} tone="green" />
        <Stat label="We owe suppliers" value={ugx(pay)} sub={<a href="#" onClick={(e) => { e.preventDefault(); go('books', 'ageing'); }} style={{ color: T.blue, fontWeight: 800 }}>See who</a>} tone={pay ? 'red' : undefined} />
      </div>
    );
  }

  // ══════════ v59: FINANCIAL STATEMENTS (IFRS for SMEs layout) ══════════
  // Built only from the books above (entries, vouchers, receipts, openings,
  // counted stock). Read-only: nothing here changes any record.
  const COMPANY = 'KAVO GRID (U) LIMITED';
  const minIso = (a, b) => (a < b ? a : b);
  const FIN_RX = /interest|loan charge|overdraft|finance cost/i;
  const DIST_RX = /transport|fuel|delivery|advert|marketing|promotion|carriage|courier|freight out/i;
  const TAX_RX = /income tax|corporation tax|company tax/i;
  const DRAW_RX = /drawing|dividend/i;
  const sumV = (a) => a.reduce((t, x) => t + x.v, 0);
  const acc = (v) => (v == null ? '—' : Math.abs(v) < 0.5 ? '–' : v < 0 ? '(' + num(-v) + ')' : num(v));

  // First financial year that has anything in the books.
  function firstFy(books) {
    const dates = books.postings.map((p) => p.date).filter(Boolean).sort();
    const cands = [books.cfg.booksFrom, dates[0]].filter(Boolean).sort();
    return fyOf(monthOf(cands[0] || todayISO()));
  }

  // Profit or loss for one financial year (to `upto` if the year is still running).
  function plOf(books, fy, upto, estTax) {
    const from = fyStart(fy), to = minIso(fyEnd(fy), upto);
    if (to < from) return null;
    const x = plFigures(books, from, to);
    const notTax = (a) => a.filter((i) => !TAX_RX.test(i.l.name));
    const taxLines = x.indExp.filter((i) => TAX_RX.test(i.l.name));
    const fin = notTax(x.indExp).filter((i) => FIN_RX.test(i.l.name));
    const dist = notTax(x.indExp).filter((i) => !FIN_RX.test(i.l.name) && DIST_RX.test(i.l.name));
    const admin = notTax(x.indExp).filter((i) => !FIN_RX.test(i.l.name) && !DIST_RX.test(i.l.name));
    const revLines = [...x.sales, ...x.dirInc].map((i) => ({ l: i.l, v: -i.v }));
    const cosLines = [...x.purch, ...x.dirExp];
    const otherLines = x.indInc.map((i) => ({ l: i.l, v: -i.v }));
    const revenue = x.income, cogs = x.cogs, gp = x.gp, other = sumV(otherLines);
    const distT = sumV(dist), adminT = sumV(admin), finT = sumV(fin);
    const op = gp + other - distT - adminT, pbt = op - finT;
    const taxBooked = sumV(taxLines);
    const tax = taxBooked ? taxBooked : estTax ? Math.max(0, pbt) * 0.30 : 0;
    return { fy, from, to, x, revLines, cosLines, otherLines, dist, admin, fin, taxLines, revenue, cogs, gp, other, distT, adminT, finT, op, pbt, taxBooked, taxEst: taxBooked ? 0 : tax, tax, profit: pbt - tax,
      openingStock: x.openingStock, closingStock: x.closingStock };
  }

  // Statement of financial position at date d.
  function sfpAt(books, d, taxCum) {
    const bal = books.balancesAt(d); const L = Object.values(books.L); const B = (l) => bal[l.id] || 0;
    const g = (k) => L.filter((l) => l.group === k);
    const pos = (a) => a.reduce((t, l) => t + Math.max(0, B(l)), 0), neg = (a) => a.reduce((t, l) => t + Math.max(0, -B(l)), 0);
    const fixedCost = g('fixed').filter((l) => l.id !== 'L_ACCDEP');
    const ppeCost = fixedCost.reduce((t, l) => t + B(l), 0), accDep = -(bal.L_ACCDEP || 0);
    const inventory = stockAt(books, d);
    const tradeRec = pos(g('debtors')), custAdv = neg(g('debtors'));
    const tradePay = neg(g('creditors')), suppAdv = pos(g('creditors'));
    const curA = g('curAssets'), curL = g('curLiab');
    const vatNet = (bal.L_VAT_OUT || 0) + (bal.L_VAT_IN || 0);
    const duties = g('duties').filter((l) => !['L_VAT_OUT', 'L_VAT_IN', 'L_ITAX'].includes(l.id));
    const money = L.filter((l) => l.group === 'cash' || l.group === 'bank');
    const cash = pos(money), overdraft = neg(money);
    const loans = g('loans'), loanLiab = neg(loans), loanAsset = pos(loans);
    const capL = g('capital'), draws = capL.filter((l) => l.id === 'L_DRAW' || DRAW_RX.test(l.name)), capOnly = capL.filter((l) => !draws.includes(l));
    const capital = -capOnly.reduce((t, l) => t + B(l), 0), drawings = draws.reduce((t, l) => t + B(l), 0);
    const taxPay = taxCum - (bal.L_ITAX || 0);
    const ie = L.filter((l) => ['I', 'E'].includes((GROUPS[l.group] || {}).side)).reduce((t, l) => t + B(l), 0);
    const stockBal = g('stock').reduce((t, l) => t + B(l), 0);
    const plAcc = -ie - stockBal + inventory;
    const retained = plAcc - taxCum - drawings;
    const known = new Set(['fixed', 'debtors', 'creditors', 'curAssets', 'curLiab', 'duties', 'cash', 'bank', 'loans', 'capital', 'stock']);
    const others = L.filter((l) => !known.has(l.group) && ['A', 'L'].includes((GROUPS[l.group] || {}).side));
    const otherRec = pos(curA) + suppAdv + Math.max(0, vatNet) + pos(duties) + Math.max(0, -taxPay) + loanAsset + pos(others) + neg(curL);
    const otherPay = neg(curA) + pos(curL) + neg(others);
    const statutory = Math.max(0, -vatNet) + neg(duties);
    const tax = Math.max(0, taxPay);
    const nca = ppeCost - accDep, ca = inventory + tradeRec + otherRec + cash;
    const equity = capital + retained, ncl = loanLiab, cl = tradePay + custAdv + otherPay + statutory + tax + overdraft;
    return { d, bal, ppeCost, accDep, ppe: nca, inventory, tradeRec, otherRec, cash, nca, ca, ta: nca + ca, capital, retained, drawings, equity, loanLiab, ncl, tradePay, custAdv, otherPay, statutory, tax, overdraft, cl, tel: equity + ncl + cl,
      money, vatNet, duties, curA, curL, plAcc, taxCum };
  }

  // Estimated tax provisions for every year up to `d` (years where tax was booked use the booked figure, not an estimate).
  function taxCumAt(books, d, estTax, fy0) {
    if (!estTax) return 0; let t = 0;
    for (let y = fy0; y <= fyOf(monthOf(d)); y++) { const p = plOf(books, y, d, true); if (p) t += p.taxEst; }
    return t;
  }

  function buildPack(books, fy, estTax) {
    const today = todayISO(), fy0 = Math.min(firstFy(books), fy);
    const cur = plOf(books, fy, today, estTax), hasPrior = fy - 1 >= fy0, pri = hasPrior ? plOf(books, fy - 1, today, estTax) : null;
    const endA = cur.to, endB = hasPrior ? fyEnd(fy - 1) : null, startA = addDays(cur.from, -1);
    const sA = sfpAt(books, endA, taxCumAt(books, endA, estTax, fy0));
    const sB = hasPrior ? sfpAt(books, endB, taxCumAt(books, endB, estTax, fy0)) : null;
    const s0 = sfpAt(books, startA, taxCumAt(books, startA, estTax, fy0));
    const v = (o, k) => (o ? o[k] : null);
    const R = (label, a, b, o = {}) => ({ label, a, b, ...o });
    const H = (label) => ({ label, kind: 'h' });
    const partial = endA < fyEnd(fy);
    const periodA = partial ? `${shortDate(cur.from)} – ${shortDate(endA)}` : fyLabel(fy);
    const meta = { company: COMPANY, tin: books.cfg.tin || '', fy, periodA, colA: partial ? 'Year to ' + shortDate(endA) : fyLabel(fy), colB: hasPrior ? fyLabel(fy - 1) : 'Prior year', endA, endB, partial, estTax };

    // Merge ledger lines of two periods into one row list (for notes).
    const merge = (a, b) => { const m = {}; (a || []).forEach((i) => { m[i.l.id] = { l: i.l, a: i.v, b: 0 }; }); (b || []).forEach((i) => { m[i.l.id] = m[i.l.id] || { l: i.l, a: 0, b: 0 }; m[i.l.id].b = i.v; });
      return Object.values(m).filter((x) => Math.abs(x.a) >= 1 || Math.abs(x.b) >= 1).sort((p, q) => Math.abs(q.a) - Math.abs(p.a)).map((x) => R(x.l.name, x.a, hasPrior ? x.b : null, { ledger: x.l.id, indent: true })); };

    const pl = [
      R('Revenue', cur.revenue, v(pri, 'revenue'), { note: 4, kind: 'row' }),
      R('Cost of sales', -cur.cogs, pri ? -pri.cogs : null, { note: 5 }),
      R('Gross profit', cur.gp, v(pri, 'gp'), { kind: 'sub' }),
      R('Other income', cur.other, v(pri, 'other')),
      R('Distribution costs', -cur.distT, pri ? -pri.distT : null, { note: 6 }),
      R('Administrative expenses', -cur.adminT, pri ? -pri.adminT : null, { note: 6 }),
      R('Operating profit', cur.op, v(pri, 'op'), { kind: 'sub' }),
      R('Finance costs', -cur.finT, pri ? -pri.finT : null),
      R('Profit before tax', cur.pbt, v(pri, 'pbt'), { kind: 'sub' }),
      R(cur.taxBooked ? 'Income tax expense' : 'Income tax expense (estimate, 30%)', -cur.tax, pri ? -pri.tax : null, { note: 7 }),
      R('Profit for the year', cur.profit, v(pri, 'profit'), { kind: 'grand' }),
    ];

    const bsRows = (a, b) => [
      H('ASSETS'), H('Non-current assets'),
      R('Property, plant and equipment', a.ppe, v(b, 'ppe'), { note: 8, indent: true }),
      R('Total non-current assets', a.nca, v(b, 'nca'), { kind: 'sub' }),
      H('Current assets'),
      R('Inventories', a.inventory, v(b, 'inventory'), { note: 9, indent: true }),
      R('Trade receivables', a.tradeRec, v(b, 'tradeRec'), { note: 10, indent: true }),
      R('Other receivables and prepayments', a.otherRec, v(b, 'otherRec'), { note: 10, indent: true }),
      R('Cash and cash equivalents', a.cash, v(b, 'cash'), { note: 11, indent: true }),
      R('Total current assets', a.ca, v(b, 'ca'), { kind: 'sub' }),
      R('TOTAL ASSETS', a.ta, v(b, 'ta'), { kind: 'grand' }),
      H('EQUITY AND LIABILITIES'), H('Equity'),
      R('Share capital / capital introduced', a.capital, v(b, 'capital'), { note: 13, indent: true }),
      R('Retained earnings', a.retained, v(b, 'retained'), { indent: true }),
      R('Total equity', a.equity, v(b, 'equity'), { kind: 'sub' }),
      H('Non-current liabilities'),
      R('Borrowings', a.loanLiab, v(b, 'loanLiab'), { indent: true }),
      H('Current liabilities'),
      R('Trade payables', a.tradePay, v(b, 'tradePay'), { note: 12, indent: true }),
      R('Customer deposits (advances received)', a.custAdv, v(b, 'custAdv'), { indent: true }),
      R('Other payables and accruals', a.otherPay, v(b, 'otherPay'), { note: 12, indent: true }),
      R('VAT, PAYE, NSSF and WHT payable', a.statutory, v(b, 'statutory'), { note: 12, indent: true }),
      R('Current income tax payable', a.tax, v(b, 'tax'), { note: 7, indent: true }),
      R('Bank overdraft', a.overdraft, v(b, 'overdraft'), { indent: true }),
      R('Total current liabilities', a.cl, v(b, 'cl'), { kind: 'sub' }),
      R('TOTAL EQUITY AND LIABILITIES', a.tel, v(b, 'tel'), { kind: 'grand' }),
    ];
    const bs = bsRows(sA, sB);

    // Cash flows (indirect method) for one period.
    const cfOf = (p, sEnd, sStart) => {
      if (!p) return null;
      const L = Object.values(books.L), dB = (l) => (sEnd.bal[l.id] || 0) - (sStart.bal[l.id] || 0);
      const dG = (pred) => L.filter(pred).reduce((t, l) => t + dB(l), 0);
      const inG = (...gs) => (l) => gs.includes(l.group);
      const dep = -((sEnd.bal.L_ACCDEP || 0) - (sStart.bal.L_ACCDEP || 0));
      const inv = -(p.closingStock - p.openingStock) - dG(inG('stock'));
      const rec = -dG(inG('debtors', 'curAssets'));
      const pay = -dG(inG('creditors', 'curLiab'));
      const stat = -dG((l) => l.group === 'duties' && l.id !== 'L_ITAX');
      const taxPaid = -p.taxBooked - ((sEnd.bal.L_ITAX || 0) - (sStart.bal.L_ITAX || 0));
      const known = new Set(['fixed', 'debtors', 'creditors', 'curAssets', 'curLiab', 'duties', 'cash', 'bank', 'loans', 'capital', 'stock']);
      const otherOp = -dG((l) => !known.has(l.group) && ['A', 'L'].includes((GROUPS[l.group] || {}).side));
      const ops = p.pbt + dep + inv + rec + pay + stat + otherOp + taxPaid;
      const ppe = -dG((l) => l.group === 'fixed' && l.id !== 'L_ACCDEP');
      const capL = L.filter((l) => l.group === 'capital'), isDraw = (l) => l.id === 'L_DRAW' || DRAW_RX.test(l.name);
      const capIn = -capL.filter((l) => !isDraw(l)).reduce((t, l) => t + dB(l), 0), draw = -capL.filter(isDraw).reduce((t, l) => t + dB(l), 0);
      const loans = -dG(inG('loans'));
      const net = ops + ppe + capIn + draw + loans;
      const cashMv = dG(inG('cash', 'bank'));
      const open = (sStart.money || []).reduce((t, l) => t + (sStart.bal[l.id] || 0), 0);
      return { pbt: p.pbt, dep, inv, rec, pay, stat, otherOp, taxPaid, ops, ppe, inv2: ppe, capIn, draw, loans, fin: capIn + draw + loans, net, cashMv, open, close: open + cashMv, diff: net - cashMv };
    };
    const sB0 = hasPrior ? sfpAt(books, addDays(fyStart(fy - 1), -1), taxCumAt(books, addDays(fyStart(fy - 1), -1), estTax, fy0)) : null;
    const cA = cfOf(cur, sA, s0), cB = hasPrior ? cfOf(pri, sB, sB0) : null;
    const cf = [
      H('Cash flows from operating activities'),
      R('Profit before tax', cA.pbt, v(cB, 'pbt'), { indent: true }),
      R('Adjustment: depreciation', cA.dep, v(cB, 'dep'), { indent: true }),
      R('(Increase) / decrease in inventories', cA.inv, v(cB, 'inv'), { indent: true }),
      R('(Increase) / decrease in trade and other receivables', cA.rec, v(cB, 'rec'), { indent: true }),
      R('Increase / (decrease) in trade and other payables', cA.pay, v(cB, 'pay'), { indent: true }),
      R('Increase / (decrease) in VAT, PAYE, NSSF and WHT', cA.stat, v(cB, 'stat'), { indent: true }),
      ...(Math.abs(cA.otherOp) >= 1 || (cB && Math.abs(cB.otherOp) >= 1) ? [R('Other movements', cA.otherOp, v(cB, 'otherOp'), { indent: true })] : []),
      R('Income tax paid', cA.taxPaid, v(cB, 'taxPaid'), { indent: true }),
      R('Net cash from operating activities', cA.ops, v(cB, 'ops'), { kind: 'sub' }),
      H('Cash flows from investing activities'),
      R('Purchase of property, plant and equipment (net)', cA.ppe, v(cB, 'ppe'), { indent: true }),
      R('Net cash used in investing activities', cA.ppe, v(cB, 'ppe'), { kind: 'sub' }),
      H('Cash flows from financing activities'),
      R('Capital introduced', cA.capIn, v(cB, 'capIn'), { indent: true }),
      R('Drawings / dividends paid', cA.draw, v(cB, 'draw'), { indent: true }),
      R('Loans received / (repaid)', cA.loans, v(cB, 'loans'), { indent: true }),
      R('Net cash from financing activities', cA.fin, v(cB, 'fin'), { kind: 'sub' }),
      R('Net increase / (decrease) in cash', cA.net, v(cB, 'net'), { kind: 'sub' }),
      R('Cash and cash equivalents at the start of the year', cA.open, v(cB, 'open'), { indent: true }),
      R('Cash and cash equivalents at the end of the year', cA.open + cA.net, cB ? cB.open + cB.net : null, { kind: 'grand' }),
    ];

    // Changes in equity (current year).
    const capStart = s0.capital, reStart = sA.retained - cur.profit + (sA.drawings - s0.drawings);
    const capIn = sA.capital - s0.capital, drawP = -(sA.drawings - s0.drawings);
    const soce = [
      R('Balance at the start of the year', capStart, reStart, { c: capStart + reStart, kind: 'sub' }),
      R('Profit for the year', null, cur.profit, { c: cur.profit }),
      R('Capital introduced', capIn, null, { c: capIn }),
      R('Drawings / dividends', null, drawP, { c: drawP }),
      R('Balance at the end of the year', sA.capital, sA.retained, { c: sA.equity, kind: 'grand' }),
    ];
    const reGap = reStart - s0.retained;

    // Notes.
    const agingOf = (d) => { const bands = [0, 0, 0, 0]; Object.values(books.L).filter((l) => l.group === 'debtors').forEach((l) => billsOf(books, l.id, d).bills.forEach((b) => { if (b.amt <= 0) return; const days = Math.floor((new Date(d) - new Date(b.date || d)) / 864e5); bands[days <= 30 ? 0 : days <= 60 ? 1 : days <= 90 ? 2 : 3] += b.amt; })); return bands; };
    const agA = agingOf(endA), agB = hasPrior ? agingOf(endB) : null;
    const moneyRows = (() => { const ids = new Set([...sA.money.map((l) => l.id), ...(sB ? sB.money.map((l) => l.id) : [])]); return [...ids].map((id) => R(books.L[id].name, sA.bal[id] || 0, sB ? sB.bal[id] || 0 : null, { ledger: id, indent: true })).filter((r) => Math.abs(r.a) >= 1 || Math.abs(r.b || 0) >= 1); })();
    const dutyRows = [R('VAT payable / (receivable), net', -sA.vatNet, sB ? -sB.vatNet : null, { indent: true }),
      ...sA.duties.map((l) => R(l.name, -(sA.bal[l.id] || 0), sB ? -(sB.bal[l.id] || 0) : null, { ledger: l.id, indent: true })).filter((r) => Math.abs(r.a) >= 1 || Math.abs(r.b || 0) >= 1)];
    const notes = [
      { n: 1, title: 'Reporting entity', text: `${COMPANY} is a private limited company incorporated in Uganda${meta.tin ? ' (TIN ' + meta.tin + ')' : ''}. Its office is at ${(window.PPS_COMPANY && window.PPS_COMPANY.address) || 'Kampala, Uganda'}. The company supplies electrical, industrial and solar equipment, builds control panels and carries out installation works.` },
      { n: 2, title: 'Basis of preparation', text: `These financial statements are prepared under the IFRS for SMEs Accounting Standard as adopted by ICPAU, on the historical cost basis and the going-concern assumption. They are presented in Uganda shillings (UGX). The financial year runs from 1 July to 30 June.${partial ? ' The current column covers the year to date only.' : ''} They are management drafts prepared from the company's books and have not been audited.` },
      { n: 3, title: 'Significant accounting policies', items: [
        'Revenue: sales of goods are recognised when goods are delivered or collected; services when the work is done. Revenue is shown net of VAT, discounts and returns.',
        'Inventories: measured at the lower of cost and estimated selling price less costs to sell, from the year-end stock count.',
        'Property, plant and equipment: cost less accumulated depreciation.',
        'Trade receivables: amounts invoiced less any allowance for amounts not expected to be collected.',
        'Foreign currency: purchases in USD or EUR are recorded at the rate on the transaction date.',
        meta.estTax ? 'Income tax: where tax has not been booked, current tax is estimated at 30% of profit before tax; the final figure follows the URA tax computation (capital allowances, disallowed expenses).' : 'Income tax: recognised as booked in the accounts.',
      ] },
      { n: 4, title: 'Revenue', rows: [...merge(cur.revLines, pri && pri.revLines), R('Total revenue', cur.revenue, v(pri, 'revenue'), { kind: 'sub' })] },
      { n: 5, title: 'Cost of sales', rows: [R('Opening inventories', cur.openingStock, v(pri, 'openingStock'), { indent: true }), ...merge(cur.cosLines, pri && pri.cosLines), R('Less closing inventories', -cur.closingStock, pri ? -pri.closingStock : null, { indent: true }), R('Cost of sales', cur.cogs, v(pri, 'cogs'), { kind: 'sub' })] },
      { n: 6, title: 'Expenses by nature', rows: [H('Distribution costs'), ...merge(cur.dist, pri && pri.dist), R('Total distribution costs', cur.distT, v(pri, 'distT'), { kind: 'sub' }), H('Administrative expenses'), ...merge(cur.admin, pri && pri.admin), R('Total administrative expenses', cur.adminT, v(pri, 'adminT'), { kind: 'sub' }), ...(cur.finT || (pri && pri.finT) ? [H('Finance costs'), ...merge(cur.fin, pri && pri.fin)] : [])] },
      { n: 7, title: 'Income tax', rows: [R('Profit before tax', cur.pbt, v(pri, 'pbt'), { indent: true }), R(cur.taxBooked ? 'Tax as booked' : 'Tax at 30%', cur.tax, v(pri, 'tax'), { indent: true }), R('Current tax payable at year end', sA.tax, v(sB, 'tax'), { kind: 'sub' })],
        foot: 'URA taxes profit after its own adjustments: depreciation is replaced by capital allowances and some expenses are not allowed. Withholding tax suffered and provisional tax paid are credited against the final tax (see Tax returns › Income tax).' },
      { n: 8, title: 'Property, plant and equipment', rows: [R('Cost', sA.ppeCost, v(sB, 'ppeCost'), { indent: true }), R('Accumulated depreciation', -sA.accDep, sB ? -sB.accDep : null, { indent: true }), R('Carrying amount', sA.ppe, v(sB, 'ppe'), { kind: 'sub' })] },
      { n: 9, title: 'Inventories', rows: [R('Goods for resale and materials, at cost', sA.inventory, v(sB, 'inventory'), { kind: 'sub' })], foot: (books.cfg.fy || {})[fy] && Number(books.cfg.fy[fy].closing) ? 'From the year-end stock count.' : 'No year-end stock count has been entered for this year, so closing stock equals opening stock. Enter the count in Tax returns › Income tax.' },
      { n: 10, title: 'Trade and other receivables', rows: [R('Trade receivables', sA.tradeRec, v(sB, 'tradeRec'), { indent: true }), R('Other receivables, prepayments and tax recoverable', sA.otherRec, v(sB, 'otherRec'), { indent: true }), R('Total', sA.tradeRec + sA.otherRec, sB ? sB.tradeRec + sB.otherRec : null, { kind: 'sub' }),
        H('Ageing of trade receivables'), R('0 – 30 days', agA[0], agB && agB[0], { indent: true }), R('31 – 60 days', agA[1], agB && agB[1], { indent: true }), R('61 – 90 days', agA[2], agB && agB[2], { indent: true }), R('Over 90 days', agA[3], agB && agB[3], { indent: true })] },
      { n: 11, title: 'Cash and cash equivalents', rows: [...moneyRows, R('Total', sA.cash - sA.overdraft, sB ? sB.cash - sB.overdraft : null, { kind: 'sub' })] },
      { n: 12, title: 'Trade and other payables', rows: [R('Trade payables', sA.tradePay, v(sB, 'tradePay'), { indent: true }), R('Customer deposits', sA.custAdv, v(sB, 'custAdv'), { indent: true }), R('Other payables and accruals', sA.otherPay, v(sB, 'otherPay'), { indent: true }), H('Taxes and statutory deductions'), ...dutyRows] },
      { n: 13, title: 'Share capital / capital', rows: [R('Capital at year end', sA.capital, v(sB, 'capital'), { kind: 'sub' })], foot: 'State the number and value of issued shares from the company register (URSB).' },
      { n: 14, title: 'Related parties', text: 'List directors and companies under common control, and any sales, purchases, loans or balances with them during the year. Amounts owed to or by directors must be shown separately.' },
      { n: 15, title: 'Events after the reporting date', text: 'State any significant event between the year end and the date the directors approve these statements, or "None".' },
    ];

    // Ratios.
    const r = (a, b) => (b ? a / b : null);
    const dayRat = (a, b) => (b ? (a / b) * (partial ? Math.max(1, (new Date(endA) - new Date(cur.from)) / 864e5 + 1) : 365) : null);
    const ratios = [
      { k: 'Gross margin', a: r(cur.gp, cur.revenue), b: pri && r(pri.gp, pri.revenue), pct: true, hint: 'Gross profit ÷ revenue' },
      { k: 'Operating margin', a: r(cur.op, cur.revenue), b: pri && r(pri.op, pri.revenue), pct: true, hint: 'Operating profit ÷ revenue' },
      { k: 'Net margin', a: r(cur.profit, cur.revenue), b: pri && r(pri.profit, pri.revenue), pct: true, hint: 'Profit for the year ÷ revenue' },
      { k: 'Current ratio', a: r(sA.ca, sA.cl), b: sB && r(sB.ca, sB.cl), x: true, hint: 'Current assets ÷ current liabilities (aim above 1.5)' },
      { k: 'Quick ratio', a: r(sA.ca - sA.inventory, sA.cl), b: sB && r(sB.ca - sB.inventory, sB.cl), x: true, hint: 'Current assets without stock ÷ current liabilities' },
      { k: 'Debtor days', a: dayRat(sA.tradeRec, cur.revenue), b: sB && pri && dayRat(sB.tradeRec, pri.revenue), d: true, hint: 'How long customers take to pay' },
      { k: 'Stock days', a: dayRat(sA.inventory, cur.cogs), b: sB && pri && dayRat(sB.inventory, pri.cogs), d: true, hint: 'How long stock sits before it sells' },
      { k: 'Creditor days', a: dayRat(sA.tradePay, cur.cogs), b: sB && pri && dayRat(sB.tradePay, pri.cogs), d: true, hint: 'How long we take to pay suppliers' },
      { k: 'Debt to equity', a: r(sA.loanLiab + sA.overdraft, sA.equity), b: sB && r(sB.loanLiab + sB.overdraft, sB.equity), x: true, hint: 'Borrowings ÷ equity' },
    ];

    const checks = [
      { ok: Math.abs(sA.ta - sA.tel) < 1, label: 'Statement of financial position balances', bad: `Out by ${num(Math.abs(sA.ta - sA.tel))}. The opening balances don't agree — fix them in Books › Ledgers.` },
      { ok: Math.abs(cA.diff) < 1, label: 'Cash flow agrees to the cash and bank balances', bad: `Differs by ${num(Math.abs(cA.diff))}.` },
      { ok: !!((books.cfg.fy || {})[fy] && Number(books.cfg.fy[fy].closing)) || partial, label: partial ? 'Year-end stock count (needed after 30 June)' : 'Year-end stock count entered', bad: 'Enter the closing stock value in Tax returns › Income tax — without it, profit is wrong.' },
      { ok: Math.abs(books.openDiff || 0) < 1, label: 'Opening balances are balanced', bad: `Debits and credits differ by ${num(Math.abs(books.openDiff || 0))}.` },
      { ok: Math.abs(reGap) < 1 || !s0, label: "Opening retained earnings agree to last year's close", bad: `Differs by ${num(Math.abs(reGap))} — usually last year's closing stock differs from this year's opening stock.` },
    ];
    return { meta, pl, bs, cf, soce, notes, ratios, checks, cur, pri, sA, sB, cA, cB };
  }

  // ── Print the whole pack (A4) ──
  function printPack(pk) {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const m = pk.meta;
    const tbl = (rows, cols) => `<table><thead><tr><th>${''}</th><th class="nt">Note</th>${cols.map((c) => `<th class="n">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => r.kind === 'h'
      ? `<tr class="h"><td colspan="${2 + cols.length}">${esc(r.label)}</td></tr>`
      : `<tr class="${r.kind || ''}"><td class="${r.indent ? 'in' : ''}">${esc(r.label)}</td><td class="nt">${r.note || ''}</td><td class="n">${acc(r.a)}</td>${cols.length > 1 ? `<td class="n">${acc(r.b)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
    const cols = [m.colA, m.colB];
    const page = (title, sub, body) => `<section><div class="eh">${esc(m.company)}</div><h2>${esc(title)}</h2><div class="s">${esc(sub)}</div>${body}<div class="ft">The notes form part of these financial statements. Amounts in Uganda shillings (UGX). Draft — not audited.</div></section>`;
    const soce = `<table><thead><tr><th></th><th class="n">Capital</th><th class="n">Retained earnings</th><th class="n">Total</th></tr></thead><tbody>${pk.soce.map((r) => `<tr class="${r.kind || ''}"><td>${esc(r.label)}</td><td class="n">${r.a == null ? '' : acc(r.a)}</td><td class="n">${r.b == null ? '' : acc(r.b)}</td><td class="n">${acc(r.c)}</td></tr>`).join('')}</tbody></table>`;
    const notes = pk.notes.map((n) => `<div class="note"><h3>${n.n}. ${esc(n.title)}</h3>${n.text ? `<p>${esc(n.text)}</p>` : ''}${n.items ? `<ul>${n.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}${n.rows ? tbl(n.rows, cols) : ''}${n.foot ? `<p class="s">${esc(n.foot)}</p>` : ''}</div>`).join('');
    const w = window.open('', '_blank'); if (!w) { ToastStore.push('Allow pop-ups to print.', { title: 'Print', icon: 'doc', tone: 'warn' }); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(m.company)} — Financial statements ${esc(m.periodA)}</title><style>
      body{font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#0B1A33;margin:0;font-size:11.5px}section{page-break-after:always;padding:6mm 2mm}section:last-child{page-break-after:auto}
      .cover{display:flex;flex-direction:column;justify-content:center;min-height:240mm}.cover h1{font-size:30px;margin:0 0 6px}.cover .big{font-size:18px;color:#3A4A66;font-weight:700}
      .eh{font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#5A6B85;font-weight:800}h2{font-size:17px;margin:4px 0 2px}h3{font-size:13px;margin:14px 0 6px}.s{color:#5A6B85;margin:2px 0 12px;font-weight:600}
      table{width:100%;border-collapse:collapse;margin-bottom:6px}th{border-bottom:1.5px solid #0B1A33;text-align:left;padding:6px 6px;font-size:10.5px}th.n,td.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;width:110px}th.nt,td.nt{width:40px;text-align:center;color:#5A6B85}
      td{padding:5px 6px;border-bottom:1px solid #EEF1F6}td.in{padding-left:18px}tr.h td{font-weight:800;padding-top:12px;border-bottom:none}tr.sub td{font-weight:800;border-top:1px solid #0B1A33}tr.grand td{font-weight:800;border-top:1.5px solid #0B1A33;border-bottom:3px double #0B1A33}
      .ft{margin-top:16px;color:#8A98B0;font-size:9.5px}ul{margin:4px 0 0 18px;padding:0}li{margin-bottom:3px}.sig{display:flex;gap:40px;margin-top:40px}.sig div{flex:1;border-top:1px solid #0B1A33;padding-top:6px;font-weight:700}
      ol{line-height:1.9}@page{size:A4;margin:14mm}</style></head><body>
      <section class="cover"><div class="eh">Annual report</div><h1>${esc(m.company)}</h1><div class="big">Financial statements — ${esc(m.periodA)}</div><div class="s" style="margin-top:14px">${m.tin ? 'TIN ' + esc(m.tin) + ' · ' : ''}${esc((window.PPS_COMPANY && window.PPS_COMPANY.address) || 'Kampala, Uganda')}</div>
        <div class="s">Prepared under the IFRS for SMEs Accounting Standard · Draft for directors' review — not audited</div>
        <h3 style="margin-top:30px">Contents</h3><ol><li>Statement of profit or loss</li><li>Statement of financial position</li><li>Statement of changes in equity</li><li>Statement of cash flows</li><li>Notes to the financial statements</li><li>Directors' approval</li></ol></section>
      ${page('Statement of profit or loss', 'For the ' + (m.partial ? 'period ' : 'year ') + m.periodA, tbl(pk.pl, cols))}
      ${page('Statement of financial position', 'As at ' + shortDate(m.endA), tbl(pk.bs, [shortDate(m.endA), m.endB ? shortDate(m.endB) : 'Prior year']))}
      ${page('Statement of changes in equity', 'For the ' + (m.partial ? 'period ' : 'year ') + m.periodA, soce)}
      ${page('Statement of cash flows', 'For the ' + (m.partial ? 'period ' : 'year ') + m.periodA + ' · indirect method', tbl(pk.cf, cols))}
      <section><div class="eh">${esc(m.company)}</div><h2>Notes to the financial statements</h2>${notes}</section>
      <section><div class="eh">${esc(m.company)}</div><h2>Directors' approval</h2><p>The directors are responsible for preparing financial statements that give a true and fair view in accordance with the IFRS for SMEs Accounting Standard and the Companies Act, 2012 of Uganda. These financial statements were approved by the board of directors on ____________________ and signed on its behalf by:</p>
        <div class="sig"><div>Director</div><div>Director</div></div><p class="ft">Printed ${new Date().toLocaleString('en-GB')} by ${esc(whoAmI())} from the KAVO Grid books.</p></section>
      <script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  }
  function exportPack(pk) {
    const m = pk.meta, head = ['', 'Note', m.colA, m.colB];
    const flat = (rows) => rows.map((r) => (r.kind === 'h' ? [r.label] : [(r.indent ? '   ' : '') + r.label, r.note || '', r.a == null ? '' : r0(r.a), r.b == null ? '' : r0(r.b)]));
    const top = (t, sub) => [[m.company], [t], [sub], []];
    const noteRows = pk.notes.flatMap((n) => [[n.n + '. ' + n.title], ...(n.text ? [[n.text]] : []), ...(n.items || []).map((i) => ['• ' + i]), ...(n.rows ? flat(n.rows) : []), ...(n.foot ? [[n.foot]] : []), []]);
    exportXlsx(`KAVO-Financial-Statements-${fyLabel(m.fy).replace(/[ /]/g, '-')}.xlsx`, [
      ['Profit or loss', [...top('Statement of profit or loss', m.periodA), head, ...flat(pk.pl)]],
      ['Financial position', [...top('Statement of financial position', 'As at ' + m.endA), ['', 'Note', m.endA, m.endB || ''], ...flat(pk.bs)]],
      ['Changes in equity', [...top('Statement of changes in equity', m.periodA), ['', 'Capital', 'Retained earnings', 'Total'], ...pk.soce.map((r) => [r.label, r.a == null ? '' : r0(r.a), r.b == null ? '' : r0(r.b), r0(r.c)])]],
      ['Cash flows', [...top('Statement of cash flows', m.periodA), head, ...flat(pk.cf)]],
      ['Notes', [...top('Notes to the financial statements', m.periodA), ['', 'Note', m.colA, m.colB], ...noteRows]],
      ['Ratios', [...top('Key ratios', m.periodA), ['Ratio', m.colA, m.colB, 'Meaning'], ...pk.ratios.map((x) => [x.k, x.a == null ? '' : x.pct ? +(x.a * 100).toFixed(1) + '%' : x.d ? Math.round(x.a) + ' days' : x.a.toFixed(2), x.b == null ? '' : x.pct ? +(x.b * 100).toFixed(1) + '%' : x.d ? Math.round(x.b) + ' days' : x.b.toFixed(2), x.hint])]],
    ]);
  }

  // ── On-screen statement table ──
  function FsTable({ rows, cols, books, openLedger, three, hideNote }) {
    const th = { textAlign: 'right', padding: '10px 12px', fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, whiteSpace: 'nowrap', borderBottom: `1.5px solid ${T.ink}` };
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: F, minWidth: 560 }}>
          <thead><tr><th style={{ ...th, textAlign: 'left' }}></th>{!three && !hideNote && <th style={{ ...th, textAlign: 'center', width: 56 }}>Note</th>}{cols.map((c) => <th key={c} style={{ ...th, width: 150 }}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => {
            if (r.kind === 'h') return <tr key={i}><td colSpan={2 + cols.length} style={{ padding: '16px 12px 6px', fontSize: 13, fontWeight: 800, color: T.ink, letterSpacing: 0.2 }}>{r.label}</td></tr>;
            const strong = r.kind === 'sub' || r.kind === 'grand';
            const td = { padding: '9px 12px', fontSize: 14, fontWeight: strong ? 800 : 600, color: strong ? T.ink : '#33425C', fontVariantNumeric: 'tabular-nums', borderBottom: r.kind === 'grand' ? `3px double ${T.ink}` : `1px solid ${T.lineSoft}`, borderTop: strong ? `1px solid ${T.ink}` : undefined, background: r.kind === 'grand' ? T.surface : undefined };
            const vals = three ? [r.a, r.b, r.c] : [r.a, r.b];
            return (
              <tr key={i}>
                <td style={{ ...td, paddingLeft: r.indent ? 28 : 12 }}>{r.ledger && openLedger ? <span onClick={() => openLedger(r.ledger)} style={{ color: T.blue, cursor: 'pointer', fontWeight: 700 }}>{r.label}</span> : r.label}</td>
                {!three && !hideNote && <td style={{ ...td, textAlign: 'center', color: T.sub, fontWeight: 700 }}>{r.note || ''}</td>}
                {vals.slice(0, cols.length).map((v, j) => <td key={j} style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap', color: strong && v != null && v < -0.5 ? T.red : td.color, opacity: j > 0 && !three ? 0.75 : 1 }}>{three && v == null ? '' : acc(v)}</td>)}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    );
  }

  function StatementCard({ title, sub, children, meta }) {
    return (
      <Card pad={0} style={{ overflow: 'hidden' }}>
        <div style={{ padding: '18px 22px 12px', borderBottom: `1px solid ${T.line}` }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: 1.6, color: T.sub, textTransform: 'uppercase' }}>{meta.company}</div>
          <div style={{ fontSize: 19, fontWeight: 800, color: T.ink, marginTop: 4 }}>{title}</div>
          <div style={{ fontSize: 13, fontWeight: 600, color: T.sub, marginTop: 2 }}>{sub}</div>
        </div>
        <div style={{ padding: '4px 10px 14px' }}>{children}</div>
      </Card>
    );
  }

  function FinancialStatements({ openLedger }) {
    const books = useBooks();
    const fyNow = fyOf(monthOf(todayISO()));
    const fy0 = firstFy(books);
    const [fy, setFy] = React.useState(fyNow);
    const [sub, setSub] = React.useState('pl');
    const [estTax, setEstTax] = React.useState(true);
    const pk = React.useMemo(() => buildPack(books, fy, estTax), [books, fy, estTax]);
    const m = pk.meta;
    const fys = []; for (let y = Math.min(fy0, fyNow); y <= fyNow; y++) fys.push(y);
    const SUBS = [['pl', 'Profit or loss'], ['bs', 'Financial position'], ['soce', 'Changes in equity'], ['cf', 'Cash flows'], ['notes', 'Notes'], ['ratios', 'Ratios'], ['check', 'Checks']];
    const bad = pk.checks.filter((c) => !c.ok).length;
    const period = 'For the ' + (m.partial ? 'period ' : 'year ') + m.periodA;
    const fmtR = (x, v) => (v == null || !isFinite(v) ? '—' : x.pct ? (v * 100).toFixed(1) + '%' : x.d ? Math.round(v) + ' days' : v.toFixed(2));
    return (
      <div>
        <Card pad={16} style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6 }}>Financial year</div>
              <Select value={String(fy)} onChange={(v) => setFy(Number(v))} width={210} options={fys.slice().reverse().map((y) => ({ value: String(y), label: fyLabel(y) + (y === fyNow ? ' (current)' : '') }))} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, color: T.ink, cursor: 'pointer', marginTop: 18 }}>
              <window.Switch on={estTax} onClick={() => setEstTax(!estTax)} /> Include estimated income tax (30%)
            </label>
            <div style={{ flex: 1 }} />
            <button onClick={() => setSub('check')} style={{ marginTop: 18, border: 'none', cursor: 'pointer', fontFamily: F, fontWeight: 800, fontSize: 13, padding: '8px 12px', borderRadius: 999, background: bad ? '#FFF3DC' : T.greenWash, color: bad ? (T.amberInk || '#9A6700') : T.green }}>
              {bad ? `${bad} check${bad > 1 ? 's' : ''} need attention` : 'All checks passed'}
            </button>
            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <Button variant="ghost" icon="download" onClick={() => exportPack(pk)}>Excel pack</Button>
              <Button icon="doc" onClick={() => printPack(pk)}>Print full set</Button>
            </div>
          </div>
        </Card>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>{SUBS.map(([k, l]) => <Chip key={k} on={sub === k} onClick={() => setSub(k)}>{l}</Chip>)}</div>
        {m.partial && sub !== 'check' && <Note>{fyLabel(fy)} is still running — the current column shows the year to {shortDate(m.endA)}. Final figures need the 30 June stock count.</Note>}
        {sub === 'pl' && <StatementCard title="Statement of profit or loss" sub={period} meta={m}><FsTable rows={pk.pl} cols={[m.colA, m.colB]} books={books} openLedger={openLedger} /></StatementCard>}
        {sub === 'bs' && <StatementCard title="Statement of financial position" sub={'As at ' + shortDate(m.endA)} meta={m}><FsTable rows={pk.bs} cols={[shortDate(m.endA), m.endB ? shortDate(m.endB) : 'Prior year']} books={books} openLedger={openLedger} /></StatementCard>}
        {sub === 'soce' && <StatementCard title="Statement of changes in equity" sub={period} meta={m}><FsTable rows={pk.soce} cols={['Capital', 'Retained earnings', 'Total']} three /></StatementCard>}
        {sub === 'cf' && <StatementCard title="Statement of cash flows" sub={period + ' · indirect method'} meta={m}><FsTable rows={pk.cf} cols={[m.colA, m.colB]} books={books} openLedger={openLedger} /></StatementCard>}
        {sub === 'notes' && <div style={{ display: 'grid', gap: 12 }}>{pk.notes.map((n) => (
          <Card key={n.n} pad={18}>
            <div style={{ fontWeight: 800, fontSize: 15, color: T.ink, marginBottom: 6 }}>{n.n}. {n.title}</div>
            {n.text && <div style={{ fontSize: 13.5, color: '#33425C', fontWeight: 600, lineHeight: 1.6, maxWidth: '75ch' }}>{n.text}</div>}
            {n.items && <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13.5, color: '#33425C', fontWeight: 600, lineHeight: 1.6, maxWidth: '80ch' }}>{n.items.map((i, k) => <li key={k} style={{ marginBottom: 4 }}>{i}</li>)}</ul>}
            {n.rows && <FsTable rows={n.rows} cols={[m.colA, m.colB]} books={books} openLedger={openLedger} hideNote />}
            {n.foot && <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 8, lineHeight: 1.5, maxWidth: '80ch' }}>{n.foot}</div>}
          </Card>))}</div>}
        {sub === 'ratios' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>{pk.ratios.map((x) => (
          <Card key={x.k} pad={16}>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.4 }}>{x.k}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: T.ink, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{fmtR(x, x.a)}</div>
            <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 2 }}>{m.colB}: {fmtR(x, x.b)}</div>
            <div style={{ fontSize: 12.5, color: '#33425C', fontWeight: 600, marginTop: 8, lineHeight: 1.45 }}>{x.hint}</div>
          </Card>))}</div>}
        {sub === 'check' && <Card pad={18}>
          <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>Before you send these to the auditor</div>
          {pk.checks.map((c) => (
            <div key={c.label} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 0', borderBottom: `1px solid ${T.lineSoft}` }}>
              <span style={{ width: 24, height: 24, borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: c.ok ? T.greenWash : '#FFF3DC', color: c.ok ? T.green : (T.amberInk || '#9A6700'), fontWeight: 800 }}>{c.ok ? '✓' : '!'}</span>
              <div><div style={{ fontWeight: 800, fontSize: 14 }}>{c.label}</div>{!c.ok && <div style={{ fontSize: 13, color: T.sub, fontWeight: 600, marginTop: 2 }}>{c.bad}</div>}</div>
            </div>))}
          <div style={{ fontSize: 12.5, color: T.sub, fontWeight: 600, marginTop: 12, lineHeight: 1.55 }}>These statements are built from the books in this system. They are a management draft: an ICPAU-registered auditor must audit and sign the final set.</div>
        </Card>}
      </div>
    );
  }

  // ── Page ─────────────────────────────────────────────────────────────────
  // v59: reorganised like a professional accounting system:
  //   Overview · Transactions · Books · Financial statements · Tax · Business reports · Settings
  // Business reports (formerly the separate Reports page) now live here.
  function AdminAccounts() {
    const cfg = useCfg();
    const auth = useAuth ? useAuth() : null;
    const can = (mod) => !!auth && (auth.role === 'admin' || (auth.permissions || []).includes(mod));
    const fullBooks = can('Accounts'), reportsOk = can('Reports') || fullBooks;
    const payload = (window.Router && window.Router.payload && window.Router.payload()) || {};
    const [tab, setTab] = React.useState(payload.tab || (fullBooks ? 'overview' : 'reports'));
    const [month, setMonth] = React.useState(monthOf(todayISO()));
    const [edit, setEdit] = React.useState(null);
    const [efris, setEfris] = React.useState(null);
    const [voucher, setVoucher] = React.useState(null);
    const [booksSub, setBooksSub] = React.useState('tb');
    const [booksLedger, setBooksLedger] = React.useState(null);
    const [txSub, setTxSub] = React.useState('entries');
    const [nav, setNav] = React.useState(0); // remounts a tab when we jump into it
    const dns = useDeliveryList();
    const openNew = (type) => setEdit({ type });
    const openEdit = (e) => { if (e.source === 'delivery') { const x = dns.find((y) => y.id === e.dnId); if (x) setEfris(x); } else setEdit(e); };
    // Open whatever a line in a report came from.
    const openSrc = (x) => { if (x.src === 'voucher') setVoucher(x.ref); else if (x.src === 'receipt') { if (window.Router) window.Router.go('receipts'); } else openEdit(x.ref); };
    const openLedger = (id) => { setBooksLedger(id); setBooksSub('ledgers'); setTab('books'); setNav((n) => n + 1); };
    const go = (t, sub) => {
      if (t === 'entries' || t === 'vouchers') { setTxSub(t); setTab('transactions'); setNav((n) => n + 1); return; }
      if (t === 'books') { setBooksLedger(null); if (sub) setBooksSub(sub); setNav((n) => n + 1); }
      setTab(t);
    };
    const TABS = [
      ...(fullBooks ? [{ id: 'overview', label: 'Overview' }, { id: 'transactions', label: 'Transactions' }, { id: 'books', label: 'Books' }, { id: 'statements', label: 'Financial statements' }, { id: 'tax', label: 'Tax returns' }] : []),
      ...(reportsOk ? [{ id: 'reports', label: 'Business reports' }] : []),
      ...(fullBooks ? [{ id: 'settings', label: 'Settings' }] : []),
    ];
    const cur = TABS.some((t) => t.id === tab) ? tab : (TABS[0] || {}).id;
    const SUBTITLE = {
      overview: 'Money position, this month and what is due',
      transactions: 'Sales, purchases, expenses and vouchers',
      books: 'Ledgers, trial balance, debtors, creditors and bank',
      statements: 'Year-end statements under IFRS for SMEs, ready to print',
      tax: 'VAT, WHT and income tax figures for URA',
      reports: 'Sales, clients, deliveries, payments and stock',
      settings: 'VAT, categories, opening balances and period lock',
    };
    return (
      <div>
        <PageHead title="Accounts" sub={SUBTITLE[cur] || ''}>
          {fullBooks && <React.Fragment>
            <Button variant="ghost" icon="plus" onClick={() => setVoucher({ vtype: 'Payment' })}>Voucher</Button>
            <Button variant="ghost" icon="plus" onClick={() => openNew('sale')}>Sales invoice</Button>
            <Button variant="ghost" icon="plus" onClick={() => openNew('expense')}>Expense</Button>
            <Button icon="plus" onClick={() => openNew('purchase')}>Local purchase</Button>
          </React.Fragment>}
        </PageHead>
        {fullBooks && cfg.vatRegistered == null && (
          <Note tone="warn">
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Is KAVO Grid registered for VAT?</div>
            This decides whether sales carry 18% VAT and whether VAT on purchases can be claimed. Check your URA registration (VAT appears as a tax head on your TIN certificate).
            {auth && auth.role === 'admin' && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Button size="sm" onClick={() => CfgStore.set({ ...getCfg(), vatRegistered: true })}>Yes, VAT registered</Button>
              <Button size="sm" variant="ghost" onClick={() => CfgStore.set({ ...getCfg(), vatRegistered: false })}>No, not VAT registered</Button>
            </div>}
          </Note>
        )}
        <window.GlideTabs variant="underline" tabs={TABS} value={cur} onChange={(t) => { setTab(t); if (t === 'books') setBooksLedger(null); }} style={{ borderBottom: `1px solid ${T.line}`, marginBottom: 18 }} />
        {cur === 'overview' && <OverviewTab month={month} setMonth={setMonth} go={go} />}
        {cur === 'transactions' && <TransactionsTab key={'tx' + nav} initial={txSub} month={month} setMonth={setMonth} openNew={openNew} openEdit={openEdit} openVoucher={setVoucher} openSrc={openSrc} onLedger={openLedger} />}
        {cur === 'books' && <BooksTab key={'bk' + nav + booksSub} initial={booksSub} initialLedger={booksLedger} openSrc={openSrc} />}
        {cur === 'statements' && <FinancialStatements openLedger={openLedger} />}
        {cur === 'tax' && <TaxTab month={month} setMonth={setMonth} onEfris={setEfris} />}
        {cur === 'reports' && (window.AdminReports ? <window.AdminReports embedded /> : <Note>Business reports are loading…</Note>)}
        {cur === 'settings' && <SettingsTab />}
        {edit && <EntryModal initial={edit} onClose={() => setEdit(null)} />}
        {efris && <EfrisModal delivery={efris} onClose={() => setEfris(null)} />}
        {voucher && <VoucherModal initial={voucher} onClose={() => setVoucher(null)} />}
      </div>
    );
  }

  Object.assign(window, { KG_EfrisModal: EfrisModal, KG_efrisDocs: efrisDocs, KG_efrisDouble: doubleCheck, KG_useDeliveryValues: useDeliveryValues, AdminAccounts, A_accountsCalc: calc, A_accountsSummarise: summarise, KG_useBooks: useBooks, KG_payeOf: payeOf });
})();
