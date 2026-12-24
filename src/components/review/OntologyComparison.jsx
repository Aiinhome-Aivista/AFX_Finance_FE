import React, { useCallback, useEffect, useRef, useState } from 'react'
import { workspace } from '../../api/kg0'
import useWorkspaceAccess from '../../lib/useWorkspaceAccess'
import { Spinner } from '../common/States'

export const TEMPLATES = {
  kg_temp_1: {
    title: 'Business Input', tone: 'text-emerald-700 dark:text-emerald-400',
    active: 'border-emerald-400 bg-emerald-600 text-white shadow-md shadow-emerald-900/30',
    hover: 'hover:border-emerald-400 hover:bg-emerald-600/20',
  },
  kg_temp_2: {
    title: 'Data Input', tone: 'text-violet-700 dark:text-violet-400',
    active: 'border-sky-300 bg-sky-600 text-white shadow-md shadow-sky-900/30',
    hover: 'hover:border-sky-400 hover:bg-sky-600/20',
  },
}

/** Counts for the five summary cards, across both inputs. An item changed by both counts once per kind.
 *  A "relabelled" link is the same pair of entities whose edge label was swapped (one removed + one added). */
export function summarize(items = [], relationships = []) {
  const keys = Object.keys(TEMPLATES)
  const hasKind = (item, kind) => keys.some((k) => item[k]?.status === kind)
  const pairs = {}
  for (const r of relationships) {
    for (const k of keys) {
      if (r[k] !== 'added' && r[k] !== 'removed') continue
      const pair = `${k}|${r.source_name}|${r.target_name}`
      pairs[pair] = pairs[pair] || { added: [], removed: [] }
      pairs[pair][r[k]].push(r.id)
    }
  }
  const relabelled = new Set()
  for (const p of Object.values(pairs)) if (p.added.length && p.removed.length) [...p.added, ...p.removed].forEach((id) => relabelled.add(id))
  const pairKeys = Object.values(pairs).filter((p) => p.added.length && p.removed.length).length
  return {
    entitiesAdded: items.filter((i) => hasKind(i, 'added')).length,
    entitiesModified: items.filter((i) => hasKind(i, 'changed')).length,
    entitiesRemoved: items.filter((i) => hasKind(i, 'removed')).length,
    linksAdded: relationships.filter((r) => keys.some((k) => r[k] === 'added') && !relabelled.has(r.id)).length,
    linksRelabelled: pairKeys,
  }
}

const list = (v, n = 3) => (v || []).slice(0, n).join(', ') + ((v || []).length > n ? '…' : '')

function structural(item, { has_business = true, has_data = true } = {}) {
  const b = item.kg_temp_1 || { status: 'unchanged' }
  const d = item.kg_temp_2 || { status: 'unchanged' }
  const bs = has_business ? b.status : 'none'
  const ds = has_data ? d.status : 'none'
  const bits = (c) => [c.attributes_added?.length && `new attributes ${list(c.attributes_added)}`,
    c.attributes_removed?.length && `dropped attributes ${list(c.attributes_removed)}`,
    c.formulas_added?.length && `new formulas ${list(c.formulas_added)}`,
    c.formulas_removed?.length && `dropped formulas ${list(c.formulas_removed)}`,
    c.renamed_from && `renamed from “${c.renamed_from}”`].filter(Boolean)
  const detail = (c) => { const x = bits(c); return x.length ? ` (${x.join('; ')})` : '' }
  if (bs === 'unchanged' && ds === 'unchanged') return 'Both inputs keep this entity exactly as the baseline has it, so there is no difference.'
  if (bs === 'none' && ds === 'none') return 'Neither a Business Input nor a Data Input has been provided for this entity yet.'
  if (bs === 'added' && (ds === 'none' || ds === 'unchanged'))
    return `This entity was newly added in the Business Input${ds === 'none' ? ', and no Data Input has been provided yet' : ', but the Data Input does not include it yet'}, so there is nothing on the data side to match it.${detail(b)}`
  if (ds === 'added' && (bs === 'none' || bs === 'unchanged'))
    return `This entity appears only in the Data Input; the Business Input does not mention it yet.${detail(d)}`
  if (bs === 'added' && ds === 'added') return `Both inputs add this entity, but they describe it differently.${detail(b)}`
  if (bs === 'removed' && ds !== 'removed') return `The Business Input removes this entity${ds === 'none' ? '' : ' while the Data Input keeps it'}, so the two sides disagree.`
  if (ds === 'removed' && bs !== 'removed') return `The Data Input removes this entity${bs === 'none' ? '' : ' while the Business Input keeps it'}, so the two sides disagree.`
  if (bs === 'removed' && ds === 'removed') return 'Both inputs remove this entity, so it is dropped from the baseline.'
  if (bs === 'changed' && ds === 'changed') return `Both inputs modify this entity in different ways: Business Input${detail(b) || ' changes its description'}; Data Input${detail(d) || ' changes its description'}.`
  if (bs === 'changed') return `The Business Input modifies this entity${detail(b) || ' (its description or notes)'}${ds === 'none' ? ', and no Data Input has been provided yet.' : ', while the Data Input leaves it unchanged.'}`
  if (ds === 'changed') return `The Data Input modifies this entity${detail(d) || ' (its description or notes)'}${bs === 'none' ? ', and no Business Input has been provided yet.' : ', while the Business Input leaves it unchanged.'}`
  return 'The two inputs treat this entity differently.'
}

