import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import admin from '../../api/admin'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import useAsync from '../../components/common/useAsync'
import { apiError, Async, Badge, fmt, Notice, PageHeader, Pager, SearchBox, Select, Table } from './ui'

export function UsersList() {
  const nav = useNavigate()
  const [create, setCreate] = useState(false)
  const [f, setF] = useState({ q: '', role: '', status: '', date_from: '', date_to: '', page: 1 })
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v, page: k === 'page' ? v : 1 }))
  const st = useAsync(() => admin.users(f), [JSON.stringify(f)])
  return (
    <div>
      <PageHeader title="User Management" hint="Roles, access and account lifecycle.">
        <button className="btn-primary" onClick={() => setCreate(true)}>Create user</button>
      </PageHeader>
      {create && <CreateUser onClose={() => setCreate(false)} onDone={(u) => { setCreate(false); nav(`/admin/users/${u.id}`) }} />}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={f.q} onChange={set('q')} placeholder="Search name, email or company" />
        <Select label="All roles" value={f.role} onChange={set('role')} options={[['admin', 'Admin'], ['data_architect', 'Data Architect'], ['data_analyst', 'Data Analyst']]} />
        <Select label="All statuses" value={f.status} onChange={set('status')} options={['active', 'deactivated']} />
        <input type="date" className="input w-auto" aria-label="Registered from" value={f.date_from} onChange={(e) => set('date_from')(e.target.value)} />
        <input type="date" className="input w-auto" aria-label="Registered to" value={f.date_to} onChange={(e) => set('date_to')(e.target.value)} />
      </div>
      <Async state={st} empty={(d) => !d.items.length} emptyTitle="No users match" emptyHint="Change the search or filters.">
        {(d) => (
          <>
            <Table rows={d.items} onRow={(u) => nav(`/admin/users/${u.id}`)} cols={[
              { label: 'Name', render: (u) => <div><div className="font-medium">{u.name}</div><div className="text-xs text-muted">{u.email}</div></div> },
              { label: 'Role', render: (u) => <Badge value={u.role} /> },
              { label: 'Status', render: (u) => <Badge value={u.status} /> },
              { label: 'Company', key: 'company' },
              { label: 'Workspaces', key: 'workspaces' },
              { label: 'Assigned models', key: 'assigned_models' },
              { label: 'Registered', render: (u) => fmt(u.registered_at) },
              { label: 'Last login', render: (u) => fmt(u.last_login) },
            ]} />
            <Pager data={d} page={f.page} onPage={set('page')} />
          </>
        )}
      </Async>
    </div>
  )
}

export function UserDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const st = useAsync(() => admin.user(id), [id])
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null) // { role } | { status }
  const [del, setDel] = useState(false)

  const apply = async (body) => {
    setBusy(true)
    try { st.setData(await admin.updateUser(id, body)); setNotice({ text: 'Saved.' }) } catch (e) { setNotice({ error: true, text: apiError(e) }) }
    setBusy(false); setConfirm(null)
  }

  return (
    <div>
      <Link to="/admin/users" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowLeft size={14} /> Users</Link>
      <Notice notice={notice} />
      <Async state={st}>
        {(u) => (
          <>
            <PageHeader title={u.name} hint={u.email}>
              {u.status !== 'deleted' && (
                <>
                  <select className="input w-auto" aria-label="Change role" value={u.role} onChange={(e) => setConfirm({ role: e.target.value })}>
                    <option value="admin">Admin</option><option value="data_architect">Data Architect</option><option value="data_analyst">Data Analyst</option>
                  </select>
                  <button className="btn-ghost" onClick={() => setConfirm({ status: u.status === 'active' ? 'deactivated' : 'active' })}>{u.status === 'active' ? 'Deactivate' : 'Activate'}</button>
                  <button className="btn-danger" onClick={() => setDel(true)}>Delete…</button>
                </>
              )}
            </PageHeader>
            <div className="mb-4 flex flex-wrap gap-2 text-sm"><Badge value={u.role} /><Badge value={u.status} />{u.company && <span className="text-muted">{u.company}</span>}</div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Section title={`Workspaces (${u.workspace_list.length})`} empty="No workspaces.">
                {u.workspace_list.map((w) => <li key={w.id} className="flex justify-between py-2"><Link className="text-brand" to={`/admin/workspaces/${w.id}`}>{w.name}</Link><Badge value={w.state} /></li>)}
              </Section>
              <Section title={`Assigned models (${u.assigned_model_list.length})`} empty="No models assigned.">
                {u.assigned_model_list.map((a) => <li key={a.assignment_id} className="flex justify-between py-2"><span>{a.name}</span><span className="text-muted">{fmt(a.assigned_at)}</span></li>)}
              </Section>
            </div>
            <Section title="Audit history" empty="No activity recorded." className="mt-4">
              {u.activity.map((a) => <li key={a.id} className="flex justify-between gap-2 py-2"><span>{a.action} {a.entity_id ? `#${a.entity_id}` : ''}</span><span className="flex gap-2 text-muted"><Badge value={a.status} />{fmt(a.at)}</span></li>)}
            </Section>
            <ConfirmDialog open={!!confirm} title={confirm?.role ? 'Change role?' : confirm?.status === 'active' ? 'Activate account?' : 'Deactivate account?'}
              confirmLabel="Confirm" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => apply(confirm)}>
              {confirm?.role ? `Change ${u.name} to ${confirm.role.replace('_', ' ')}? Analyst assignments are revoked when the role is no longer Data Analyst.` : confirm?.status === 'deactivated' ? `${u.name} will be signed out of every session and cannot sign in until reactivated.` : `${u.name} will be able to sign in again.`}
            </ConfirmDialog>
            {del && <DeleteUser user={u} onClose={() => setDel(false)} onDone={() => nav('/admin/users')} />}
          </>
        )}
      </Async>
    </div>
  )
}

