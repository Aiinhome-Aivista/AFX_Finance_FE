import { useEffect, useMemo, useState } from 'react'
import { auth } from '../../api'
import { DRIVERS } from '../../lib/valueModel'

const CUR = { USD: '$', INR: '₹', EUR: '€', GBP: '£', JPY: '¥', CNY: 'CN¥', AUD: 'A$', CAD: 'C$', CHF: 'CHF ', SGD: 'S$' }
// Exactly one baseline request is ever in flight. Asking again for the same company (React's double effect run, a second
// trigger) shares that request; asking for another company cancels the previous one.
let active = null // { key, controller, promise }
export function lookup(name, mode) {
  const key = `${String(name).trim().toLowerCase()}|${mode || ''}`
  if (active && active.key === key) return active.promise
  if (active) active.controller.abort()
  const controller = new AbortController()
  const promise = Promise.resolve().then(() => auth.companyBaseline(name, undefined, controller.signal, mode))
  const mine = { key, controller, promise }
  active = mine
  const done = () => { if (active === mine) active = null } // a finished or failed lookup may be asked for again
  promise.then(done, done)
  return promise
}

const num = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const sym = (cur) => CUR[cur] || `${cur} `
// Figures are shown exactly as the company reports them: no currency conversion.
const shown = (key, v, cur) => {
  if (key === 'revenueM') return cur === 'INR' ? `₹${num(v)} Cr` : `${sym(cur)}${num(v)}M`
  if (key === 'fteCostK') return `${sym(cur)}${num(v)}K`
  if (key === 'costPerInvoice' || key === 'errorCost') return `${sym(cur)}${num(v)}`
  if (key === 'errorRate' || key === 'badDebtPct' || key === 'wacc') return `${num(v)}%`
  return num(v)
}

/** Offers the company's published baseline (official site / filings first, then a public web-search backup, each figure verified word for word) for the Value drivers. It never writes
 *  anything by itself: "Use <year> data" fills the fields (still editable) and "Skip" changes nothing. */
