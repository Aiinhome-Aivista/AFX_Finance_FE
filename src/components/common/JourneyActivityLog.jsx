import React from 'react'
import { Bot, ExternalLink, FileSpreadsheet, User } from 'lucide-react'

function formatBytes(bytes) {
  if (!bytes) return '0 B'
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 3)
  return `${parseFloat((bytes / 1024 ** i).toFixed(1))} ${sizes[i]}`
}

export const when = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

function Shell({ step, children, summary }) {
  return (
    <section className="rounded-xl border border-line bg-surface2/30 p-3.5 space-y-2.5" data-testid={`journey-step-${step.key}`}>
      <div className="min-w-0">
        <strong className="text-xs font-semibold text-ink">{step.label} — {step.title}</strong>
        {summary && <p className="text-[11px] text-muted mt-0.5">{summary}</p>}
      </div>
      {children}
    </section>
  )
}

function TemplateStep({ s }) {
  const sum = s.done
    ? `${s.company ? `${s.company} · ` : ''}Scope: ${s.scope}${s.generated_at ? ` · researched ${when(s.generated_at)}` : ''}`
    : 'The company template has not been generated yet.'
  return (
    <Shell step={s} summary={sum}>
      {s.done && (
        <div className="space-y-2 text-xs text-ink">
          <p>
            <b>{s.nodes_added}</b> company-specific node{s.nodes_added === 1 ? '' : 's'} and <b>{s.edges_added}</b> link{s.edges_added === 1 ? '' : 's'} added to the template.
          </p>
          {s.node_names?.length > 0 && (
            <p className="text-[11px] text-muted" data-testid="company-node-names">
              Nodes: {s.node_names.join(', ')}
            </p>
          )}
          {s.sources?.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold text-ink">Sources read</p>
              <ul className="mt-1 space-y-1">
                {s.sources.map((x) => (
                  <li key={x.url} className="flex items-center gap-1.5 text-[11px] min-w-0">
                    <ExternalLink size={11} className="shrink-0 text-brand" />
                    <a href={x.url} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline truncate" title={x.url}>{x.url}</a>
                    <span className="shrink-0 text-muted">· {x.kind}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[11px] text-muted">No official pages were read for this company.</p>
          )}
          {s.gaps?.length > 0 && <p className="text-[11px] text-muted">Not found: {s.gaps.join(', ')}.</p>}
        </div>
      )}
    </Shell>
  )
}

function BusinessStep({ s }) {
  const asked = s.questions || []
  const answered = asked.filter((q) => q.answer).length
  const sum = asked.length
    ? `${asked.length} question${asked.length === 1 ? '' : 's'} asked · ${answered} answered${s.rules_applied ? ` · ${s.rules_applied} change${s.rules_applied === 1 ? '' : 's'} applied to the ontology` : ''}`
    : null
  return (
    <Shell step={s} summary={sum}>
      {asked.length > 0 && (
        <div className="space-y-2.5 border-t border-line/60 pt-2.5" data-testid="qa-thread">
          {asked.map((q, i) => (
            <div key={i} className="space-y-1.5">
              <div className="flex gap-2 items-start">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-surface2 text-brand border border-line"><Bot size={12} /></span>
                <p className="rounded-2xl rounded-tl-sm border border-brand/30 bg-brand/5 px-3 py-2 text-xs text-ink whitespace-pre-wrap">{q.question}</p>
              </div>
              {q.answer && (
                <div className="flex gap-2 flex-row-reverse items-start">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand text-white"><User size={12} /></span>
                  <p className="rounded-2xl rounded-tr-sm bg-brand text-white px-3 py-2 text-xs whitespace-pre-wrap">
                    {q.answer}
                    {q.at && <span className="block text-[10px] text-white/75 mt-1 text-right">{when(q.at)}</span>}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {s.proposals?.length > 0 && (
        <div className="border-t border-line/60 pt-2.5 space-y-1">
          <p className="text-[11px] font-semibold text-ink">Ontology updates from the chat</p>
          {s.proposals.map((p, i) => (
            <p key={i} className="text-[11px] text-muted"><b className="text-ink">{p.title}</b>{p.summary ? `: ${p.summary}` : ''}</p>
          ))}
        </div>
      )}
    </Shell>
  )
}

function FileList({ files }) {
  if (!files?.length) return null
  return (
    <div className="space-y-1.5 border-t border-line/60 pt-2.5">
      {files.map((f, i) => (
        <div key={f.id || i} className="rounded-lg border border-line bg-surface p-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet size={14} className="shrink-0 text-emerald-500" />
            <span className="font-semibold text-ink truncate" title={f.original_name}>{f.original_name}</span>
          </div>
          <p className="text-[10px] text-muted mt-0.5">
            {formatBytes(f.size_bytes)}{f.created_at ? ` · uploaded ${when(f.created_at)}` : ''}
          </p>
          {f.mapped_entities?.length > 0 && <p className="text-[10px] text-muted mt-0.5">Mapped to: {f.mapped_entities.join(', ')}</p>}
        </div>
      ))}
    </div>
  )
}

function DataStep({ s }) {
  const sum = s.files_count
    ? `${s.files_count} file${s.files_count === 1 ? '' : 's'} uploaded on the Data Input page · ${formatBytes(s.total_bytes)} in total${s.building ? ' · mapping to entities in progress' : ''}`
    : 'No data files have been uploaded on the Data Input page yet.'
  return (
    <Shell step={s} summary={sum}>
      <FileList files={s.files} />
    </Shell>
  )
}

function ReviewStep({ s }) {
  const sum = s.differences
    ? `${s.differences} difference${s.differences === 1 ? '' : 's'} found (${s.entities} entit${s.entities === 1 ? 'y' : 'ies'}, ${s.relationships} relationship${s.relationships === 1 ? '' : 's'}) · ${s.resolved} resolved · ${s.pending} pending${s.template ? ` · base template: ${s.template === 'kg_temp_1' ? 'Business Input' : 'Data Input'}` : ''}`
    : 'No differences between the Business Input and Data Input have been found yet.'
  return (
    <Shell step={s} summary={sum}>
      {s.decisions?.length > 0 && (
        <ul className="space-y-1 border-t border-line/60 pt-2.5">
          {s.decisions.map((d, i) => (
            <li key={i} className="text-[11px] text-muted">
              <b className="text-ink">{d.item}</b> — {d.decision}{d.note ? ` (“${d.note}”)` : ''}{d.at ? ` · ${when(d.at)}` : ''}
            </li>
          ))}
        </ul>
      )}
      {s.pending_items?.length > 0 && (
        <p className="text-[11px] text-muted border-t border-line/60 pt-2">Still to decide: {s.pending_items.join(', ')}</p>
      )}
    </Shell>
  )
}

function FinalizeStep({ s }) {
  const files = s.files_count
    ? `${s.files_count} file${s.files_count === 1 ? '' : 's'} uploaded on the Finalize page · ${formatBytes(s.total_bytes)} in total`
    : '0 files uploaded on the Finalize page'
  const sum = s.done
    ? `Finalized ${when(s.finalized_at)}${s.template ? ` · base template: ${s.template === 'kg_temp_1' ? 'Business Input' : 'Data Input'}` : ''} · ${files}`
    : `Pending — finalize the knowledge graph on the Finalize page · ${files}`
  return (
    <Shell step={s} summary={sum}>
      <FileList files={s.files} />
    </Shell>
  )
}

const VIEWS = { template: TemplateStep, business_input: BusinessStep, data_input: DataStep, review: ReviewStep, finalize: FinalizeStep }

export default function JourneyActivityLog({ steps = [] }) {
  return (
    <div className="space-y-3" data-testid="journey-activity-log">
      {steps.map((s) => {
        const View = VIEWS[s.key]
        return View ? <View key={s.key} s={s} /> : null
      })}
    </div>
  )
}
