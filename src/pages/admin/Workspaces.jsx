import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import admin from '../../api/admin'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import useAsync from '../../components/common/useAsync'
import { apiError, Async, Badge, fmt, Notice, PageHeader, Pager, SearchBox, Select, Table } from './ui'

export function CompaniesList() {
  const nav = useNavigate()
  const [f, setF] = useState({ q: '', page: 1 })
  const st = useAsync(() => admin.companies(f), [JSON.stringify(f)])
  return (
    <div>
      <PageHeader title="Company Management" hint="Companies are derived from each workspace's company profile." />
      <div className="mb-3"><SearchBox value={f.q} onChange={(q) => setF({ q, page: 1 })} placeholder="Search company" /></div>
      <Async state={st} empty={(d) => !d.items.length} emptyTitle="No companies found">
        {(d) => (
          <>
            <Table rows={d.items} rowKey={(c) => c.company} onRow={(c) => nav(`/admin/workspaces?company=${encodeURIComponent(c.company)}`)} cols={[
              { label: 'Company', key: 'company' },
              { label: 'Workspaces', key: 'workspaces' },
              { label: 'Published', key: 'published' },
              { label: 'Owners', render: (c) => c.owners.join(', ') || '—' },
              { label: 'Last updated', render: (c) => fmt(c.last_updated) },
            ]} />
            <Pager data={d} page={f.page} onPage={(page) => setF({ ...f, page })} />
          </>
        )}
      </Async>
    </div>
  )
}

export function WorkspacesList() {
  const nav = useNavigate()
  const q0 = new URLSearchParams(window.location.search)
  const [f, setF] = useState({ q: '', state: '', company: q0.get('company') || '', page: 1 })
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v, page: 1 }))
  const st = useAsync(() => admin.workspaces(f), [JSON.stringify(f)])
  return (
    <div>
      <PageHeader title="Workspace Management" hint="Every workspace across all Data Architects." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={f.q} onChange={set('q')} placeholder="Search workspace, company or owner" />
        <Select label="Active (not deleted)" value={f.state} onChange={set('state')} options={['published', 'draft', 'archived', 'deleted', 'all']} />
        {f.company && <button className="chip chip-on" onClick={() => set('company')('')}>Company: {f.company} ✕</button>}
      </div>
      <Async state={st} empty={(d) => !d.items.length} emptyTitle="No workspaces match">
        {(d) => (
          <>
            <Table rows={d.items} onRow={(w) => nav(`/admin/workspaces/${w.id}`)} cols={[
              { label: 'Workspace', key: 'name' }, { label: 'Company', key: 'company' }, { label: 'Owner', key: 'owner' },
              { label: 'State', render: (w) => <Badge value={w.state} /> }, { label: 'Stage', key: 'stage' },
              { label: 'Analysts', key: 'analysts' }, { label: 'Updated', render: (w) => fmt(w.updated_at) },
            ]} />
            <Pager data={d} page={f.page} onPage={(page) => setF({ ...f, page })} />
          </>
        )}
      </Async>
    </div>
  )
}

const KG = [['kg1', 'KG1'], ['kg2', 'KG2'], ['kg3', 'KG3'], ['kg4', 'KG4'], ['final', 'Final']]