export default function BaselineSuggestion({ name, onUse, onClose, fetcher = lookup }) {
  const [state, setState] = useState({ phase: 'loading', data: null })
  const [year, setYear] = useState(0)

  useEffect(() => {
    let live = true
    setState({ phase: 'loading', data: null })
    const finish = (data) => { if (live) { setState({ phase: 'done', data }); setYear(0) } }
    // Step 1: the official website / filings. Step 2 (only when the server says the core figures are still missing): public web search.
    Promise.resolve().then(() => fetcher(name)).then(
      (primary) => {
        if (!live) return undefined
        if (!primary?.needs_web_fallback) return finish(primary)
        setState({ phase: 'fallback', data: primary })
        return Promise.resolve().then(() => fetcher(name, 'web')).then(finish, () => finish(primary)) // a failing backup keeps the primary result
      },
      () => { if (live) setState({ phase: 'done', data: { status: 'unavailable', years: [] } }) },
    )
    return () => { live = false }
  }, [name, fetcher])

  const years = state.data?.years || []
  const y = years[year]
  const rows = useMemo(() => (y ? DRIVERS.filter((d) => y.drivers?.[d.key]) : []), [y])

  const box = 'mt-4 rounded-xl border border-line bg-surface2 p-4 text-sm text-ink'
  if (state.phase === 'loading') {
    return (
      <div role="status" className={`${box} flex items-center gap-3`}>
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden="true" />
        <span>Let me check official filings and website data for <b>{name}</b>…</span>
      </div>
    )
  }
  if (state.phase === 'fallback') {
    return (
      <div role="status" className={`${box} flex items-center gap-3`} data-testid="baseline-fallback">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-500 border-t-transparent" aria-hidden="true" />
        <span>Official website data incomplete — searching public web sources for <b>{name}</b>…</span>
      </div>
    )
  }
  if (!years.length) {
    const tried = state.data?.fallback?.used
    const why = tried ? {
      unavailable: "The official website data was incomplete, and the public web search could not be read right now.",
      search_failed: "The official website data was incomplete, and the public web search failed.",
    }[state.data.fallback.status] || "I couldn't verify any figures on the official website or in public web sources." : {
      no_official_site: "I couldn't identify an official website for this company.",
      unavailable: 'The lookup is not available right now.',
    }[state.data?.status] || "I couldn't verify any figures on the company's official website or reports."
    return (
      <div role="status" className={`${box} flex items-start justify-between gap-3`}>
        <span>{why} You can enter the figures manually below.</span>
        <button type="button" onClick={onClose} className="shrink-0 text-xs font-semibold text-brand hover:underline">Dismiss</button>
      </div>
    )
  }

  const use = () => {
    const vals = {}
    for (const d of rows) vals[d.key] = String(y.drivers[d.key].value)
    onUse(vals)
    onClose()
  }
  const official = rows.filter((d) => !['benchmark', 'web'].includes(y.drivers[d.key].sourceType))
  const web = rows.filter((d) => y.drivers[d.key].sourceType === 'web')
  const bench = rows.filter((d) => y.drivers[d.key].sourceType === 'benchmark')
  const src = y.drivers[official[0]?.key]?.source_url || state.data.sources?.[0]
  const webSrc = y.drivers[web[0]?.key]?.source_url
  const list = (items, tag) => (
    <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
      {items.map((d) => {
        const m = y.drivers[d.key]
        return (
          <li key={d.key} className="flex flex-wrap justify-between gap-x-2" data-source-type={m.sourceType}>
            <span className="text-mute">{d.label.replace(/\s*\(.*\)$/, '')}</span>
            <span className="font-semibold" title={tag === 'benchmark' ? m.basis : m.derived ? `Calculated from the official statements: ${m.quote}` : m.quote}>
              {shown(d.key, m.value, y.currency)}{m.derived && <span className="font-normal text-mute"> (calculated)</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
  return (
    <div className={box} data-testid="baseline-card">
      <p className="font-semibold">
        Baseline found for {state.data.company || name}
        <span className="ml-2 text-xs font-normal text-mute">{years.length} fiscal year{years.length > 1 ? 's' : ''}: {years.map((v) => v.label).join(', ')}</span>
      </p>
      <div role="tablist" aria-label="Fiscal year" className="mt-3 flex flex-wrap gap-2">
        {years.map((v, i) => (
          <button
            key={v.label} type="button" role="tab" aria-selected={i === year} onClick={() => setYear(i)}
            className={`rounded-lg border px-3 py-1 text-xs font-semibold ${i === year ? 'border-brand bg-brand/15 text-ink' : 'border-line text-mute hover:text-ink'}`}
          >{v.label}</button>
        ))}
      </div>
      <p className="mt-3 text-xs font-bold uppercase tracking-wide text-emerald-500">Verified official figures</p>
      {official.length ? list(official, 'official') : <p className="mt-1 text-xs text-mute">{web.length ? 'None came from the official website for this year.' : 'None of the figures could be verified for this year.'}</p>}
      {official.length > 0 && src && <a href={src} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-semibold text-brand hover:underline">View official source ↗</a>}
      {web.length > 0 && (
        <>
          <p className="mt-3 text-xs font-bold uppercase tracking-wide text-sky-500">Public web sources</p>
          <p className="text-xs text-mute">The official website did not have these. Each figure was found word for word on a public page or report; check the source.</p>
          {list(web, 'web')}
          {webSrc && <a href={webSrc} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-semibold text-brand hover:underline">View web source ↗</a>}
        </>
      )}
      {bench.length > 0 && (
        <>
          <p className="mt-3 text-xs font-bold uppercase tracking-wide text-amber-500">Revenue-scaled benchmarks</p>
          <p className="text-xs text-mute">Not published by the company. Typical enterprise-finance values scaled to this year's official revenue; adjust them to your own numbers.</p>
          {list(bench, 'benchmark')}
        </>
      )}
      <p className="mt-2 text-xs text-mute">Figures are shown in {y.currency} as reported by the company (no currency conversion).</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={use} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90">Use {y.label} Data</button>
        <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface">Skip</button>
      </div>
    </div>
  )
}
