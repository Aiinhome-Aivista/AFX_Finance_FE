import { useState } from 'react'
import admin from '../../api/admin'
import useAsync from '../../components/common/useAsync'
import { apiError, Async, Badge, fmt, Notice, PageHeader, Pager, SearchBox, Select, Table } from './ui'

export function AuditLogs() {
  const [f, setF] = useState({ action: '', entity_type: '', status: '', date_from: '', date_to: '', page: 1 })
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v, page: 1 }))
  const st = useAsync(() => admin.audit(f), [JSON.stringify(f)])
  const [open, setOpen] = useState(null)
  return (
    <div>
      <PageHeader title="Audit Logs" hint="Append-only record of sensitive actions. Read only." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={f.action} onChange={set('action')} placeholder="Action starts with… (e.g. admin.user)" />
        <Select label="All entities" value={f.entity_type} onChange={set('entity_type')} options={['user', 'workspace', 'assignment', 'settings']} />
        <Select label="Any status" value={f.status} onChange={set('status')} options={['success', 'failed', 'pending']} />
        <input type="date" className="input w-auto" aria-label="From date" value={f.date_from} onChange={(e) => set('date_from')(e.target.value)} />
        <input type="date" className="input w-auto" aria-label="To date" value={f.date_to} onChange={(e) => set('date_to')(e.target.value)} />
      </div>
      <Async state={st} empty={(d) => !d.items.length} emptyTitle="No events match">
        {(d) => (
          <>
            <Table rows={d.items} onRow={(r) => setOpen(open === r.id ? null : r.id)} cols={[
              { label: 'When', render: (r) => fmt(r.at) },
              { label: 'Actor', render: (r) => <div>{r.actor || 'system'}<div className="text-xs text-muted">{r.actor_role || ''}</div></div> },
              { label: 'Action', render: (r) => <div>{r.action}{open === r.id && <pre className="mt-2 whitespace-pre-wrap text-xs text-muted">{JSON.stringify(r.detail, null, 2)}</pre>}</div> },
              { label: 'Target', render: (r) => `${r.entity_type || '—'}${r.entity_id ? ` #${r.entity_id}` : ''}` },
              { label: 'Status', render: (r) => <Badge value={r.status} /> },
            ]} />
            <Pager data={d} page={f.page} onPage={set('page')} />
          </>
        )}
      </Async>
    </div>
  )
}

const ITEMS = [
  ['analyst_assignment_enforced', 'Require assignment for Data Analysts', 'When on, a Data Analyst only sees published models assigned to them. When off (default), analysts see every published model as before.'],
  ['architect_workspace_restriction', 'Restrict architects to assigned workspaces', 'Reserved switch stored for the next release; it does not change architect access yet.'],
]

export function AdminSettings() {
  const st = useAsync(() => admin.settings(), [])
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState('')
  const flip = async (key, value) => {
    setBusy(key)
    try { st.setData(await admin.updateSettings({ [key]: value })); setNotice({ text: 'Setting saved.' }) } catch (e) { setNotice({ error: true, text: apiError(e) }) }
    setBusy('')
  }
  return (
    <div>
      <PageHeader title="Admin Settings" />
      <Notice notice={notice} />
      <Async state={st}>
        {(s) => (
          <div className="space-y-3">
            {ITEMS.map(([key, title, hint]) => (
              <label key={key} className="card flex cursor-pointer items-start justify-between gap-4 p-4">
                <span><span className="block text-sm font-medium">{title}</span><span className="mt-1 block text-xs text-muted">{hint}</span></span>
                <input type="checkbox" role="switch" aria-label={title} className="mt-1 h-4 w-4" checked={!!s[key]} disabled={busy === key} onChange={(e) => flip(key, e.target.checked)} />
              </label>
            ))}
          </div>
        )}
      </Async>
    </div>
  )
}
