// products.jsx — Product management: table + add/edit modal (source of truth for storefront).
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;
  const { Card, PageHead, Button, IconBtn, Search, Select, Table, Td, Row, Empty, Thumb, TagChip, Pill,
    Field, Input, Textarea, Modal, ConfirmStore, useData, DataStore, ToastStore, useAuth,
    A_money, A_priceOf, A_CATEGORIES, A_CAT_ICON, A_TAG_OPTIONS, A_PAYMENT_TERMS, A_uid } = window;

  const TERM_TONE = { 'On Delivery': { fg: T.green, bg: T.greenWash }, 'Advance Payment': { fg: T.blueDk, bg: T.blueWash }, 'Deposit Payment': { fg: T.amberInk, bg: '#FFF3DC' } };
  const TERM_NOTE = {
    'On Delivery': 'Client pays when the goods arrive — no payment needed at checkout.',
    'Advance Payment': 'Client pays in full at checkout; an administrator verifies the payment.',
    'Deposit Payment': 'Client pays a deposit at checkout; the balance is settled on delivery.',
  };

  // ── Coming soon manager ── items live in pps_coming_soon (see store.jsx).
  const CS_TONES = { pearl: ['Pearl', '#FFFFFF', '#E6EAF0'], ice: ['Ice blue', '#F4F8FF', '#D6E2F7'], sand: ['Sand', '#FFFAF1', '#EFE1C4'], mint: ['Mint', '#F3FBF7', '#D3EBDD'], slate: ['Slate', '#F3F5F8', '#CDD5E0'] };
  const CS_LABELS = ['None', 'NEW ARRIVAL', 'COMING TO KAVO GRID'];
  const csCompress = (file) => new Promise((res, rej) => {
    const r = new FileReader(); r.onerror = rej;
    r.onload = () => {
      const img = new Image(); img.onerror = rej;
      img.onload = () => {
        const png = /png|webp/i.test(file.type);
        const k = Math.min(1, 1000 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const x = c.getContext('2d'); if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height);
        // Keep photos small so they sync to every visitor (WebP keeps transparency).
        const webp = c.toDataURL('image/webp', 0.82);
        res(webp.startsWith('data:image/webp') ? webp : (png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82)));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
  function ComingSoonModal({ onClose, onLaunch }) {
    const items = window.useComingSoon();
    const blankCS = { id: '', name: '', line: '', label: 'NEW ARRIVAL', tone: 'pearl', image: '' };
    const [f, setF] = React.useState(blankCS);
    const [busy, setBusy] = React.useState(false);
    const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
    const onFile = async (e) => {
      const file = e.target.files && e.target.files[0]; e.target.value = '';
      if (!file || !file.type.startsWith('image')) return;
      setBusy(true);
      try { const src = await csCompress(file); setF((s) => ({ ...s, image: src })); }
      catch (err) { ToastStore.push('That file could not be read.', { title: 'Upload failed', icon: 'minus', tone: 'error' }); }
      setBusy(false);
    };
    const save = async () => {
      if (!f.name.trim() || !f.image) { ToastStore.push('Add a product name and photo.', { title: 'Check the form', icon: 'doc', tone: 'error' }); return; }
      setBusy(true);
      const image = await window.ComingSoon.upload(f.image);
      setBusy(false);
      const ok = window.ComingSoon.save({ ...f, image, name: f.name.trim(), line: f.line.trim(), label: f.label === 'None' ? '' : f.label });
      if (!ok) { ToastStore.push('Storage is full — use a smaller photo or remove an item.', { title: 'Could not save', icon: 'minus', tone: 'error' }); return; }
      ToastStore.push(`${f.name.trim()} ${f.id ? 'updated' : 'added'} — showing in the homepage Coming soon slider.`, { title: 'Coming soon saved', icon: 'check', tone: 'ok' });
      setF(blankCS);
    };
    const del = (it) => ConfirmStore.open({ title: 'Remove from Coming soon?', body: `${it.name} will no longer show on the homepage.`, confirmLabel: 'Remove', danger: true, onConfirm: () => { window.ComingSoon.remove(it.id); if (f.id === it.id) setF(blankCS); } });
    const tone = CS_TONES[f.tone] || CS_TONES.pearl;
    return (
      <Modal title="Coming soon" sub="Homepage slider — no price or cart until you launch the item to the shop" width={760} onClose={onClose}
        footer={<React.Fragment>
          {f.id && <Button variant="ghost" onClick={() => setF(blankCS)}>Cancel edit</Button>}
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="primary" icon="check" onClick={save}>{f.id ? 'Save changes' : 'Add to Coming soon'}</Button>
        </React.Fragment>}>
        <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0,1fr)', gap: 18 }}>
          <label style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 14, overflow: 'hidden', border: `1.5px dashed ${f.image ? 'transparent' : T.line}`, background: `radial-gradient(120% 90% at 70% 40%, ${tone[1]}, ${tone[2]})`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            {f.image
              ? <img src={f.image} alt="" style={{ width: '82%', height: '82%', objectFit: 'contain', mixBlendMode: 'multiply' }} />
              : <div style={{ textAlign: 'center', color: T.sub, fontSize: 12.5, fontWeight: 800, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}><Icon name="plus" size={20} color={T.blue} stroke={2.4} />{busy ? 'Adding…' : 'Upload product photo'}<span style={{ fontWeight: 600, fontSize: 11.5 }}>PNG with transparent or white background works best</span></div>}
            {f.image && <span style={{ position: 'absolute', right: 8, bottom: 8, fontSize: 11, fontWeight: 800, color: T.ink, background: 'rgba(255,255,255,.92)', border: `1px solid ${T.line}`, padding: '4px 9px', borderRadius: 999 }}>Replace</span>}
            <input type="file" accept=".jpg,.jpeg,.png,.webp,image/*" onChange={onFile} style={{ display: 'none' }} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignContent: 'start' }}>
            <Field label="Product name" full><Input value={f.name} onChange={set('name')} placeholder="Solar Inverter 5kVA Hybrid" /></Field>
            <Field label="Supporting line" hint="short category or benefit" full><Input value={f.line} onChange={set('line')} placeholder="Pure sine wave · Built-in MPPT charger" /></Field>
            <Field label="Small label"><Select value={f.label || 'None'} onChange={(v) => setF((s) => ({ ...s, label: v }))} options={CS_LABELS} /></Field>
            <Field label="Backdrop">
              <div style={{ display: 'flex', gap: 8, height: 44, alignItems: 'center' }}>
                {Object.entries(CS_TONES).map(([k, [nm, a, b]]) => (
                  <button key={k} title={nm} aria-label={nm} onClick={() => setF((s) => ({ ...s, tone: k }))}
                    style={{ width: 32, height: 32, borderRadius: 999, cursor: 'pointer', padding: 0, background: `linear-gradient(135deg, ${a}, ${b})`, border: f.tone === k ? `2px solid ${T.blue}` : `1.5px solid ${T.line}`, boxShadow: f.tone === k ? `0 0 0 3px ${T.blueWash}` : 'none' }} />
                ))}
              </div>
            </Field>
          </div>
        </div>
        <div style={{ marginTop: 22, borderTop: `1px solid ${T.line}`, paddingTop: 16 }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: T.ink, marginBottom: 10 }}>On the homepage · {items.length} item{items.length === 1 ? '' : 's'}</div>
          {items.length === 0
            ? <div style={{ border: `1px dashed ${T.line}`, borderRadius: 12, padding: '22px 16px', textAlign: 'center', color: T.sub, fontSize: 13.5, fontWeight: 700, background: T.surface }}>No coming-soon products yet. The homepage section stays hidden until you add one.</div>
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {items.map((it, i) => {
                const tn = CS_TONES[it.tone] || CS_TONES.pearl;
                return (
                  <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 12, border: `1px solid ${f.id === it.id ? T.blue : T.line}`, borderRadius: 12, padding: '8px 10px', background: '#fff' }}>
                    <div style={{ width: 52, height: 52, borderRadius: 10, overflow: 'hidden', flexShrink: 0, background: `linear-gradient(135deg, ${tn[1]}, ${tn[2]})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img src={it.image} alt="" style={{ width: '86%', height: '86%', objectFit: 'contain', mixBlendMode: 'multiply' }} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 800, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name}</div>
                      <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[it.label, it.line].filter(Boolean).join(' · ') || '—'}</div>
                    </div>
                    <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <IconBtn icon="chevronDown" title="Move down" onClick={() => window.ComingSoon.move(it.id, 1)} />
                      <IconBtn icon="doc" tone="blue" title="Edit" onClick={() => setF({ ...blankCS, ...it, label: it.label || 'None' })} />
                      <IconBtn icon="minus" tone="danger" title="Remove" onClick={() => del(it)} />
                      <Button size="sm" icon="cart" onClick={() => onLaunch(it)}>Launch to shop</Button>
                    </div>
                  </div>
                );
              })}
            </div>}
        </div>
      </Modal>
    );
  }

  function ProductModal({ product, prefill, onSaved, onClose }) {
    const editing = !!product;
    const blank = { id: '', name: '', sku: '', category: A_CATEGORIES[0], brand: '', regularPrice: '', salePrice: '', description: '', specs: '', stock: '', image: '', tags: [], featured: false, home_bested: false, imported: false, import_fee: 0, payment_terms: 'Advance Payment', deposit_pct: 50, icon: A_CAT_ICON[A_CATEGORIES[0]] };
    const [f, setF] = React.useState(product ? { ...blank, ...product, regularPrice: product.regularPrice ?? '', salePrice: product.salePrice ?? '', stock: product.stock ?? '' } : { ...blank, ...(prefill || {}) });
    // Gallery: up to MAX_PHOTOS photos. The first one is the main image (kept in
    // `image` too, so every existing thumbnail on the storefront keeps working).
    const MAX_PHOTOS = 5;
    const [photos, setPhotos] = React.useState(() => {
      const arr = product && Array.isArray(product.images) ? product.images.filter(Boolean) : [];
      if (arr.length) return arr.slice(0, MAX_PHOTOS);
      if (!product && prefill && prefill.image) return [prefill.image];
      return product && product.image ? [product.image] : [];
    });
    const [photoUrl, setPhotoUrl] = React.useState('');
    const [busyPhotos, setBusyPhotos] = React.useState(false);
    const compressPhoto = (file) => new Promise((res, rej) => {
      const r = new FileReader();
      r.onerror = rej;
      r.onload = () => {
        if (/svg/i.test(file.type)) { res(r.result); return; }
        const img = new Image();
        img.onerror = rej;
        img.onload = () => {
          const k = Math.min(1, 1000 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          x.drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL('image/jpeg', 0.8));
        };
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
    const onPhotoFiles = async (e) => {
      const files = Array.from(e.target.files || []).filter((x) => x.type.startsWith('image'));
      e.target.value = '';
      if (!files.length) return;
      const room = MAX_PHOTOS - photos.length;
      if (room <= 0) { ToastStore.push(`A product can have up to ${MAX_PHOTOS} photos. Remove one first.`, { title: 'Gallery full', icon: 'doc', tone: 'warn' }); return; }
      if (files.length > room) ToastStore.push(`Only the first ${room} photo${room === 1 ? '' : 's'} were added — the gallery holds ${MAX_PHOTOS}.`, { title: 'Gallery limit', icon: 'doc', tone: 'warn' });
      setBusyPhotos(true);
      try {
        const out = [];
        for (const file of files.slice(0, room)) out.push(await compressPhoto(file));
        setPhotos((p) => [...p, ...out].slice(0, MAX_PHOTOS));
      } catch (err) {
        ToastStore.push('One of those files could not be read.', { title: 'Upload failed', icon: 'minus', tone: 'error' });
      }
      setBusyPhotos(false);
    };
    const addPhotoUrl = () => {
      const v = photoUrl.trim();
      if (!v) return;
      if (photos.length >= MAX_PHOTOS) { ToastStore.push(`A product can have up to ${MAX_PHOTOS} photos.`, { title: 'Gallery full', icon: 'doc', tone: 'warn' }); return; }
      setPhotos((p) => [...p, v]); setPhotoUrl('');
    };
    const removePhoto = (i) => setPhotos((p) => p.filter((_, j) => j !== i));
    const makeMain = (i) => setPhotos((p) => [p[i], ...p.filter((_, j) => j !== i)]);
    const [customTag, setCustomTag] = React.useState('');
    const [touched, setTouched] = React.useState(false);
    const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
    const toggleTag = (t) => setF((s) => ({ ...s, tags: s.tags.includes(t) ? s.tags.filter((x) => x !== t) : [...s.tags, t] }));
    const addCustom = () => { const t = customTag.trim(); if (t && !f.tags.includes(t)) setF((s) => ({ ...s, tags: [...s.tags, t] })); setCustomTag(''); };
    const onImageFile = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 1024 * 1024) {
        ToastStore.push('Image is larger than 1MB — choose a smaller file or paste a URL instead.', { title: 'Image too large', icon: 'doc', tone: 'error' });
        e.target.value = ''; return;
      }
      const reader = new FileReader();
      reader.onload = () => setF((s) => ({ ...s, image: reader.result }));
      reader.readAsDataURL(file);
      e.target.value = '';
    };
    const uploaded = typeof f.image === 'string' && f.image.startsWith('data:');

    // v30: price is optional — no price shows "Price on request" on the website.
    const valid = f.name.trim() && (f.regularPrice === '' || Number(f.regularPrice) >= 0) && f.stock !== '';
    const save = () => {
      setTouched(true);
      if (!valid) { ToastStore.push('Add a name and stock quantity.', { title: 'Check the form', icon: 'doc', tone: 'error' }); return; }
      // v35: block adding (or renaming into) a product that is already in the catalogue.
      const dup = window.A_findDuplicateProduct && window.A_findDuplicateProduct({ name: f.name.trim(), brand: f.brand.trim(), sku: f.sku.trim() }, f.id || '__new__');
      if (dup) {
        const sameSku = f.sku.trim() && String(dup.sku || '').toLowerCase().replace(/\s+/g, '') === f.sku.trim().toLowerCase().replace(/\s+/g, '');
        ToastStore.push(`${sameSku ? 'SKU ' + dup.sku + ' is already used by' : 'This product is already listed as'} “${dup.name}”${sameSku ? '' : ' (SKU ' + dup.sku + ')'}. Open that product and edit it instead.`, { title: 'Already in the catalogue', icon: 'minus', tone: 'error' });
        return;
      }
      const sku = f.sku.trim() || (f.brand.trim().slice(0, 3).toUpperCase() || 'PPS') + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
      const prod = {
        ...f, images: photos.slice(0, MAX_PHOTOS), image: photos[0] || '',
        id: f.id || A_uid('p'), sku, name: f.name.trim(), brand: f.brand.trim(),
        regularPrice: Number(f.regularPrice) || 0, salePrice: f.salePrice === '' ? null : Number(f.salePrice),
        stock: Number(f.stock), icon: f.icon || A_CAT_ICON[f.category] || 'box',
        home_bested: !!f.home_bested, imported: !!f.imported, import_fee: f.imported ? (Number(f.import_fee) || 0) : 0,
        payment_terms: f.payment_terms || 'Advance Payment',
        deposit_pct: f.payment_terms === 'Deposit Payment' ? Math.min(100, Math.max(1, Number(f.deposit_pct) || 50)) : null,
        rating: f.rating || 4.5, reviews: f.reviews || 0,
      };
      DataStore.saveProduct(prod);
      if (onSaved) onSaved(prod);
      onClose();
      ToastStore.push(`${prod.name} ${editing ? 'updated' : 'added'} — live on the storefront.`, { title: editing ? 'Product saved' : 'Product added', icon: 'check', tone: 'ok' });
    };

    const allTags = [...A_TAG_OPTIONS, ...f.tags.filter((t) => !A_TAG_OPTIONS.includes(t))];
    const err = (cond) => (touched && cond ? { borderColor: T.red } : null);

    return (
      <Modal title={editing ? 'Edit Product' : 'Add Product'} sub={editing ? product.sku : 'New catalogue item — saved to pps_products'} width={720} onClose={onClose}
        footer={<React.Fragment>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" onClick={save}>{editing ? 'Save changes' : 'Add product'}</Button>
        </React.Fragment>}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Field label="Product name" full><Input value={f.name} onChange={set('name')} placeholder="Tmax XT 3-Pole MCCB 63A" style={err(!f.name.trim())} /></Field>
          <Field label="SKU" hint="auto-generates if blank"><Input value={f.sku} onChange={set('sku')} placeholder="ABB-XT1S160-63" /></Field>
          <Field label="Brand"><Input value={f.brand} onChange={set('brand')} placeholder="ABB" /></Field>
          <Field label="Category"><Select value={f.category} onChange={(v) => setF((s) => ({ ...s, category: v, icon: A_CAT_ICON[v] || s.icon }))} options={A_CATEGORIES} /></Field>
          <Field label="Stock quantity"><Input type="number" min="0" value={f.stock} onChange={set('stock')} placeholder="24" style={err(f.stock === '')} /></Field>
          <Field label="Regular price (UGX)" hint="leave empty for Price on request"><Input type="number" min="0" value={f.regularPrice} onChange={set('regularPrice')} placeholder="Price on request" /></Field>
          <Field label="Sale price (UGX)" hint="optional"><Input type="number" min="0" value={f.salePrice} onChange={set('salePrice')} placeholder="486000" /></Field>
          <Field label="Description" full><Textarea rows={2} value={f.description} onChange={set('description')} placeholder="Short marketing description shown on the product page." /></Field>
          <Field label="Specifications" hint="one key: value per line" full><Textarea rows={3} value={f.specs} onChange={set('specs')} placeholder={'Rating: 63A\nPoles: 3P\nBreaking: 36kA'} /></Field>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={window.A_lbl}>Product photos<span style={{ color: T.sub, fontWeight: 600 }}> · up to {MAX_PHOTOS} · the first is the main image on the storefront &amp; table</span></label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
              {Array.from({ length: MAX_PHOTOS }).map((_, i) => {
                const src = photos[i];
                if (!src) {
                  return (
                    <label key={'e' + i} style={{ aspectRatio: '1 / 1', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, border: `1.5px dashed ${T.line}`, borderRadius: 12, background: T.surface, cursor: i === photos.length ? 'pointer' : 'default', color: T.faint, fontSize: 11.5, fontWeight: 800, textAlign: 'center', padding: 6 }}>
                      {i === photos.length ? <React.Fragment><Icon name="plus" size={18} color={T.blue} stroke={2.4} /><span style={{ color: T.sub }}>{busyPhotos ? 'Adding…' : 'Add photo'}</span>
                        <input type="file" multiple accept=".jpg,.jpeg,.png,.gif,.webp,.svg,image/*" onChange={onPhotoFiles} style={{ display: 'none' }} /></React.Fragment> : <span>{i + 1}</span>}
                    </label>
                  );
                }
                return (
                  <div key={i + src.slice(-24)} style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 12, overflow: 'hidden', border: `1.5px solid ${i === 0 ? T.blue : T.line}`, background: '#fff' }}>
                    <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
                    {i === 0
                      ? <span style={{ position: 'absolute', left: 6, top: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', color: '#fff', background: T.blue, padding: '3px 7px', borderRadius: 999 }}>Main</span>
                      : <button onClick={() => makeMain(i)} title="Make this the main photo" style={{ position: 'absolute', left: 6, top: 6, fontSize: 9.5, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', color: T.ink, background: 'rgba(255,255,255,.92)', border: `1px solid ${T.line}`, padding: '3px 7px', borderRadius: 999, cursor: 'pointer', fontFamily: F }}>Set main</button>}
                    <button onClick={() => removePhoto(i)} title="Remove photo" aria-label="Remove photo" style={{ position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 999, border: 'none', background: 'rgba(11,26,51,.78)', color: '#fff', fontSize: 14, lineHeight: '24px', fontWeight: 800, cursor: 'pointer', padding: 0, fontFamily: F }}>×</button>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPhotoUrl(); } }} placeholder="…or paste an image URL" style={{ flex: 1 }} disabled={photos.length >= MAX_PHOTOS} />
              <Button variant="ghost" icon="plus" onClick={addPhotoUrl}>Add URL</Button>
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: T.faint, marginTop: 6 }}>{photos.length}/{MAX_PHOTOS} photos · uploads are resized automatically · pick several files at once</div>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={window.A_lbl}>Tags</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              {allTags.map((t) => {
                const on = f.tags.includes(t);
                return <button key={t} onClick={() => toggleTag(t)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: `1.5px solid ${on ? T.blue : T.line}`, background: on ? T.blueWash : '#fff', color: on ? T.blueDk : T.sub, cursor: 'pointer', fontFamily: F, padding: '7px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 800 }}>
                  {on && <Icon name="check" size={13} color={T.blueDk} stroke={2.6} />}{t}</button>;
              })}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Input value={customTag} onChange={(e) => setCustomTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} placeholder="Add a custom tag…" style={{ flex: 1 }} />
              <Button variant="ghost" icon="plus" onClick={addCustom}>Add tag</Button>
            </div>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={window.A_lbl}>Availability &amp; sourcing</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label onClick={() => setF((s) => ({ ...s, home_bested: !s.home_bested }))} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '12px 14px', border: `1.5px solid ${f.home_bested ? T.blue : T.line}`, borderRadius: 12, cursor: 'pointer', background: f.home_bested ? T.blueWash : '#fff' }}>
                <span style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${f.home_bested ? T.blue : T.line}`, background: f.home_bested ? T.blue : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{f.home_bested && <Icon name="check" size={14} color="#fff" stroke={3} />}</span>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>Home Bested</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>Locally available · adds transport fee</div>
                </div>
              </label>
              <label onClick={() => setF((s) => ({ ...s, imported: !s.imported }))} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '12px 14px', border: `1.5px solid ${f.imported ? T.blue : T.line}`, borderRadius: 12, cursor: 'pointer', background: f.imported ? T.blueWash : '#fff' }}>
                <span style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${f.imported ? T.blue : T.line}`, background: f.imported ? T.blue : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{f.imported && <Icon name="check" size={14} color="#fff" stroke={3} />}</span>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>Imported</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>Charges a per-unit importation fee</div>
                </div>
              </label>
            </div>
          </div>

          {f.imported && (
            <Field label="Importation Fee (per unit · UGX)" hint="charged per unit at checkout" full>
              <Input type="number" min="0" value={f.import_fee} onChange={set('import_fee')} placeholder="500" />
            </Field>
          )}

          <div style={{ gridColumn: '1 / -1', background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>How customers pay</div>
            <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, lineHeight: 1.5, marginTop: 3 }}>On the website customers choose: pay at our store, pay on delivery, or advance payment before delivery. Items marked Imported or Customised can only be paid at the store or in advance.</div>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <label onClick={() => setF((s) => ({ ...s, featured: !s.featured }))} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '12px 14px', border: `1.5px solid ${f.featured ? T.blue : T.line}`, borderRadius: 12, cursor: 'pointer', background: f.featured ? T.blueWash : '#fff' }}>
              <span style={{ width: 22, height: 22, borderRadius: 6, border: `2px solid ${f.featured ? T.blue : T.line}`, background: f.featured ? T.blue : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{f.featured && <Icon name="check" size={14} color="#fff" stroke={3} />}</span>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>Customised product</div>
                <div style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>This product is made to order and will be delivered within 7 working days.</div>
              </div>
            </label>
          </div>
        </div>
      </Modal>
    );
  }

  function Products() {
    const d = useData();
    const auth = useAuth();
    const isAdmin = !!auth && auth.role === 'admin';
    const [q, setQ] = React.useState('');
    const [cat, setCat] = React.useState('All');
    const [editing, setEditing] = React.useState(null); // product | 'new' | null
    const [importing, setImporting] = React.useState(false);
    const [soonOpen, setSoonOpen] = React.useState(false);
    const [launching, setLaunching] = React.useState(null);

    const list = d.products.filter((p) => {
      if (cat !== 'All' && p.category !== cat) return false;
      if (q.trim()) { const s = (p.name + ' ' + p.sku + ' ' + (p.brand || '') + ' ' + p.category).toLowerCase(); if (!s.includes(q.trim().toLowerCase())) return false; }
      return true;
    });

    const del = (p) => {
      if (!isAdmin) { ToastStore.push('Only admins can delete products.', { title: 'Access denied', icon: 'lock', tone: 'error' }); return; }
      ConfirmStore.open({
      title: 'Delete product', danger: true, confirmLabel: 'Delete', sub: p.sku,
      body: `Remove “${p.name}” from the catalogue? This updates the storefront immediately and cannot be undone.`,
      onConfirm: () => { DataStore.deleteProduct(p.id); ToastStore.push(`${p.name} removed from the catalogue.`, { title: 'Product deleted', icon: 'check', tone: 'warn' }); },
      });
    };

    // v38: find products with no usable photo — no image at all, a blank/placeholder
    // value, or a photo link that no longer loads — and remove them in one go.
    const [scanning, setScanning] = React.useState(false);
    const photoUrls = (p) => [p.image].concat(Array.isArray(p.images) ? p.images : []).map((u) => String(u || '').trim())
      .filter((u) => /^data:image\//.test(u) || /^\/api\/img\/[a-z0-9_]+$/i.test(u) || /^https?:\/\/[^\s/]+\.[^\s]+\/.+/.test(u));
    const loads = (u) => new Promise((res) => { if (/^data:image\//.test(u)) return res(true); const im = new Image(); const t = setTimeout(() => res(false), 15000); im.onload = () => { clearTimeout(t); res(im.naturalWidth > 0); }; im.onerror = () => { clearTimeout(t); res(false); }; im.src = u; });
    const removeNoPhoto = async () => {
      if (!isAdmin) { ToastStore.push('Only admins can delete products.', { title: 'Access denied', icon: 'lock', tone: 'error' }); return; }
      setScanning(true);
      const all = DataStore.get().products, none = [];
      for (let i = 0; i < all.length; i += 12) {
        const chunk = all.slice(i, i + 12);
        const ok = await Promise.all(chunk.map(async (p) => { const us = photoUrls(p); for (const u of us) { if (await loads(u)) return true; } return false; }));
        chunk.forEach((p, j) => { if (!ok[j]) none.push(p); });
      }
      setScanning(false);
      if (!none.length) { ToastStore.push('Every product has a working photo.', { title: 'Nothing to remove', icon: 'check', tone: 'ok' }); return; }
      const names = none.slice(0, 12).map((p) => '• ' + p.name + (p.sku ? ' (' + p.sku + ')' : '')).join('\n') + (none.length > 12 ? `\n…and ${none.length - 12} more` : '');
      ConfirmStore.open({
        title: `Delete ${none.length} product${none.length === 1 ? '' : 's'} without photos?`, danger: true, confirmLabel: `Delete ${none.length}`,
        sub: 'A backup file downloads first',
        body: <div><div style={{ marginBottom: 10 }}>These have no photo, or their photo link no longer loads. They will be removed from the catalogue and the website. A backup file (JSON) of them downloads first, so you can re-add any by mistake.</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 12.5, maxHeight: 220, overflowY: 'auto', background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: '8px 10px' }}>{names}</div></div>,
        onConfirm: () => {
          try {
            const blob = new Blob([JSON.stringify(none, null, 1)], { type: 'application/json' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kavo-removed-products-no-photo-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          } catch (e) {}
          DataStore.deleteProducts(none.map((p) => p.id));
          ToastStore.push(`${none.length} product${none.length === 1 ? '' : 's'} without photos removed. Backup file downloaded.`, { title: 'Products deleted', icon: 'check', tone: 'warn' });
        },
      });
    };

    const columns = [
      { label: 'Product' }, { label: 'SKU' }, { label: 'Category' },
      { label: 'Price', align: 'right' }, { label: 'Stock', align: 'center' }, { label: 'Home Bested', align: 'center' }, { label: 'Imported', align: 'center' }, { label: 'Pay on delivery' }, { label: 'Tags' }, { label: '', align: 'right', width: 96 },
    ];

    return (
      <div>
        <PageHead title="Products" sub={`${d.products.length} items · single source of truth for the storefront catalogue`}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <Button icon="plus" onClick={() => setEditing('new')}>Add product</Button>
            <Button variant="ghost" icon="clock" onClick={() => setSoonOpen(true)}>Coming soon</Button>
            <Button variant="ghost" icon="download" onClick={() => setImporting(true)}>Bulk import</Button>
            {isAdmin && <Button variant="ghost" icon="minus" onClick={scanning ? undefined : removeNoPhoto}>{scanning ? 'Checking photos…' : 'Remove products without photos'}</Button>}
          </div>
        </PageHead>

        <Card pad={14} style={{ marginBottom: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <Search value={q} onChange={setQ} placeholder="Search name, SKU or brand…" width={320} />
          <Select value={cat} onChange={setCat} options={['All', ...A_CATEGORIES]} width={210} />
          <div style={{ flex: 1 }} />
          <div style={{ fontSize: 13, fontWeight: 700, color: T.sub }}>{list.length} shown</div>
        </Card>

        {list.length === 0 ? <Card><Empty icon="box" title="No products match" sub="Try another search or category." /></Card> : (
          <div className="pp-prod-wide">
          <style>{`
            .pp-prod-wide td, .pp-prod-wide th { padding-left: 10px !important; padding-right: 10px !important; }
            .pp-prod-wide tr > td:last-child, .pp-prod-wide tr > th:last-child { position: sticky; right: 0; z-index: 1; background: #fff; box-shadow: -6px 0 8px -6px rgba(11,26,51,.18); }
            .pp-prod-wide thead tr > th:last-child { background: ${T.surface}; }
            @media (min-width: 1600px) {
              .pp-prod-wide { width: calc(100vw - 248px - 72px); position: relative; left: 50%; transform: translateX(-50%); }
            }
          `}</style>
          <Table columns={columns}>
            {list.map((p, i) => {
              const sale = p.salePrice && p.salePrice < p.regularPrice;
              return (
                <Row key={p.id} i={i}>
                  <Td>
                    {/* Double-click the photo or name to open this product's edit window. */}
                    <div onDoubleClick={() => setEditing(p)} title="Double-click to edit"
                      style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', userSelect: 'none' }}>
                      <div style={{ borderRadius: 10, transition: 'box-shadow .15s' }}
                        onMouseEnter={(e) => { e.currentTarget.style.boxShadow = `0 0 0 2px ${T.blue}`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'none'; }}>
                        <Thumb p={p} size={44} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink, display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                          {p.featured && <Icon name="star" size={14} color={T.amber} fill={T.amber} />}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: T.sub }}>{p.brand}</div>
                      </div>
                    </div>
                  </Td>
                  <Td><span style={{ fontSize: 12, fontWeight: 700, color: T.sub, fontVariantNumeric: 'tabular-nums' }}>{p.sku}</span></Td>
                  <Td><span style={{ fontSize: 12.5, fontWeight: 700, color: T.ink }}>{p.category}</span></Td>
                  <Td align="right">
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{A_priceOf(p) > 0 ? A_money(A_priceOf(p)) : <span style={{ color: T.amberInk }}>On request</span>}</div>
                    {sale && <div style={{ fontSize: 11.5, fontWeight: 600, color: T.sub, textDecoration: 'line-through', fontVariantNumeric: 'tabular-nums' }}>{A_money(p.regularPrice)}</div>}
                  </Td>
                  <Td align="center">
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: p.stock < 5 ? T.red : T.ink, background: p.stock < 5 ? T.redWash : 'transparent', padding: p.stock < 5 ? '3px 9px' : 0, borderRadius: 999, fontVariantNumeric: 'tabular-nums' }}>{p.stock}</span>
                  </Td>
                  <Td align="center">
                    <span style={{ fontSize: 15, lineHeight: 1 }} title={p.home_bested ? 'Home Bested' : 'Not local'}>{p.home_bested ? '✅' : '❌'}</span>
                  </Td>
                  <Td align="center">
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                      <span style={{ fontSize: 15, lineHeight: 1 }} title={p.imported ? 'Imported' : 'Not imported'}>{p.imported ? '✅' : '❌'}</span>
                      {p.imported && (Number(p.import_fee) || 0) > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: T.sub, fontVariantNumeric: 'tabular-nums' }}>{A_money(p.import_fee)}</span>}
                    </div>
                  </Td>
                  <Td>
                    {(p.imported || p.featured)
                      ? <span style={{ fontSize: 11.5, fontWeight: 800, color: T.amberInk, background: '#FFF3DC', padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>No · store or advance</span>
                      : <span style={{ fontSize: 11.5, fontWeight: 800, color: T.green, background: T.greenWash, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap' }}>Yes</span>}
                  </Td>
                  <Td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, maxWidth: 180 }}>
                      {p.tags && p.tags.length ? p.tags.slice(0, 3).map((t) => <TagChip key={t} tag={t} />) : <span style={{ fontSize: 12, color: T.faint }}>—</span>}
                    </div>
                  </Td>
                  <Td align="right">
                    <div style={{ display: 'inline-flex', gap: 7 }}>
                      <IconBtn icon="doc" tone="blue" title="Edit" onClick={() => setEditing(p)} />
                      {isAdmin && <IconBtn icon="minus" tone="danger" title="Delete" onClick={() => del(p)} />}
                    </div>
                  </Td>
                </Row>
              );
            })}
          </Table>
          </div>
        )}

        {importing && window.AdminBulkImportModal && <window.AdminBulkImportModal onClose={() => setImporting(false)} />}
        {editing && <ProductModal product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
        {soonOpen && !launching && <ComingSoonModal onClose={() => setSoonOpen(false)} onLaunch={(it) => setLaunching(it)} />}
        {launching && <ProductModal product={null} prefill={{ name: launching.name, description: launching.line || '', image: launching.image, tags: ['New Arrival'] }}
          onSaved={() => window.ComingSoon.remove(launching.id)} onClose={() => setLaunching(null)} />}
      </div>
    );
  }

  Object.assign(window, { AdminProducts: Products });
})();