export function WorkspaceDetail({ published = false }) {
  const { id } = useParams()
  const nav = useNavigate()
  const st = useAsync(() => (published ? admin.publishedModel(id) : admin.workspace(id)), [id, published])
  const [notice, setNotice] = useState(null)
  const [dlg, setDlg] = useState(null) // { kind }
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState('')
  const [owner, setOwner] = useState('')
  const [extra, setExtra] = useState([])
  const architects = useAsync(() => admin.users({ role: 'data_architect', status: 'active', page_size: 100 }), [], { immediate: false })

  const open = (kind) => { setDlg({ kind }); setTyped(''); setOwner(''); if (kind === 'transfer_owner' || kind === 'set_architects') architects.reload().catch(() => {}) }
  const run = async (fn, okText, after) => {
    setBusy(true)
    try { const r = await fn(); setNotice({ text: okText }); setDlg(null); after ? after(r) : st.reload().catch(() => {}) } catch (e) { setNotice({ error: true, text: apiError(e) }); setDlg(null) }
    setBusy(false)
  }

  return (
    <div>
      <Link to={published ? '/admin/published-models' : '/admin/workspaces'} className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowLeft size={14} /> Back</Link>
      <Notice notice={notice} />
      <Async state={st}>
        {(w) => {
          const body = (action, more = {}) => () => run(() => admin.updateWorkspace(id, { action, ...more }), 'Done.')
          const cands = (architects.data?.items || []).filter((a) => a.id !== w.owner_id)
          return (
            <>
              <PageHeader title={w.name} hint={`${w.company || 'No company profile'} · owner ${w.owner} (${w.owner_email})`}>
                {!published && w.state !== 'deleted' && <button className="btn-ghost" onClick={() => open('transfer_owner')}>Transfer owner</button>}
                {!published && w.state !== 'deleted' && <button className="btn-ghost" onClick={() => { setExtra(w.architects.filter((a) => !a.owner).map((a) => a.id)); open('set_architects') }}>Architects</button>}
                {w.state === 'published' && <button className="btn-ghost" onClick={() => open('unpublish')}>Unpublish</button>}
                {!published && w.state === 'archived' && <button className="btn-ghost" onClick={() => open('restore')}>Restore</button>}
                {!published && (w.state === 'draft' || w.state === 'published') && <button className="btn-ghost" onClick={() => open('archive')}>Archive</button>}
                {!published && w.state === 'deleted' && <button className="btn-ghost" onClick={() => open('restore')}>Recover</button>}
                {!published && w.state !== 'deleted' && <button className="btn-danger" onClick={() => open('delete')}>Delete…</button>}
                {!published && w.state === 'deleted' && <button className="btn-danger" onClick={() => open('purge')}>Delete permanently…</button>}
              </PageHeader>
              <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
                <Badge value={w.state} />
                {KG.map(([k, label]) => <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] ${w.kg[k] ? 'bg-ok/15 text-ok' : 'bg-surface2 text-muted'}`}>{label}</span>)}
                <span className="text-muted">Stage: {w.stage} · Published {fmt(w.published_at)} · Created {fmt(w.created_at)} · Updated {fmt(w.updated_at)}</span>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <List title="Architects" rows={w.architects.map((a) => [a.name + (a.owner ? ' (owner)' : ''), a.email])} />
                <List title={`Assigned analysts (${w.assigned_analysts.length})`} rows={w.assigned_analysts.map((a) => [a.name, a.email])} empty="No analysts assigned." />
                <List title={`Workflows (${w.workflows.length})`} rows={w.workflows.map((x) => [x.domain || x.code, x.finalized_version ? `finalized v${x.finalized_version}` : `step ${x.step}`])} />
                <List title={`Graph versions (${w.graph_versions.length})`} rows={w.graph_versions.map((v) => [`${v.label} · v${v.version}`, `${v.kind} · ${v.status}`])} />
                <List title={`Files (${w.files.length})`} rows={w.files.map((x) => [x.name, x.status])} />
                {published && <List title="Assignment history" rows={w.assignment_history.map((a) => [`${a.analyst} · ${a.status}`, `${fmt(a.assigned_at)}${a.revoked_at ? ` → ${fmt(a.revoked_at)}` : ''}`])} empty="No assignments yet." />}
                {!published && <List title="Activity" rows={w.activity.map((a) => [a.action, fmt(a.at)])} empty="No admin activity." />}
              </div>

              <ConfirmDialog open={dlg?.kind === 'archive'} title="Archive workspace?" confirmLabel="Archive" busy={busy} onCancel={() => setDlg(null)} onConfirm={body('archive')}>
                It is hidden from Data Architects and Analysts but nothing is deleted. You can restore it any time.
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'restore'} title="Restore workspace?" confirmLabel="Restore" busy={busy} onCancel={() => setDlg(null)} onConfirm={body('restore')}>
                The workspace and its data become available to its owner again.
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'unpublish'} title="Unpublish model?" danger confirmLabel="Unpublish" busy={busy} onCancel={() => setDlg(null)} onConfirm={body('unpublish')}>
                Analysts lose access immediately and all {w.assigned_analysts.length} assignment(s) are revoked (history is kept).
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'transfer_owner'} title="Transfer ownership" confirmLabel="Transfer" busy={busy} disabled={!owner} onCancel={() => setDlg(null)}
                onConfirm={body('transfer_owner', { new_owner_id: Number(owner) })}>
                <p className="mb-2">The workspace, its workflows, graph versions and files move to the new owner.</p>
                <select className="input" aria-label="New owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
                  <option value="">Choose a Data Architect…</option>
                  {cands.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.email})</option>)}
                </select>
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'set_architects'} title="Assigned architects" confirmLabel="Save" busy={busy} onCancel={() => setDlg(null)}
                onConfirm={() => run(() => admin.updateWorkspace(id, { action: 'set_architects', architect_ids: extra }), 'Architects updated.')}>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {cands.map((a) => (
                    <label key={a.id} className="flex items-center gap-2"><input type="checkbox" checked={extra.includes(a.id)} onChange={(e) => setExtra((s) => (e.target.checked ? [...s, a.id] : s.filter((x) => x !== a.id)))} /> {a.name}</label>
                  ))}
                </div>
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'delete'} title="Delete workspace?" danger confirmLabel="Delete" busy={busy} disabled={typed !== w.name} onCancel={() => setDlg(null)}
                onConfirm={() => run(() => admin.deleteWorkspace(id, { confirm_name: typed }), 'Workspace deleted. It can be recovered.')}>
                <p className="mb-2">This is a soft delete: it disappears for everyone and its {w.assigned_analysts.length} analyst assignment(s) are revoked, but it can be recovered.</p>
                <TypeName name={w.name} value={typed} onChange={setTyped} />
              </ConfirmDialog>
              <ConfirmDialog open={dlg?.kind === 'purge'} title="Delete permanently?" danger confirmLabel="Delete forever" busy={busy} disabled={typed !== w.name} onCancel={() => setDlg(null)}
                onConfirm={() => run(() => admin.purgeWorkspace(id, { confirm_name: typed }), 'Workspace permanently deleted.', () => nav('/admin/workspaces'))}>
                <p className="mb-2"><b>Cannot be undone.</b> Removes {w.dependencies.workflows} workflow(s), {w.dependencies.graph_versions} graph version(s), {w.dependencies.files} file(s), the assignments and the knowledge-graph documents.</p>
                <TypeName name={w.name} value={typed} onChange={setTyped} />
              </ConfirmDialog>
            </>
          )
        }}
      </Async>
    </div>
  )
}

const TypeName = ({ name, value, onChange }) => (
  <label className="block text-xs">Type <b>{name}</b> to confirm
    <input className="input mt-1" aria-label="Confirm workspace name" value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
)

function List({ title, rows, empty = 'None.' }) {
  return (
    <div className="card p-4">
      <div className="mb-1 text-sm font-medium">{title}</div>
      {rows.length ? <ul className="divide-y divide-line/60 text-sm">{rows.map(([a, b], i) => <li key={i} className="flex justify-between gap-2 py-2"><span className="min-w-0 truncate">{a}</span><span className="shrink-0 text-xs text-muted">{b}</span></li>)}</ul> : <p className="py-3 text-xs text-muted">{empty}</p>}
    </div>
  )
}

export const PublishedDetail = () => <WorkspaceDetail published />

export function PublishedList() {
  const nav = useNavigate()
  const [f, setF] = useState({ q: '', page: 1 })
  const st = useAsync(() => admin.published(f), [JSON.stringify(f)])
  return (
    <div>
      <PageHeader title="Published Models" hint="Read-only inspection. Unpublish from the model page." />
      <div className="mb-3"><SearchBox value={f.q} onChange={(q) => setF({ q, page: 1 })} placeholder="Search published models" /></div>
      <Async state={st} empty={(d) => !d.items.length} emptyTitle="No published models">
        {(d) => (
          <>
            <Table rows={d.items} onRow={(w) => nav(`/admin/published-models/${w.id}`)} cols={[
              { label: 'Model', key: 'name' }, { label: 'Company', key: 'company' }, { label: 'Owner', key: 'owner' },
              { label: 'Published', render: (w) => fmt(w.published_at) }, { label: 'Assigned analysts', key: 'analysts' },
            ]} />
            <Pager data={d} page={f.page} onPage={(page) => setF({ ...f, page })} />
          </>
        )}
      </Async>
    </div>
  )
}
