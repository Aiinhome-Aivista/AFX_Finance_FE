import { useState } from 'react'
import admin from '../../api/admin'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import useAsync from '../../components/common/useAsync'
import { apiError, Async, Badge, fmt, Notice, PageHeader, Pager, SearchBox, Select, Table } from './ui'

export default function Assignments() {
  const [f, setF] = useState({ q: '', status: 'active', page: 1 })
  const st = useAsync(() => admin.assignments(f), [JSON.stringify(f)])
  const [model, setModel] = useState('')
  const [picked, setPicked] = useState([])
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [rev, setRev] = useState(null)

  const assign = async () => {
    setBusy(true)
    try {
      const r = await admin.assign({ workspace_id: Number(model), analyst_ids: picked })
      setNotice({ text: `Assigned to ${r.created.length} analyst(s)${r.skipped_duplicates.length ? `; ${r.skipped_duplicates.length} already had it` : ''}.` })
      setPicked([]); st.reload().catch(() => {})
    } catch (e) { setNotice({ error: true, text: apiError(e) }) }
    setBusy(false)
  }
  const revoke = async () => {
    setBusy(true)
    try { await admin.revoke(rev.id); setNotice({ text: 'Access removed.' }); st.reload().catch(() => {}) } catch (e) { setNotice({ error: true, text: apiError(e) }) }
    setBusy(false); setRev(null)
  }

  return (
    <div>
      <PageHeader title="Model Assignments" hint="Give Data Analysts access to published models. Removing access takes effect immediately." />
      <Notice notice={notice} />
      <Async state={st}>
        {(d) => (
          <>
            <div className="card mb-4 p-4">
              <div className="mb-2 text-sm font-medium">Assign a published model</div>
              <div className="flex flex-wrap items-start gap-3">
                <select className="input w-auto min-w-[220px]" aria-label="Published model" value={model} onChange={(e) => setModel(e.target.value)}>
                  <option value="">Choose a published model…</option>
                  {d.available_models.map((m) => <option key={m.id} value={m.id}>{m.name}{m.company ? ` — ${m.company}` : ''}</option>)}
                </select>
                <div className="max-h-32 min-w-[240px] flex-1 space-y-1 overflow-y-auto rounded-xl border border-line p-2 text-sm" aria-label="Data Analysts">
                  {d.analysts.length === 0 && <span className="text-xs text-muted">No active Data Analysts.</span>}
                  {d.analysts.map((a) => (
                    <label key={a.id} className="flex items-center gap-2"><input type="checkbox" checked={picked.includes(a.id)} onChange={(e) => setPicked((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))} /> {a.name} <span className="text-xs text-muted">{a.email} · {a.models} model(s)</span></label>
                  ))}
                </div>
                <button className="btn-primary" disabled={!model || !picked.length || busy} onClick={assign}>Assign</button>
              </div>
              {d.available_models.length === 0 && <p className="mt-2 text-xs text-muted">There are no published models to assign.</p>}
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <SearchBox value={f.q} onChange={(q) => setF({ ...f, q, page: 1 })} placeholder="Search model or analyst" />
              <Select label="All" value={f.status} onChange={(status) => setF({ ...f, status: status || 'all', page: 1 })} options={['active', 'revoked']} />
            </div>
            {d.items.length === 0 ? <p className="card p-6 text-center text-sm text-muted">No assignments match.</p> : (
              <>
                <Table rows={d.items} cols={[
                  { label: 'Model', key: 'model' },
                  { label: 'Analyst', render: (a) => <div>{a.analyst}<div className="text-xs text-muted">{a.analyst_email}</div></div> },
                  { label: 'Status', render: (a) => <Badge value={a.status} /> },
                  { label: 'Assigned', render: (a) => `${fmt(a.assigned_at)} by ${a.assigned_by || '—'}` },
                  { label: 'Removed', render: (a) => (a.revoked_at ? `${fmt(a.revoked_at)} by ${a.revoked_by || '—'}` : '—') },
                  { label: '', render: (a) => a.status === 'active' && <button className="btn-ghost btn-sm" onClick={() => setRev(a)}>Remove access</button> },
                ]} />
                <Pager data={d} page={f.page} onPage={(page) => setF({ ...f, page })} />
              </>
            )}
          </>
        )}
      </Async>
      <ConfirmDialog open={!!rev} danger title="Remove access?" confirmLabel="Remove access" busy={busy} onCancel={() => setRev(null)} onConfirm={revoke}>
        {rev?.analyst} will immediately lose access to “{rev?.model}”.
      </ConfirmDialog>
    </div>
  )
}