const state = (item, { has_business = true, has_data = true } = {}) => ({
  bs: has_business ? (item.kg_temp_1?.status || 'unchanged') : 'none',
  ds: has_data ? (item.kg_temp_2?.status || 'unchanged') : 'none',
})
const noChange = (x) => x === 'none' || x === 'unchanged'

/** The practical business reason behind the mismatch, from the same diff state. */
function reason(item, flags) {
  const { bs, ds } = state(item, flags)
  if (bs === 'unchanged' && ds === 'unchanged') return 'Nothing needs a decision here.'
  if (bs === 'none' && ds === 'none') return 'Add a Business Input or Data Input to see how this entity would change.'
  if (bs === 'added' && noChange(ds)) return 'The business has defined something new that the data has not caught up with, so it cannot be reconciled or reported on until source data is mapped.'
  if (ds === 'added' && noChange(bs)) return 'The data holds information the business view has not described yet, so those figures may lack an agreed definition or owner.'
  if (bs === 'removed' && ds === 'removed') return 'Both sides retire it consistently, so only reports that still use it need checking.'
  if (bs === 'removed' || ds === 'removed') return 'One side treats it as obsolete while the other still relies on it, so reports could disagree until someone decides.'
  if (bs === 'changed' && noChange(ds)) return 'The business has refined the definition but the data still reflects the old one, so results may not match until the data is realigned.'
  if (ds === 'changed' && noChange(bs)) return 'The data reflects a change the business has not confirmed yet, so the reported numbers may drift from the agreed definition.'
  return 'The business definition and the data evidence were prepared separately, so one version has to be accepted to avoid conflicting numbers.'
}

/** Two plain-language sentences on why the two inputs differ: the structural difference, then the business reason. */
export function diffSummary(item, flags = {}) {
  return `${structural(item, flags)} ${reason(item, flags)}`
}

