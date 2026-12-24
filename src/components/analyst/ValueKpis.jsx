import React, { useEffect, useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { fmtNum } from '../../lib/kpiWhatIf'
import { computeValue, DEFAULTS } from '../../lib/financeValueKpis'

const BASIS = {
  actual: ['Actual', 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'],
  annualised: ['Annualised', 'bg-sky-500/10 text-sky-600 border-sky-500/30'],
  estimated: ['Estimated', 'bg-amber-500/10 text-amber-600 border-amber-500/30'],
  override: ['Manual override', 'bg-violet-500/10 text-violet-600 border-violet-500/30'],
}
const key = (wf) => `afx_value_assumptions_${wf}`
const load = (wf) => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(key(wf)) || '{}') } } catch { return { ...DEFAULTS } } }

function Card({ title, it, hint, testId }) {
  const [label, cls] = BASIS[it.basis] || ['Needs data', 'bg-slate-500/10 text-muted border-line']
  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-2xs" data-testid={testId}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{label}</span>
      </div>
      <div className={`mt-2 text-xl font-bold ${it.value == null ? 'text-muted' : 'text-ink'}`}>{it.value == null ? 'Not available' : fmtNum(it.value)}</div>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
      {it.note && <p className="mt-1 text-[11px] text-muted">{it.note}</p>}
      <p className="mt-2 text-[10px] text-muted/80">{it.formula}</p>
    </div>
  )
}

function Field({ label, name, a, set, unit, ph = '' }) {
  return (
    <label className="block text-[11px] font-semibold text-ink">
      {label}
      <div className="relative mt-1">
        <input type="number" min="0" step="any" value={a[name]} placeholder={ph} onChange={(e) => set(name, e.target.value)} aria-label={label}
          className="w-full rounded-lg border border-line bg-surface2 px-2.5 py-1.5 pr-9 font-mono text-xs text-ink focus:border-brand focus:outline-none" />
        {unit && <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted">{unit}</span>}
      </div>
    </label>
  )
}

/** Annual revenue, recurring value bridge, annual savings run rate and net working capital, calculated from the loaded
 *  dataset (`facts`) and editable assumptions; recalculates on every change. */
export default function ValueKpis({ wf, facts, kpis }) {
  const [a, setA] = useState(() => load(wf))
  useEffect(() => { setA(load(wf)) }, [wf])
  const set = (name, v) => setA((p) => { const n = { ...p, [name]: v }; try { localStorage.setItem(key(wf), JSON.stringify(n)) } catch { /* not persisted */ } return n })
  const reset = () => { setA({ ...DEFAULTS }); try { localStorage.removeItem(key(wf)) } catch { /* ignore */ } }
  const r = useMemo(() => computeValue(facts, kpis, a), [facts, kpis, a])
  if (!facts) return null
  return (
    <section className="mb-5" data-testid="value-kpis">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted">Value &amp; working capital</h3>
        <span className="text-[10px] text-muted">{r.period ? `Data period: ${r.period}` : 'Data period unknown'} · amounts in the data's currency</span>
      </div>
      {r.notes.map((n) => <p key={n} className="mb-1 text-[11px] text-amber-600">{n}</p>)}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card testId="vk-revenue" title="Annual revenue" it={r.revenue} hint={r.revenue.basis === 'annualised' ? `Net invoiced over ${r.period}, scaled to 365 days` : undefined} />
        <Card testId="vk-runrate" title="Annual savings · run rate (recurring)" it={r.runRate} />
        <Card testId="vk-cash" title="Cash release · one-time" it={r.cash} hint={r.dso.value != null ? `Current DSO ${Number(r.dso.value).toFixed(1)} days (${r.dso.basis}) vs target ${a.targetDso} days` : undefined} />
      </div>

      <h4 className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-wider text-muted">Recurring value bridge · annual</h4>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card testId="vk-financing" title="Financing avoided" it={r.financing} />
        <Card testId="vk-baddebt" title="Bad debt reduction" it={r.badDebt} />
        <Card testId="vk-effort" title="Collection effort savings" it={r.effort} />
      </div>

      <h4 className="mb-2 mt-4 text-[11px] font-bold uppercase tracking-wider text-muted">Net working capital tied up</h4>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card testId="vk-rec" title="Receivables" it={r.receivables} />
        <Card testId="vk-inv" title="Inventory" it={r.inventory} />
        <Card testId="vk-pay" title="Payables" it={r.payables} />
        <Card testId="vk-nwc" title="Net working capital" it={r.nwc} />
      </div>

      {facts.mapping && Object.keys(facts.mapping).length > 0 && (
        <details className="mt-4 rounded-xl border border-line bg-surface p-4" data-testid="vk-mapping">
          <summary className="cursor-pointer text-xs font-bold text-ink">Detected fields &amp; checks</summary>
          <ul className="mt-2 space-y-1 text-[11px] text-muted">
            {Object.entries(facts.mapping).map(([k, v]) => <li key={k}><span className="font-semibold text-ink">{k}</span> → column {v}</li>)}
            {facts.cogs_source && <li><span className="font-semibold text-ink">COGS</span> → {facts.cogs_source}</li>}
            {(facts.validation || []).map((v) => <li key={v}>✓ {v}</li>)}
          </ul>
        </details>
      )}

      <details className="mt-4 rounded-xl border border-line bg-surface p-4" open>
        <summary className="cursor-pointer text-xs font-bold text-ink">Assumptions</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Target DSO" name="targetDso" a={a} set={set} unit="days" />
          <Field label="WACC" name="wacc" a={a} set={set} unit="%" />
          <Field label="Bad debt reduction" name="badDebtPct" a={a} set={set} unit="%" />
          <Field label="ECL reduction (needs ECL)" name="eclReductionPct" a={a} set={set} unit="%" />
          <Field label="ECL amount" name="eclAmount" a={a} set={set} ph="optional" />
          <Field label="Collection effort saved (direct)" name="effortSaved" a={a} set={set} ph="optional" />
          <Field label="AR FTEs" name="arFtes" a={a} set={set} ph="optional" />
          <Field label="Loaded cost per FTE" name="costPerFte" a={a} set={set} ph="optional" />
          <Field label="Effort saved" name="effortPct" a={a} set={set} unit="%" ph="optional" />
          <Field label="DIO" name="dio" a={a} set={set} unit="days" />
          <Field label="DPO" name="dpo" a={a} set={set} unit="days" />
          <Field label="Annual revenue override" name="annualRevenueOverride" a={a} set={set} ph="from data" />
          <Field label="Current DSO override" name="currentDsoOverride" a={a} set={set} unit="days" ph="from data" />
          <Field label="Annual COGS override" name="annualCogsOverride" a={a} set={set} ph="from data" />
          <Field label="Inventory override" name="inventoryOverride" a={a} set={set} ph="estimated" />
          <Field label="Payables override" name="payablesOverride" a={a} set={set} ph="estimated" />
        </div>
        <button type="button" onClick={reset} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface2">
          <RotateCcw size={12} /> Restore defaults
        </button>
        <p className="mt-2 text-[10px] text-muted">Assumptions are saved in this browser. Receivables, and revenue/COGS when the data has them, come from the uploaded records; inventory and payables are estimated from DIO / DPO unless overridden.</p>
      </details>
    </section>
  )
}
