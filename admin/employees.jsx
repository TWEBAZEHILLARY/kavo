// employees.jsx — Employee Management (admin-only): add / edit / suspend /
// delete staff accounts, change any setting (name, username, email, phone,
// title, role, password, permissions), sign people out everywhere, and see who
// is online. Backed by UserStore (pps_users), which syncs to the server so
// employees can sign in on any device (v26 server sign-in).
(function () {
  const { Icon } = window;
  const T = window.ADMIN_T, F = window.ADMIN_F;
  const { Card, PageHead, Button, IconBtn, Search, Select, Table, Td, Row, Empty, Pill,
    Field, Input, Modal, ConfirmStore, ToastStore, UserStore, useUsers, useAuth,
    A_MODULES } = window;

  // Permissions an employee can be granted. "Employees" is admin-only.
  const staffModules = () => A_MODULES.filter((m) => m !== 'Employees');
  const SUPER_ID = 'u_admin';
  const noOnline = () => ({ data: null, err: null });
  const useOnlineSafe = window.KG_useOnline || noOnline;
  const ago = window.KG_ago || ((t) => (t ? new Date(t).toLocaleString() : '—'));
  const genPassword = () => {
    const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', s = '!@#$%';
    const r = (n) => { const b = new Uint32Array(n); crypto.getRandomValues(b); return Array.from(b); };
    return r(9).map((x) => a[x % a.length]).join('') + s[r(1)[0] % s.length] + (r(1)[0] % 90 + 10);
  };

  const Avatar = ({ u, size = 38, online }) => {
    const initials = ((u.firstName || '?').charAt(0) + (u.lastName || '').charAt(0)).toUpperCase();
    const bg = u.role === 'admin' ? T.amber : (u.isActive !== false ? T.blue : T.sub);
    const fg = u.role === 'admin' ? T.amberInk : '#fff';
    return (
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <div style={{ width: size, height: size, borderRadius: 999, background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.38, fontWeight: 800 }}>{initials || '?'}</div>
        {online && <span title="Online now" style={{ position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: 999, background: T.green, border: '2px solid #fff' }} />}
      </div>
    );
  };

  // Is this device allowed to save to the cloud? (otherwise new employees
  // exist only on this computer and cannot sign in anywhere else)
  function useCloudAccess() {
    const [s, set] = React.useState({ checked: false, admin: true, role: null });
    React.useEffect(() => {
      if (location.protocol === 'file:') return;
      const h = window.KG_apiHeaders ? window.KG_apiHeaders() : {};
      fetch('/api/health', { cache: 'no-store', headers: h }).then((r) => r.json())
        .then((d) => set({ checked: true, admin: !d.locked || !!d.admin, role: d.role || null })).catch(() => set({ checked: true, admin: true, role: null }));
    }, []);
    return s;
  }

  // ── Permission checklist control ─────────────────────────────────────────
  function PermGrid({ value, onToggle, onAll, disabled }) {
    const mods = staffModules();
    return (
      <div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <Button size="sm" variant="ghost" onClick={() => onAll(mods)}>Select all</Button>
          <Button size="sm" variant="ghost" onClick={() => onAll([])}>Clear</Button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 9 }}>
          {mods.map((m) => {
            const on = value.includes(m);
            return (
              <button key={m} type="button" disabled={disabled} onClick={() => onToggle(m)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, border: `1.5px solid ${on ? T.blue : T.line}`, background: on ? T.blueWash : '#fff', borderRadius: 11, padding: '10px 12px', cursor: disabled ? 'default' : 'pointer', fontFamily: F, textAlign: 'left', opacity: disabled ? 0.6 : 1 }}>
                <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, border: `2px solid ${on ? T.blue : T.line}`, background: on ? T.blue : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <Icon name="check" size={13} color="#fff" stroke={3} />}
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 800, color: on ? T.blueDk : T.ink }}>{m}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const Toggle = ({ on, onClick, disabled }) => (
    <button type="button" disabled={disabled} onClick={onClick} style={{ width: 52, height: 30, borderRadius: 999, border: 'none', cursor: disabled ? 'default' : 'pointer', background: on ? T.green : T.line, position: 'relative', flexShrink: 0, opacity: disabled ? 0.5 : 1 }}>
      <span style={{ position: 'absolute', top: 3, left: on ? 25 : 3, width: 24, height: 24, borderRadius: 999, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transition: 'left .15s' }} />
    </button>
  );
  const Box = ({ title, sub, children }) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '13px 15px', border: `1px solid ${T.line}`, borderRadius: 12 }}>
      <div><div style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>{title}</div>{sub && <div style={{ fontSize: 12, fontWeight: 600, color: T.sub, marginTop: 2 }}>{sub}</div>}</div>{children}
    </div>
  );
  const Section = ({ children }) => <div style={{ fontSize: 12, fontWeight: 800, color: T.sub, textTransform: 'uppercase', letterSpacing: 0.6, margin: '20px 0 10px' }}>{children}</div>;

  // ── Add / Edit employee ──────────────────────────────────────────────────
  function EmployeeModal({ employee, onClose, me, seen }) {
    const isNew = !employee;
    const isSuper = employee && employee.id === SUPER_ID;
    const isMe = employee && me && employee.id === me.userId;
    const [f, setF] = React.useState(() => employee
      ? { ...employee, permissions: (employee.permissions || []).slice(), email: employee.email || '', phone: employee.phone || '', isActive: employee.isActive !== false }
      : { firstName: '', lastName: '', username: '', password: genPassword(), email: '', phone: '', jobTitle: '', role: 'staff', permissions: ['Products', 'Orders', 'Inquiries', 'Notifications'], isActive: true });
    const [newPw, setNewPw] = React.useState('');
    const [err, setErr] = React.useState('');
    const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
    const togglePerm = (m) => setF((s) => ({ ...s, permissions: s.permissions.includes(m) ? s.permissions.filter((x) => x !== m) : [...s.permissions, m] }));
    const adminRole = f.role === 'admin';
    const copy = (t) => { try { navigator.clipboard.writeText(t); ToastStore.push('Copied to clipboard.', { title: 'Copied', icon: 'check', tone: 'ok' }); } catch (e) {} };

    const save = (extra) => {
      const first = String(f.firstName || '').trim(), last = String(f.lastName || '').trim(), uname = String(f.username || '').trim().toLowerCase();
      if (!first || !last) return setErr('First and last name are required.');
      if (!/^[a-z0-9._-]{3,30}$/.test(uname)) return setErr('Username: 3–30 letters, numbers, dots, dashes or underscores, no spaces.');
      if (UserStore.usernameTaken(uname, f.id)) return setErr('That username is already taken.');
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr('Enter a valid email address (or leave it empty).');
      const pw = isNew ? String(f.password || '') : newPw;
      if (isNew && pw.length < 6) return setErr('Set a password of at least 6 characters.');
      if (!isNew && pw && pw.length < 6) return setErr('The new password must be at least 6 characters.');
      if ((isSuper || isMe) && (!f.isActive || f.role !== 'admin')) return setErr('You cannot suspend or remove admin rights from this account.');
      const payload = { ...f, firstName: first, lastName: last, username: uname, email: f.email.trim(), phone: String(f.phone || '').trim(),
        jobTitle: String(f.jobTitle || '').trim() || (adminRole ? 'Administrator' : 'Staff'),
        permissions: adminRole ? A_MODULES.slice() : f.permissions, ...(extra || {}) };
      if (!isNew && pw) payload.password = pw;
      // Changing the password, suspending or changing the role ends their open sessions.
      if (!isNew && (pw || (employee.isActive !== false && !f.isActive) || employee.role !== f.role)) payload.sessionsRevokedAt = Date.now();
      delete payload._newPw;
      const rec = UserStore.save(payload);
      onClose();
      ToastStore.push(isNew ? `${rec.firstName} can now sign in at kavogrid.org/admin as “${rec.username}”.` : `${rec.firstName} ${rec.lastName} updated.`,
        { title: isNew ? 'Employee added' : 'Employee saved', icon: 'check', tone: 'ok' });
    };
    const signOutAll = () => ConfirmStore.open({ title: 'Sign out everywhere', sub: `${employee.firstName} ${employee.lastName}`, body: 'End this person’s sessions on every device? They will need to sign in again.', confirmLabel: 'Sign out everywhere',
      onConfirm: () => { UserStore.save({ ...employee, sessionsRevokedAt: Date.now() }); ToastStore.push('All sessions ended.', { title: 'Signed out', icon: 'lock', tone: 'ok' }); onClose(); } });

    return (
      <Modal title={isNew ? 'Add employee' : `${employee.firstName} ${employee.lastName}`} sub={isNew ? 'Create an account that works on any device' : (isSuper ? 'Main administrator account' : '@' + employee.username)} width={760} onClose={onClose}
        footer={<React.Fragment>
          {!isNew && !isSuper && !isMe && <Button variant="ghost" icon="lock" onClick={signOutAll}>Sign out everywhere</Button>}
          <div style={{ flex: 1 }} />
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="check" onClick={() => save()}>{isNew ? 'Add employee' : 'Save changes'}</Button>
        </React.Fragment>}>
        {err && <div style={{ display: 'flex', alignItems: 'center', gap: 9, background: T.redWash, border: `1px solid #F6C9CB`, color: T.red, borderRadius: 11, padding: '10px 13px', fontSize: 13, fontWeight: 700, marginBottom: 16 }}><Icon name="minus" size={15} color={T.red} stroke={2.6} />{err}</div>}

        {!isNew && seen && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', background: seen.online ? T.greenWash : T.surface, borderRadius: 12, marginBottom: 16, fontSize: 13, fontWeight: 700, color: seen.online ? T.green : T.sub }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, background: seen.online ? T.green : T.faint }} />
            {seen.online ? `Online now · ${seen.where}` : `Last seen ${seen.last ? ago(seen.last) : 'never'}${seen.where ? ' · ' + seen.where : ''}`}
            {seen.login && <span style={{ marginLeft: 'auto', color: T.faint }}>Last sign-in {ago(seen.login)}</span>}
          </div>
        )}

        <Section>Personal details</Section>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field label="First name"><Input value={f.firstName} onChange={set('firstName')} placeholder="e.g. Sarah" /></Field>
          <Field label="Last name"><Input value={f.lastName} onChange={set('lastName')} placeholder="e.g. Namuli" /></Field>
          <Field label="Email" hint="optional"><Input type="email" value={f.email} onChange={set('email')} placeholder="sarah@kavogrid.org" /></Field>
          <Field label="Phone" hint="optional"><Input value={f.phone} onChange={set('phone')} placeholder="+256 7xx xxx xxx" /></Field>
          <Field label="Job title"><Input value={f.jobTitle} onChange={set('jobTitle')} placeholder="e.g. Sales Officer" /></Field>
          <Field label="Role">
            <Select value={f.role} onChange={(v) => setF((s) => ({ ...s, role: v }))} options={[{ value: 'staff', label: 'Staff — chosen sections only' }, { value: 'admin', label: 'Administrator — full access' }]} />
          </Field>
        </div>

        <Section>Sign-in</Section>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field label="Username" hint="used to sign in"><Input value={f.username} onChange={set('username')} placeholder="sarah" disabled={isSuper} style={isSuper ? { background: T.surface, color: T.sub } : null} /></Field>
          {isNew
            ? <Field label="Password" hint="share it privately">
                <div style={{ display: 'flex', gap: 8 }}><Input type="text" value={f.password} onChange={set('password')} />
                  <Button variant="ghost" size="sm" onClick={() => setF((s) => ({ ...s, password: genPassword() }))}>New</Button>
                  <Button variant="ghost" size="sm" onClick={() => copy(f.password)}>Copy</Button></div></Field>
            : <Field label="Reset password" hint="leave blank to keep current">
                <div style={{ display: 'flex', gap: 8 }}><Input type="text" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="••••••••" />
                  <Button variant="ghost" size="sm" onClick={() => setNewPw(genPassword())}>Generate</Button>
                  {newPw && <Button variant="ghost" size="sm" onClick={() => copy(newPw)}>Copy</Button>}</div></Field>}
        </div>

        <Section>Module access</Section>
        {adminRole
          ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '13px 15px', background: '#FFF3DC', borderRadius: 12, color: T.amberInk, fontWeight: 800, fontSize: 13.5 }}><Icon name="shield" size={18} color={T.amberInk} stroke={2} />Administrators have full access to every section, including Employees and Settings.</div>
          : <PermGrid value={f.permissions} onToggle={togglePerm} onAll={(l) => setF((s) => ({ ...s, permissions: l.slice() }))} />}

        <Section>Account</Section>
        <div style={{ display: 'grid', gap: 10 }}>
          <Box title="Account active" sub={f.isActive ? 'Can sign in.' : 'Suspended — cannot sign in, and is signed out on every device.'}>
            <Toggle on={f.isActive} disabled={isSuper || isMe} onClick={() => setF((s) => ({ ...s, isActive: !s.isActive }))} /></Box>
        </div>
      </Modal>
    );
  }

  // ── Employees list ───────────────────────────────────────────────────────
  function Employees() {
    const users = useUsers();
    const auth = useAuth();
    const online = useOnlineSafe();
    const cloud = useCloudAccess();
    const [q, setQ] = React.useState('');
    const [st, setSt] = React.useState('All');
    const [editing, setEditing] = React.useState(null);
    const [creating, setCreating] = React.useState(false);

    if (!auth || auth.role !== 'admin') return <Card><Empty icon="lock" title="Admins only" sub="Employee management is restricted to administrators." /></Card>;

    const data = online.data;
    const now = data ? data.now : Date.now();
    const seenOf = (u) => {
      if (!data) return null;
      const live = (data.online || []).filter((x) => x.kind === 'staff' && x.user_id === u.id);
      const s = (data.staff || []).find((x) => x.user_id === u.id);
      const where = (x) => [x && x.path ? (x.path.replace(/^\/admin\/?/, '') || 'Admin') : '', x && [x.city, x.country].filter(Boolean).join(', '), x && x.device].filter(Boolean).join(' · ');
      return { online: live.length > 0, where: live.length ? where(live[0]) : (s ? where(s) : ''), last: s && s.last_at, login: s && s.last_login };
    };
    const onlineCount = users.filter((u) => { const s = seenOf(u); return s && s.online; }).length;
    const term = q.trim().toLowerCase();
    const list = users.filter((u) => (!term || [u.firstName, u.lastName, u.username, u.jobTitle, u.email, u.phone].join(' ').toLowerCase().includes(term))
      && (st === 'All' || (st === 'Online' ? (seenOf(u) || {}).online : st === 'Active' ? u.isActive !== false : u.isActive === false)));
    const staffCount = users.filter((u) => u.role !== 'admin').length;
    const adminCount = users.length - staffCount;

    const del = (u) => ConfirmStore.open({ title: 'Delete employee', sub: `${u.firstName} ${u.lastName}`, body: `Permanently remove this account? ${u.firstName} will be signed out everywhere and can no longer sign in. This cannot be undone.`, confirmLabel: 'Delete', danger: true,
      onConfirm: () => { UserStore.remove(u.id); ToastStore.push(`${u.firstName} ${u.lastName} removed.`, { title: 'Employee deleted', icon: 'minus', tone: 'warn' }); } });
    const toggleActive = (u) => {
      if (u.id === SUPER_ID || u.id === auth.userId) return;
      const on = u.isActive === false;
      UserStore.save({ ...u, isActive: on, ...(on ? {} : { sessionsRevokedAt: Date.now() }) });
      ToastStore.push(`${u.firstName} ${on ? 'can sign in again' : 'is suspended and signed out'}.`, { title: on ? 'Account activated' : 'Account suspended', icon: on ? 'check' : 'lock', tone: on ? 'ok' : 'warn' });
    };

    const cols = [{ label: 'Name' }, { label: 'Username' }, { label: 'Role / title' }, { label: 'Access' }, { label: 'Activity' }, { label: 'Status', align: 'center' }, { label: '', align: 'right', width: 130 }];
    return (
      <div>
        <PageHead title="Employees" sub={`${staffCount} staff · ${adminCount} administrator${adminCount === 1 ? '' : 's'} · ${onlineCount} online now`}>
          <Button icon="plus" onClick={() => setCreating(true)}>Add employee</Button>
        </PageHead>
        {cloud.checked && !cloud.admin && (
          <Card style={{ marginBottom: 16, background: T.redWash, borderColor: '#F6C9CB' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: T.red }}>This device is not connected to the server</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, marginTop: 4, lineHeight: 1.55 }}>Employees you add or change here stay on this computer only, so they cannot sign in anywhere else. Sign out and sign in again, or enter the admin password in <b>Settings › Cloud sync</b>, then make the change again.</div>
          </Card>
        )}
        <Card pad={14} style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <Search value={q} onChange={setQ} placeholder="Search name, username, email…" width={320} />
            <Select value={st} onChange={setSt} options={['All', 'Online', 'Active', 'Suspended']} width={150} />
          </div>
        </Card>
        {list.length === 0 ? <Card><Empty icon="user" title="No employees match" /></Card> : (
          <Table columns={cols}>
            {list.map((u, i) => {
              const isAdmin = u.role === 'admin';
              const perms = isAdmin ? 'All sections' : (u.permissions || []).join(', ') || '—';
              const s = seenOf(u);
              const locked = u.id === SUPER_ID || u.id === auth.userId;
              return (
                <Row key={u.id} i={i} onClick={() => setEditing(u)}>
                  <Td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Avatar u={u} online={s && s.online} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span style={{ fontSize: 13.5, fontWeight: 800, color: T.ink }}>{u.firstName} {u.lastName}</span>
                          {isAdmin && <span style={{ fontSize: 10, fontWeight: 800, color: T.amberInk, background: '#FFF3DC', padding: '2px 7px', borderRadius: 999, letterSpacing: 0.3 }}>ADMIN</span>}
                          {u.id === auth.userId && <span style={{ fontSize: 10, fontWeight: 800, color: T.blueDk, background: T.blueWash, padding: '2px 7px', borderRadius: 999 }}>YOU</span>}
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>{u.email || u.phone || '—'}</div>
                      </div>
                    </div>
                  </Td>
                  <Td><span style={{ fontSize: 12.5, fontWeight: 700, color: T.ink }}>@{u.username}</span></Td>
                  <Td><span style={{ fontSize: 12.5, fontWeight: 600, color: T.sub }}>{u.jobTitle || (isAdmin ? 'Administrator' : 'Staff')}</span></Td>
                  <Td><span style={{ fontSize: 12, color: T.sub, display: 'inline-block', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={perms}>{perms}</span></Td>
                  <Td>{!s ? <span style={{ fontSize: 12, color: T.faint }}>—</span>
                    : s.online ? <span style={{ fontSize: 12.5, fontWeight: 800, color: T.green }}>● Online now</span>
                    : <span style={{ fontSize: 12, fontWeight: 600, color: T.sub }}>{s.last ? 'Seen ' + ago(s.last, now) : 'Never signed in'}</span>}</Td>
                  <Td align="center"><Pill status={u.isActive !== false ? 'Active' : 'Suspended'} small /></Td>
                  <Td align="right">
                    <div style={{ display: 'inline-flex', gap: 7 }} onClick={(e) => e.stopPropagation()}>
                      <IconBtn icon="doc" tone="blue" title="Edit" onClick={() => setEditing(u)} />
                      {!locked && <IconBtn icon="lock" tone="ink" title={u.isActive !== false ? 'Suspend' : 'Activate'} onClick={() => toggleActive(u)} />}
                      {!locked && <IconBtn icon="minus" tone="danger" title="Delete" onClick={() => del(u)} />}
                    </div>
                  </Td>
                </Row>
              );
            })}
          </Table>
        )}
        <div style={{ fontSize: 12, fontWeight: 600, color: T.faint, marginTop: 12, lineHeight: 1.6 }}>
          Employees sign in at <b>kavogrid.org/admin</b> with their username and password on any computer or phone. Changing someone’s password, role or status signs them out everywhere.
        </div>
        {creating && <EmployeeModal me={auth} onClose={() => setCreating(false)} />}
        {editing && <EmployeeModal me={auth} employee={editing} seen={seenOf(editing)} onClose={() => setEditing(null)} />}
      </div>
    );
  }

  window.AdminEmployees = Employees;
})();