/** Footer note for one side's card, from that side's own diff status. */
export function sideNote(item, template, flags = {}) {
  const { bs, ds } = state(item, flags)
  const mine = template === 'kg_temp_1' ? bs : ds
  const other = template === 'kg_temp_1' ? ds : bs
  const c = item[template] || {}
  const n = `“${item.name}”`
  const fields = [c.attributes_added?.length && `new fields (${list(c.attributes_added)})`, c.formulas_added?.length && `new formulas (${list(c.formulas_added)})`].filter(Boolean).join(' and ')
  const dropped = [c.attributes_removed?.length && `drops ${list(c.attributes_removed)}`, c.formulas_removed?.length && `drops formulas ${list(c.formulas_removed)}`].filter(Boolean).join(' and ')
  const files = (c.data_sources || []).map((x) => x.file).slice(0, 2).join(', ')
  const both = [fields, dropped].filter(Boolean).join(', ')
  const theirs = (template === 'kg_temp_1' ? item.kg_temp_2 : item.kg_temp_1)?.attributes_added
  const miss = theirs?.length ? `the fields (${list(theirs)})` : 'its fields'
  if (template === 'kg_temp_1') {
    if (mine === 'none') return `No Business Input has been provided yet, so there is no business view of ${n} to compare. Once one is added, it will show which rules and attributes the business wants to introduce or change.`
    if (mine === 'added') return `Business side introduces ${n}${fields ? ` with ${fields}` : ''}${noChange(other) ? ', not present in the current data schema' : ''}. This gives the business a defined concept it can track, measure and report on consistently.`
    if (mine === 'changed') return `Business side updates ${n}${both ? `, adding ${both}` : ', changing how it is described'}. The aim is to keep the definition aligned with how the business now measures and controls it.`
    if (mine === 'removed') return `Business side retires ${n} from the baseline. The business no longer wants this concept tracked or reported, so anything that relied on it needs review.`
    return `Business side keeps ${n} as the baseline defines it. No new rule, concept or attribute is being introduced here, so the business requirement matches the current definition.`
  }
  if (mine === 'none') return `No data has been connected yet, so ${n} has no source fields mapped. Until files are added, there is no evidence on the data side to confirm the business definition.`
  if (mine === 'added') return `Data side brings in ${n}${files ? ` from ${files}` : ''}${fields ? ` with ${fields}` : ''}. The business view does not describe it yet, so these figures lack an agreed definition and owner.`
  if (mine === 'changed') return `Data side updates ${n}${both ? `, adding ${both}` : ''}${files ? `, backed by ${files}` : ''}. These changes come from the source data rather than a business decision, so they may not match the agreed requirement.`
  if (mine === 'removed') return `Data side no longer carries ${n}. The source data has nothing to report for it, so any business use of it would be unsupported.`
  return other === 'added'
    ? `Data side remains on the existing baseline without ${n} mapping or source fields yet. It therefore cannot support the new business requirement until ${miss} are mapped to source data.`
    : `Data side keeps ${n} as the baseline defines it, with no new fields or mappings. It matches the business view, so nothing needs to be aligned.`
}

const COUNTERS = [
  ['entitiesAdded', 'entities added', 'text-emerald-600 dark:text-emerald-400'],
  ['entitiesModified', 'entities modified', 'text-amber-600 dark:text-amber-300'],
  ['entitiesRemoved', 'entities removed', 'text-red-600 dark:text-red-400'],
  ['linksAdded', 'links added', 'text-sky-600 dark:text-sky-400'],
  ['linksRelabelled', 'links relabelled', 'text-violet-600 dark:text-violet-400'],
]