function Section({ title, empty, children, className = '' }) {
  const items = Array.isArray(children) ? children : [children]
  return (
    <div className={`card p-4 ${className}`}>
      <div className="mb-1 text-sm font-medium">{title}</div>
      {items.filter(Boolean).length ? <ul className="divide-y divide-line/60 text-sm">{children}</ul> : <p className="py-3 text-xs text-muted">{empty}</p>}
    </div>
  )
}

/** Safe delete: shows what the account owns, forces an explicit choice for its workspaces, and needs the email typed. */
function DeleteUser({ user, onClose, onDone }) {
  const pv = useAsync(() => admin.deletePreview(user.id), [user.id])
  const architects = useAsync(() => admin.users({ role: 'data_architect', status: 'active', page_size: 100 }), [])
  const [action, setAction] = useState('')
  const [target, setTarget] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const p = pv.data
  const needs = p?.needs_workspace_decision
  const ready = p && email.trim().toLowerCase() === user.email.toLowerCase() && (!needs || action === 'keep_with_admin' || (action === 'transfer' && target))
  const go = async () => {
    setBusy(true); setErr('')
    try { await admin.deleteUser(user.id, { confirm_email: email, workspace_action: needs ? action : undefined, transfer_to: action === 'transfer' ? Number(target) : undefined }); onDone() } catch (e) { setErr(apiError(e)); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Delete user">
      <div className="card max-h-[90vh] w-full max-w-lg overflow-y-auto p-5">
        <h3 className="text-base font-semibold">Delete {user.name}?</h3>
        <Async state={pv}>
          {(d) => (
            <div className="mt-3 space-y-3 text-sm">
              <p className="text-muted">Owns <b>{d.workspaces.length}</b> workspace(s), <b>{d.published_models.length}</b> published model(s); <b>{d.analyst_assignments_on_their_models}</b> analyst assignment(s) depend on those models; holds <b>{d.their_own_assignments}</b> assignment(s) as an analyst.</p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted">{d.will_happen.map((w) => <li key={w}>{w}</li>)}</ul>
              {d.needs_workspace_decision && (
                <fieldset className="space-y-2 rounded-xl border border-line p-3">
                  <legend className="px-1 text-xs font-medium">What happens to their workspaces?</legend>
                  <label className="flex items-center gap-2"><input type="radio" name="wsa" checked={action === 'keep_with_admin'} onChange={() => setAction('keep_with_admin')} /> Keep them under my admin account</label>
                  <label className="flex items-center gap-2"><input type="radio" name="wsa" checked={action === 'transfer'} onChange={() => setAction('transfer')} /> Transfer to another Data Architect</label>
                  {action === 'transfer' && (
                    <select className="input" aria-label="New owner" value={target} onChange={(e) => setTarget(e.target.value)}>
                      <option value="">Choose a Data Architect…</option>
                      {(architects.data?.items || []).filter((a) => String(a.id) !== String(user.id)).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.email})</option>)}
                    </select>
                  )}
                </fieldset>
              )}
              <label className="block text-xs">Type <b>{user.email}</b> to confirm
                <input className="input mt-1" aria-label="Confirm email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              {err && <p role="alert" className="text-xs text-bad">{err}</p>}
            </div>
          )}
        </Async>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn-danger" disabled={!ready || busy} onClick={go}>{busy ? 'Deleting…' : 'Delete user'}</button>
        </div>
      </div>
    </div>
  )
}

function CreateUser({ onClose, onDone }) {
  const [f, setF] = useState({ display_name: '', email: '', password: '', role: 'data_architect' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [show, setShow] = useState(false)
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const ok = f.display_name.trim().length >= 2 && f.email.includes('@') && f.password.length >= 8
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { onDone(await admin.createUser(f)) } catch (x) { setErr(apiError(x)); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Create user">
      <form className="card w-full max-w-md space-y-3 p-5" onSubmit={go}>
        <h3 className="text-base font-semibold">Create user</h3>
        <input className="input" aria-label="Full name" placeholder="Full name" value={f.display_name} onChange={set('display_name')} />
        <input className="input" type="email" aria-label="Email" placeholder="Email" value={f.email} onChange={set('email')} />
        <div className="relative">
          <input className="input pr-10" type={show ? 'text' : 'password'} autoComplete="new-password" aria-label="Initial password" placeholder="Initial password (8+ chars, letter and number)" value={f.password} onChange={set('password')} />
          <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <select className="input" aria-label="Role" value={f.role} onChange={set('role')}>
          <option value="data_architect">Data Architect</option><option value="data_analyst">Data Analyst</option><option value="admin">Admin</option>
        </select>
        {err && <p role="alert" className="text-xs text-bad">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!ok || busy}>{busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </div>
  )
}
