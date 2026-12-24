import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { EmptyState, ErrorState, Loading } from '../../components/common/States'

export const apiError = (e) => e?.response?.data?.error?.message || e?.response?.data?.message || e?.message || 'Something went wrong.'

const TONES = {
  ok: 'bg-ok/15 text-ok', bad: 'bg-bad/15 text-bad', warn: 'bg-warn/15 text-warn', brand: 'bg-brand/15 text-brand', muted: 'bg-surface2 text-muted',
}
const STATE_TONE = {
  active: 'ok', published: 'ok', success: 'ok', deactivated: 'warn', archived: 'warn', draft: 'muted', pending: 'warn', revoked: 'muted',
  deleted: 'bad', failed: 'bad', admin: 'brand', data_architect: 'brand', data_analyst: 'muted',
}
export const ROLE_LABEL = { admin: 'Admin', data_architect: 'Data Architect', data_analyst: 'Data Analyst' }

export function Badge({ value, label }) {
  const tone = TONES[STATE_TONE[value] || 'muted']
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${tone}`}>{label || ROLE_LABEL[value] || String(value).replace(/_/g, ' ')}</span>
}

export function PageHeader({ title, hint, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      </div>
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

export function Stat({ label, value, sub }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-ink">{value ?? '—'}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  )
}

/** One state wrapper for every admin screen: loading, error (with retry), empty, then the content. */
export function Async({ state, empty, emptyTitle = 'Nothing here yet', emptyHint, children }) {
  if (state.loading && !state.data) return <Loading />
  if (state.error && !state.data) return <ErrorState error={{ message: apiError(state.error) }} onRetry={() => state.reload().catch(() => {})} />
  if (empty && empty(state.data)) return <EmptyState title={emptyTitle} hint={emptyHint} />
  return children(state.data)
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  const [v, setV] = useState(value || '')
  useEffect(() => { const t = setTimeout(() => v !== (value || '') && onChange(v), 300); return () => clearTimeout(t) }, [v]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative min-w-[220px] flex-1">
      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input className="input pl-8" placeholder={placeholder} aria-label={placeholder} value={v} onChange={(e) => setV(e.target.value)} />
    </div>
  )
}

export function Select({ label, value, onChange, options }) {
  return (
    <select className="input w-auto" aria-label={label} value={value || ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}</option>
      {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
    </select>
  )
}

export function Pager({ data, page, onPage }) {
  if (!data || !data.total) return null
  const pages = Math.max(1, Math.ceil(data.total / data.page_size))
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-muted">
      <span>{data.total} total</span>
      <div className="flex items-center gap-2">
        <button className="btn-ghost btn-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={14} /></button>
        <span>Page {page} of {pages}</span>
        <button className="btn-ghost btn-sm" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={14} /></button>
      </div>
    </div>
  )
}

export function Table({ cols, rows, onRow, rowKey = (r) => r.id, rowClass }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>{cols.map((c) => <th key={c.label} className="px-4 py-2.5 font-medium">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={`border-b border-line/60 last:border-0 ${rowClass ? rowClass(r) : ''} ${onRow ? 'cursor-pointer hover:bg-surface2' : ''}`} onClick={onRow ? () => onRow(r) : undefined}>
              {cols.map((c) => <td key={c.label} className="px-4 py-2.5 align-top text-ink">{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export const fmt = (s) => (s ? String(s).replace('T', ' ').slice(0, 16) : '—')

/** Inline notice used after a mutation (success or the server's refusal reason). */
export function Notice({ notice }) {
  if (!notice) return null
  return <div role={notice.error ? 'alert' : 'status'} className={`mb-3 rounded-xl border px-3 py-2 text-sm ${notice.error ? 'border-bad/40 bg-bad/10 text-bad' : 'border-ok/40 bg-ok/10 text-ok'}`}>{notice.text}</div>
}