const STATUS = {
  added: ['Added', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'],
  changed: ['Modified', 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'],
  removed: ['Removed', 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'],
  unchanged: ['No change', 'bg-surface2 text-muted border-line'],
}

function Badge({ status }) {
  const [label, cls] = STATUS[status] || STATUS.unchanged
  return <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cls}`}>{label}</span>
}

function List({ label, values, tone }) {
  if (!values?.length) return null
  return (
    <div className={`font-mono break-words ${tone}`}>
      <b>{label}:</b> {values.join(', ')}
    </div>
  )
}

export function Side({ template, change, available, note, company }) {
  const { title, tone } = TEMPLATES[template]
  return (
    <div className="min-h-[120px] rounded-xl border border-line/60 bg-surface/80 p-4 space-y-2 text-xs leading-relaxed min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className={`font-bold ${tone}`}>
          {title}
        </span>
        <Badge status={change.status} />
      </div>

      {!available && <p className="text-muted">No {title.toLowerCase()} yet.</p>}
      {available && change.status === 'unchanged' && <p className="text-muted">Keeps the baseline as it is.</p>}
      {available && template === 'kg_temp_1' && company?.nodes_added > 0 && change.status === 'unchanged' && (
        <p data-testid="company-context" className="text-ink">
          Business context from the company's official website and annual report: {company.nodes_added} entities
          {company.sample?.length > 0 && <> (e.g. {company.sample.join(', ')})</>}.
        </p>
      )}
      {change.status === 'removed' && <p className="text-ink">This entity is removed.</p>}
      {change.renamed_from && <div className="text-ink font-semibold">Renamed from “{change.renamed_from}”</div>}
      {change.definition?.to && <p className="text-ink">{change.definition.to}</p>}
      <List label="+ Attributes" values={change.attributes_added} tone="text-emerald-700 dark:text-emerald-400" />
      <List label="− Attributes" values={change.attributes_removed} tone="text-bad" />
      <List label="+ Formulas" values={change.formulas_added} tone="text-emerald-700 dark:text-emerald-400" />
      <List label="− Formulas" values={change.formulas_removed} tone="text-bad" />
      {change.notes_changed && <p className="text-ink">Notes updated.</p>}
      {!change.data_explanation && change.data_sources?.map((s, i) => (
        <div key={i} className="text-ink">
          <b>Backed by</b> {s.file}
          {s.columns?.length > 0 && <span className="font-mono text-muted"> ({s.columns.join(', ')})</span>}
        </div>
      ))}
      {template === 'kg_temp_2' && change.data_explanation ? (
        <p data-testid="data-explanation" className="mt-3 border-t border-line/60 pt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
          {change.data_explanation}
        </p>
      ) : note && (
        <p data-testid={`side-note-${template}`} className="mt-3 border-t border-line/60 pt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
          {note}
        </p>
      )}
    </div>
  )
}

/** Which version to accept, plus a note. Saves on choice, on Enter and when the note loses focus. */
export function Resolution({ itemId, saved, onSave, label }) {
  const { readOnly } = useWorkspaceAccess() // published by someone else: the decisions can be read, not changed
  const [choice, setChoice] = useState(saved?.choice || '')
  const [note, setNote] = useState(saved?.note || '')
  const [state, setState] = useState('')
  const stored = useRef({ choice: saved?.choice || '', note: saved?.note || '' })
  const queue = useRef(Promise.resolve())

  const save = (next) => {
    if (next.choice === stored.current.choice && next.note === stored.current.note) return
    stored.current = next
    setState('Saving…')
    // one request at a time, so an older save can never land after a newer one
    queue.current = queue.current
      .then(() => onSave(itemId, next))
      .then(
        () => setState('Saved'),
        (e) => {
          stored.current = { choice: null, note: null }
          setState(`Not saved: ${e.message}`)
        },
      )
  }

  return (
    <div className="space-y-3 text-[11px] border-t border-line/60 pt-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-bold text-ink">Resolution</span>
        {Object.entries(TEMPLATES).map(([key, t]) => (
          <button
            key={key}
            type="button"
            aria-pressed={choice === key}
            disabled={readOnly}
            onClick={() => {
              const next = choice === key ? '' : key
              setChoice(next)
              save({ choice: next, note: note.trim() })
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold cursor-pointer transition hover:-translate-y-px hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${choice === key
              ? t.active
              : `border-emerald-500/40 bg-slate-800 text-slate-100 shadow-sm ${t.hover}`
              }`}
          >
            <span aria-hidden="true" className={`inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px] leading-none ${choice === key ? 'border-white bg-white text-slate-900' : 'border-slate-400'}`}>
              {choice === key ? '✓' : ''}
            </span>
            Accept {t.title}
          </button>
        ))}
        {readOnly && <span data-testid="resolution-readonly" className="text-muted">Read-only</span>}
        <span role="status" className={state.startsWith('Not saved') ? 'text-bad' : 'text-muted'}>{state}</span>
      </div>
      <textarea
        rows={2}
        maxLength={2000}
        value={note}
        aria-label={`Resolution notes for ${label}`}
        readOnly={readOnly}
        placeholder="Which version should be accepted, and why? Add resolution notes…"
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => save({ choice, note: note.trim() })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            save({ choice, note: note.trim() })
          }
        }}
        className="min-h-[56px] w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      />
    </div>
  )
}

