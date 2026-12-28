import React from 'react'
import { fmtNum } from '../../lib/kpiWhatIf'

const STEPS = [['identify', '1 · Identify'], ['exploit', '2 · Exploit'], ['subordinate', '3 · Subordinate'], ['elevate', '4 · Elevate'], ['repeat', '5 · Repeat']]

/** Theory of Constraints reading of the live KPIs: the one limit that ties up the most cash, and the five focusing steps for it. */
export default function ConstraintCard({ constraint }) {
  if (!constraint) return null
  const ok = constraint.status === 'identified'
  const top = constraint.constraint
  return (
    <section className="mb-5 rounded-xl border border-line bg-surface p-4 shadow-2xs" data-testid="constraint-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">Biggest constraint · Theory of Constraints</h3>
          <div className={`mt-1 text-xl font-bold ${ok ? 'text-ink' : 'text-muted'}`}>{ok ? constraint.display : 'Insufficient Data'}</div>
          {ok && <p className="text-[11px] text-muted">{fmtNum(top.amount)} affected{top.share_of_ar != null ? ` · about ${top.share_of_ar}% of open receivables` : ''}</p>}
        </div>
        {ok && constraint.ranking?.length > 1 && (
          <ul className="text-[11px] text-muted" data-testid="constraint-ranking">
            {constraint.ranking.map((r, i) => <li key={r.key}><span className="font-semibold text-ink">{i + 1}. {r.name}</span> · {fmtNum(r.amount)}</li>)}
          </ul>
        )}
      </div>
      {!ok && (
        <p className="mt-2 text-[11px] text-muted">{constraint.message}{constraint.missing?.length > 0 && <> Missing: {constraint.missing.join('; ')}.</>}</p>
      )}
      {ok && (
        <ol className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
          {STEPS.map(([k, label]) => (
            <li key={k} className="rounded-lg border border-line bg-surface2 p-2.5 text-[11px] text-muted">
              <div className="mb-1 font-bold uppercase tracking-wide text-brand">{label}</div>
              {constraint.steps[k]}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
