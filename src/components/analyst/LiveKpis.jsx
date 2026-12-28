import React, { useEffect, useMemo, useState } from 'react'
import { Loader2, Pencil, RefreshCw, RotateCcw } from 'lucide-react'
import { analyst } from '../../api'
import useAsync from '../common/useAsync'
// import ConstraintCard from './ConstraintCard' // hidden for now (kept for future use)
import ValueKpis from './ValueKpis'
import KpiOntologyImpactGraph from './KpiOntologyImpactGraph'
import { EDITABLE, editText, fmtNum, impactGraph, loadWhatIf, parseInput, saveWhatIf, unitOf } from '../../lib/kpiWhatIf'

const STATUS = {
  available: ['Live', 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'],
  partial: ['Partial', 'bg-amber-500/10 text-amber-600 border-amber-500/30'],
  needs_data: ['Needs data', 'bg-slate-500/10 text-muted border-line'],
}

const RED_TEXT = 'text-red-500'

function Breakdown({ rows, derivedRows = {} }) {
  if (!rows?.length) return null
  const max = Math.max(...rows.map((r) => r.share ?? 0), 1)
  return (
    <ul className="mt-3 space-y-1.5">
      {rows.slice(0, 8).map((r) => {
        const d = derivedRows[r.label]
        const shareChanged = d?.share != null && d.share !== r.share
        const countChanged = d?.count != null && d.count !== r.count
        const amountChanged = d?.amount != null && r.amount != null && Math.abs(d.amount - r.amount) > 1e-9
        return (
          <li key={r.label} className="text-[11px]">
            <div className="flex justify-between gap-2 text-muted">
              <span className="truncate">{r.label}</span>
              <span className="font-mono text-ink">
                {r.share != null ? `${r.share}%` : r.value}
                {shareChanged && <span className={`${RED_TEXT} ml-1`} data-testid="row-new">{d.share}%</span>}
                {r.count != null ? ` · ${r.count}${r.count_share != null ? ` (${r.count_share}%)` : ''}` : ''}
                {countChanged && <span className={`${RED_TEXT} ml-1`} data-testid="row-new">{d.count}</span>}
                {r.amount != null ? ` · ${fmtNum(r.amount)}` : ''}
                {amountChanged && <span className={`${RED_TEXT} ml-1`} data-testid="row-new">{fmtNum(d.amount)}</span>}
              </span>
            </div>
            {r.share != null && (
              <div className="h-1 rounded bg-surface2 mt-0.5">
                <div className="h-1 rounded bg-brand" style={{ width: `${Math.max((r.share / max) * 100, 2)}%` }} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The headline value: click to edit when the KPI is editable. The original is never overwritten; a changed value is
 *  shown in red to its right. */
function Headline({ k, derived, onEdit }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const editable = EDITABLE.includes(k.key) && k.value != null && k.status !== 'needs_data'
  const commit = () => {
    setEditing(false)
    const v = parseInput(text)
    if (v != null && Number.isFinite(v)) onEdit(k.key, v)
  }
  return (
    <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      {editing ? (
        <input autoFocus aria-label={`New value for ${k.name}`} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false) }}
          placeholder={`New ${unitOf(k.key)}`} className="w-40 rounded-md border border-brand/60 bg-surface px-2 py-1 text-lg font-bold text-ink outline-none" />
      ) : (
        <button type="button" disabled={!editable} title={editable ? 'Click to try a different value (what-if)' : undefined}
          onClick={() => { setText(editText(k.key, derived?.edited ? derived.value : k.value)); setEditing(true) }}
          className={`group inline-flex items-center gap-1.5 text-left text-xl font-bold ${k.value == null ? 'text-muted' : 'text-ink'} ${editable ? 'cursor-text hover:text-brand' : 'cursor-default'}`}>
          {k.display}
          {editable && <Pencil size={12} className="opacity-0 group-hover:opacity-70" />}
        </button>
      )}
      {derived?.display && derived.value != null && derived.display !== k.display && (
        <span className={`text-xl font-bold ${RED_TEXT}`} data-testid={`kpi-new-${k.key}`}>{derived.display}</span>
      )}
    </div>
  )
}

function KpiCard({ k, derived, onEdit }) {
  const [label, cls] = STATUS[k.status] || STATUS.needs_data
  return (
    <div className={`rounded-xl border bg-surface p-4 shadow-2xs ${derived ? 'border-red-500/50' : 'border-line'}`} data-testid={`kpi-${k.key}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k.name}</div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{label}</span>
      </div>
      <Headline k={k} derived={derived} onEdit={onEdit} />
      {k.status === 'needs_data' && k.missing?.length > 0 && (
        <p className="mt-1 text-[11px] text-muted">Missing: {k.missing.join('; ')}</p>
      )}
      <Breakdown rows={k.detail} derivedRows={derived?.rows} />
      {k.note && <p className="mt-2 text-[11px] text-muted">{k.note}</p>}
      {k.calc?.length > 0 && (
        <details className="mt-2 text-[11px] text-muted" data-testid={`calc-${k.key}`}>
          <summary className="cursor-pointer font-semibold text-ink">Calculation details</summary>
          <ul className="mt-1 space-y-0.5">
            {k.calc.map((c) => <li key={c.label} className="flex justify-between gap-2"><span>{c.label}</span><span className="font-mono text-ink">{c.value}</span></li>)}
            {k.period && <li className="flex justify-between gap-2"><span>Period</span><span className="font-mono text-ink">{k.period}</span></li>}
            {k.sources?.length > 0 && <li>Source files: {k.sources.join(', ')}</li>}
          </ul>
        </details>
      )}
      <p className="mt-2 text-[10px] text-muted/80">
        {k.formula}
        {k.columns?.length > 0 && <> · columns: {k.columns.join(', ')}</>}
        {k.rows_used > 0 && <> · {k.rows_used.toLocaleString()} records</>}
      </p>
    </div>
  )
}

/** Shown while the KPIs are being calculated: a spinner with the explanation, over placeholder cards shaped like the real ones. */
function KpisLoading() {
  const bar = (w, h = 'h-3') => <div className={`${h} ${w} rounded-md bg-surface2`} />
  return (
    <div className="flex-1 min-h-0 overflow-y-auto pb-44 pr-1" data-testid="live-kpis-loading" role="status" aria-busy="true">
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
        <Loader2 size={26} className="mt-0.5 shrink-0 animate-spin text-brand" />
        <div>
          <h2 className="text-base font-bold text-ink">Computing live KPIs…</h2>
          <p className="text-xs text-muted">Calculating from the uploaded records. The first load after an upload can take up to a minute for large files; after that it is instant for the rest of the day.</p>
        </div>
      </div>
      <div className="animate-pulse space-y-5">
        {[0, 1].map((g) => (
          <section key={g}>
            <div className="mb-2">{bar('w-40')}</div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-2">{bar('w-32')}<div className="h-5 w-14 rounded-full bg-surface2" /></div>
                  <div className="mt-3">{bar('w-24', 'h-6')}</div>
                  <div className="mt-4 space-y-2">{bar('w-full', 'h-2')}{bar('w-5/6', 'h-2')}{bar('w-2/3', 'h-2')}</div>
                  <div className="mt-4">{bar('w-4/5', 'h-2')}</div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

export default function LiveKpis({ wf }) {
  const [asOf, setAsOf] = useState('')
  const q = useAsync(() => (wf ? analyst.kpis(wf, false, asOf || undefined) : Promise.resolve(null)), [wf, asOf])
  const [busy, setBusy] = useState(false)
  const data = q.data
  const [edits, setEdits] = useState(() => loadWhatIf(wf)?.edits || {})
  const whatIf = useMemo(() => impactGraph(data?.kpis || [], edits), [data, edits])
  useEffect(() => {
    if (wf) saveWhatIf(wf, edits, whatIf.graph) // the Digital Twin view reads the same state
  }, [wf, edits, whatIf])
  const onEdit = (key, value) => setEdits((e) => ({ ...e, [key]: value }))
  const edited = Object.keys(edits).length > 0

  const refresh = async () => {
    setBusy(true)
    try {
      q.setData(await analyst.kpis(wf, true, asOf || undefined))
    } finally {
      setBusy(false)
    }
  }

  if (q.loading) return <KpisLoading />
  if (q.error) return <div className="p-6 text-sm text-red-600">Could not load the KPIs.</div>
  if (!data) return <div className="p-6 text-sm text-muted">Open a published model to see its KPIs.</div>

  const groups = [...new Set((data.kpis || []).map((k) => k.group))]
  return (
    <div className="flex-1 min-h-0 overflow-y-auto pb-44 pr-1" data-testid="live-kpis">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-ink">Live data KPIs</h2>
          <p className="text-xs text-muted">
            Calculated from the records uploaded for this model · as of {data.as_of} · refreshed daily
            {data.vector_index?.chunks ? ` · ${data.vector_index.chunks.toLocaleString()} records indexed for chat` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
            Reporting date
            <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="Reporting date" title="Leave empty to use the dataset's own reporting date"
              className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink" />
          </label>
          {asOf && <button type="button" onClick={() => setAsOf('')} className="text-[11px] font-semibold text-brand hover:underline">Use dataset date</button>}
          {edited && (
            <button type="button" onClick={() => setEdits({})} data-testid="reset-edits"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-500 hover:bg-red-500/20">
              <RotateCcw size={12} /> Reset
            </button>
          )}
        <button type="button" onClick={refresh} disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface2">
          <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> Recalculate now
        </button>
        </div>
      </div>
      {/* Hidden for now (kept for future use):
      {(() => { const n = (data.kpis || []).find((x) => x.snapshot_note)?.snapshot_note; return n ? (
        <p className={`mb-2 rounded-lg border px-3 py-1.5 text-[11px] ${(data.kpis || []).some((x) => x.snapshot === 'future_simulation') ? 'border-amber-500/40 bg-amber-500/10 text-amber-700' : 'border-line bg-surface text-muted'}`} data-testid="kpi-snapshot">{n}</p>
      ) : null })()}
      */}
      {data.note && <p className="rounded-lg border border-line bg-surface p-3 text-sm text-muted">{data.note}</p>}
      {!edited && <p className="mb-3 text-[11px] text-muted">Click a value (OAR, DSO, payment terms, credit concentration, dealers) to try a different one: dependent KPIs update in red beside the originals.</p>}
      {/* Hidden for now (kept for future use): {!asOf && <ConstraintCard constraint={data.constraint} />} */}
      {groups.map((g) => (
        <section key={g} className="mb-5">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">{g}</h3>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.kpis.filter((k) => k.group === g).map((k) => <KpiCard key={k.key} k={k} derived={whatIf.derived[k.key]} onEdit={onEdit} />)}
          </div>
        </section>
      ))}
      <ValueKpis wf={wf} facts={data.value_facts} kpis={data.kpis || []} />
      {edited && (
        <section className="mt-2 mb-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Impact on the Knowledge Graph</h3>
          <KpiOntologyImpactGraph kpis={data.kpis} whatIf={whatIf} />
        </section>
      )}
    </div>
  )
}