const IMPACT_SECTIONS = [
  ['financial_impact', 'Financial & P&L impact'],
  ['ripple_effect', 'Downstream & cross-model ripple effect'],
  ['governance_recommendation', 'Governance & control recommendation'],
]

/** Business impact, fetched the first time it is opened: the backend writes it from this change's own facts. */
export function BusinessImpact({ model, itemId, domain }) {
  const [state, setState] = useState({ status: 'idle' })

  const [open, setOpen] = useState(true) // expanded by default; the toggle still collapses it

  const load = () => {
    setState({ status: 'loading' })
    workspace.reviewImpact(model, itemId, domain).then(
      (impact) => setState({ status: 'ready', impact }),
      (e) => setState({ status: 'error', message: e.message }),
    )
  }

  useEffect(() => {
    if (open && state.status === 'idle') load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer py-1 text-xs font-semibold text-muted hover:text-ink">Business impact</summary>
      <div className="mt-3 rounded-xl border border-line bg-surface p-5 text-sm leading-relaxed" aria-live="polite">
        {state.status === 'loading' && (
          <p role="status" className="flex items-center gap-2.5 text-muted">
            <span aria-hidden="true" data-testid="impact-spinner" className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-emerald-500/30 border-t-emerald-500" />
            <span className="animate-pulse">Analysing what this change means for your finance operations…</span>
          </p>
        )}
        {state.status === 'error' && (
          <p className="text-bad">
            Could not write the impact: {state.message}{' '}
            <button type="button" onClick={() => { setError(''); setData(null); load() }} className="underline cursor-pointer">Retry</button>
          </p>
        )}
        {state.status === 'ready' && (
          <div className="space-y-2.5">
            <p className="rounded-lg border-l-4 border-emerald-500 bg-emerald-500/10 px-4 py-3 text-base font-semibold leading-snug text-ink">
              {state.impact.executive_summary}
            </p>
            {IMPACT_SECTIONS.map(([key, title]) => (
              <div key={key}>
                <h4 className="text-sm font-bold text-ink">{title}</h4>
                <p className="text-ink/90">{state.impact[key]}</p>
              </div>
            ))}
            {state.impact.source === 'composed' && (
              <p className="pt-1 text-[11px] text-muted">The AI assistant was unavailable, so this was written from the change details directly.</p>
            )}
          </div>
        )}
      </div>
    </details>
  )
}

/** Placeholder for the counters and the first difference card. Also shown while the Data Input side is still being built. */
function ResultsSkeleton() {
  const bar = (w, h = 'h-3') => <div className={`${h} ${w} rounded-md bg-surface2`} />
  return (
    <div className="animate-pulse space-y-5" data-testid="results-skeleton">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex flex-col items-center gap-2 rounded-xl border border-line px-3 py-3.5">{bar('w-10', 'h-7')}{bar('w-20')}</div>
        ))}
      </div>
      {bar('w-64')}
      <div className="space-y-4 rounded-2xl border border-line p-5">
        <div className="flex items-center gap-2"><div className="h-2.5 w-2.5 rounded-full bg-surface2" />{bar('w-40', 'h-4')}</div>
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-stretch">
          {[0, 1].map((i) => (
            <React.Fragment key={i}>
              {i === 1 && <div className="hidden self-center md:block">{bar('w-4')}</div>}
              <div className="space-y-2.5 rounded-xl border border-line p-4">
                <div className="flex justify-between">{bar('w-24')}<div className="h-5 w-16 rounded-full bg-surface2" /></div>
                {bar('w-full')}{bar('w-11/12')}{bar('w-4/5')}{bar('w-2/3')}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Placeholder with the same shape as the loaded comparison (strip, note, five counters, one difference card). */
function ComparisonSkeleton() {
  const bar = (w, h = 'h-3') => <div className={`${h} ${w} rounded-md bg-surface2`} />
  return (
    <div role="status" aria-busy="true" aria-label="Loading comparison" data-testid="comparison-skeleton" className="animate-pulse space-y-5">
      <span className="sr-only">Loading comparison… reading both ontologies</span>
      <div className="flex flex-wrap items-center gap-2">
        <div className="h-7 w-32 rounded-lg bg-surface2" /><div className="h-7 w-36 rounded-lg bg-surface2" />
        <div className="flex flex-col items-center gap-1"><div className="h-7 w-40 rounded-lg bg-surface2" /><div className="h-2 w-4 rounded bg-surface2" /><div className="h-7 w-36 rounded-lg bg-surface2" /></div>
        <div className="h-7 w-28 rounded-lg bg-surface2" />
      </div>
      <div className="space-y-2 rounded-lg border border-line p-3">{bar('w-full')}{bar('w-4/5')}</div>
      <ResultsSkeleton />
    </div>
  )
}

/** KG 1 (base template) -> KG 2 (company graph) -> KG 3 (Business Input) VS KG 4 (Data Input), both branched from KG 2. */
function VersionStrip({ data }) {
  const box = (label, name, on = true) => (
    <span className={`rounded-lg border px-2.5 py-1 ${on ? 'border-line bg-surface2/60 text-ink' : 'border-dashed border-line text-muted'}`}>
      <b>{label}</b> · {name}
    </span>
  )
  return (
    <div data-testid="version-strip" className="flex flex-wrap items-center gap-2 text-[11px]">
      {box('KG 1', 'Base template')}
      <span className="text-muted">→</span>
      {box('KG 2', 'Company graph', data.base_source !== 'reference')}
      <span className="text-muted">→</span>
      <span className="flex flex-col items-center gap-0.5">
        {box('KG 3', 'Business Input', data.has_business !== false)}
        <span className="text-[10px] font-extrabold tracking-widest text-muted" aria-label="versus">VS</span>
        {box('KG 4', 'Data Input', data.has_data !== false)}
      </span>
      <span className="text-muted">→</span>
      {box('Final', 'Published')}
    </div>
  )
}

export default function OntologyComparison({ model, domain }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    if (!model) return
    workspace.comparison(model).then(
      (res) => {
        setData(res)
        setError('')
      },
      (e) => setError(e.message),
    )
  }, [model])

  useEffect(() => { setData(null); setError('') }, [model]) // a different workspace: show the loader, not the previous one
  useEffect(load, [load])

  useEffect(() => {
    if (!data?.building) return undefined
    const timer = setTimeout(load, 4000)
    return () => clearTimeout(timer)
  }, [data, load])

  const onSave = async (itemId, comment) => {
    const res = await workspace.saveReviewComment({ model, item_id: itemId, ...comment })
    setData((d) => ({ ...d, review_comments: { ...d.review_comments, [itemId]: res.comment } }))
  }

  const items = data?.items || []
  const relationships = data?.relationships || []
  const comments = data?.review_comments || {}
  const counts = summarize(items, relationships)
  const resolved = [...items, ...relationships].filter((i) => comments[i.id]).length

  return (
    <section className="card p-6 border border-line mt-6 mb-8 space-y-5">
      <div>
        <h2 className="font-semibold text-sm text-ink">Compare Business Input-based Ontology vs Data Input-based Ontology</h2>
        {model && <p className="text-xs text-muted">{model.replace(/_/g, ' ')}</p>}
      </div>

      {data && <VersionStrip data={data} />}

      {!model && <p className="text-sm text-muted">Open a saved workspace to compare its two ontologies.</p>}
      {error && (
        <p className="text-sm text-bad">
          Could not load the comparison: {error}{' '}
          <button type="button" onClick={load} className="underline cursor-pointer">Retry</button>
        </p>
      )}
      {model && !data && !error && <ComparisonSkeleton />}

      {data && (
        <>
          {data.building && (
            <p role="status" className="flex items-center gap-3 rounded-lg border border-line bg-surface2/40 p-3.5 text-sm text-ink">
              <span className="shrink-0 text-[#10b981]"><Spinner size={24} /></span>
              Still reading your data files. The Data Input side will fill in automatically.
            </p>
          )}
          {data.base_source === 'reference' && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-ink">
              This workspace has no company graph (KG 2) yet, so both sides are compared against the standard reference ontology.
            </p>
          )}
          {data.company_research?.nodes_added > 0 && (
            <p data-testid="company-research" className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-xs leading-relaxed text-ink">
              Company research from {data.company_research.company || 'the company'}'s official website and annual report already added{' '}
              <b>{data.company_research.nodes_added}</b> entities and <b>{data.company_research.edges_added}</b> links to the starting graph
              ({Object.entries(data.company_research.groups || {}).map(([g, n]) => `${n} ${g.toLowerCase()}`).join(', ')}). Both inputs start from them, so
              they are not listed as differences below.
            </p>
          )}
          {data.building ? <ResultsSkeleton /> : (<>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="summary-cards">
            {COUNTERS.map(([key, label, tone]) => (
              <div key={key} className="rounded-xl border border-line bg-surface2/40 px-3 py-2.5 text-center">
                <div className={`text-2xl font-bold ${tone}`}>{counts[key]}</div>
                <div className="text-[11px] text-muted">{label}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink">
            <b>{items.length}</b> entity differences · <b>{relationships.length}</b> relationship differences · <b>{resolved}</b> with a resolution
          </p>
          {!items.length && !relationships.length && !data.building && (
            <p className="text-sm text-muted">No differences between the two ontologies.</p>
          )}
          </>)}

          {!data.building && items.map((item) => (
            <article key={item.id} className="rounded-2xl border border-line bg-surface2/40 p-6 space-y-5 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: item.color }} />
                <h3 className="text-base font-semibold text-ink">{item.name}</h3>
                {item.conflict && (
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    Changed by both
                  </span>
                )}
              </div>
              {/* Baseline section hidden (commented out) on the Review page:
              {item.base?.definition && (
                <p className="text-xs text-muted leading-relaxed"><b className="text-ink">Baseline:</b> {item.base.definition}</p>
              )}
              */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-4">
                <Side template="kg_temp_1" change={item.kg_temp_1} available={data.has_business} note={sideNote(item, 'kg_temp_1', data)} company={data.company_research} />
                <span className="self-center justify-self-center text-[10px] font-black uppercase text-muted">vs</span>
                <Side template="kg_temp_2" change={item.kg_temp_2} available={data.has_data} note={sideNote(item, 'kg_temp_2', data)} />
              </div>
              <p data-testid="diff-summary" className="rounded-lg border border-line/60 bg-surface/60 px-4 py-3 text-sm leading-relaxed text-ink">
                <b>Why they differ:</b> {diffSummary(item, data)}
              </p>
              {/* Business impact section hidden (commented out) on the Review page:
              <BusinessImpact model={model} itemId={item.id} domain={domain} />
              */}
              <Resolution itemId={item.id} label={item.name} saved={comments[item.id]} onSave={onSave} />
            </article>
          ))}

          {!data.building && relationships.length > 0 && (
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-ink">
                Relationship differences ({relationships.length})
              </summary>
              <ul className="mt-2 space-y-2">
                {relationships.map((r) => {
                  const text = `${r.source_name} — ${r.label} → ${r.target_name}`
                  return (
                    <li key={r.id} className="rounded-xl border border-line bg-surface2/30 p-3 space-y-2">
                      <div className="font-mono text-[11px] text-ink break-words">{text}</div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        {Object.entries(TEMPLATES).map(([key, t]) => (
                          <div key={key} className="flex flex-wrap items-center gap-1.5">
                            <span className={`font-bold ${t.tone}`}>{t.title}</span>
                            <Badge status={r[key] || 'unchanged'} />
                          </div>
                        ))}
                      </div>
                      {/* Business impact section hidden (commented out) on the Review page:
                      <BusinessImpact model={model} itemId={r.id} domain={domain} />
                      */}
                      <Resolution itemId={r.id} label={text} saved={comments[r.id]} onSave={onSave} />
                    </li>
                  )
                })}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}
