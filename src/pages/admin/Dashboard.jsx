import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import admin from '../../api/admin'
import useAsync from '../../components/common/useAsync'
import { Async, Badge, fmt, PageHeader, Stat } from './ui'

export default function Dashboard() {
  const st = useAsync(() => admin.overview(), [])
  return (
    <div>
      <PageHeader title="Dashboard" hint="Live counts from the database." />
      <Async state={st}>
        {(d) => (
          <>
            {d.schema_ready === false && (
              <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
                <AlertTriangle size={16} className="mt-0.5 text-warn" />
                <span>The Admin Panel database objects are not installed yet. The administrator must run <code>migrations/admin_panel/admin_panel_schema.sql</code> manually; some figures and actions stay unavailable until then.</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Total users" value={d.users.total} sub={`${d.users.active} active`} />
              <Stat label="Data Architects" value={d.users.architects} />
              <Stat label="Data Analysts" value={d.users.analysts} />
              <Stat label="Admins" value={d.users.admins} />
              <Stat label="Workspaces" value={d.workspaces.total} sub={`${d.workspaces.active} active`} />
              <Stat label="Published models" value={d.workspaces.published} />
              <Stat label="Draft / unpublished" value={d.workspaces.unpublished_or_draft} />
              <Stat label="Analysts with models" value={d.analysts.with_models} sub={`${d.analysts.unassigned} without any`} />
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <Activity title="Recent activity" rows={d.recent_activity} />
              <Activity title="Failed or pending (last 7 days)" rows={d.failed_or_pending} />
            </div>
            <p className="mt-4 text-xs text-muted">Registrations (14 days): {d.registrations_by_day.length ? d.registrations_by_day.map((r) => `${r.day}: ${r.count}`).join(' · ') : 'none'}</p>
          </>
        )}
      </Async>
    </div>
  )
}

function Activity({ title, rows }) {
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center justify-between text-sm font-medium">{title}<Link className="text-xs text-brand" to="/admin/audit-logs">All logs</Link></div>
      {rows.length === 0 ? <p className="py-4 text-center text-xs text-muted">No events.</p> : (
        <ul className="divide-y divide-line/60 text-xs">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 truncate"><b>{r.actor || 'system'}</b> · {r.action}{r.entity_id ? ` #${r.entity_id}` : ''}</span>
              <span className="flex shrink-0 items-center gap-2 text-muted"><Badge value={r.status} />{fmt(r.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
