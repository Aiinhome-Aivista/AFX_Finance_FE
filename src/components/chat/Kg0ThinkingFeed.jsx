import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Loader2, Sparkles } from 'lucide-react'

/** **bold** only; everything else is rendered as plain text (content comes from public web sources). */
const rich = (text) =>
  String(text).split('**').map((part, i) => (i % 2 ? <strong key={i} className="text-ink">{part}</strong> : part))

export default function Kg0ThinkingFeed({ kg0 }) {
  const { status, thoughts, error, companyName, graph, generate } = kg0
  const endRef = useRef(null)
  const streaming = status === 'streaming'

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [thoughts.length])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 text-brand font-bold text-sm">
        <Sparkles size={16} />
        <span>Finance Data Assistant</span>
      </div>

      {streaming && (
        <div role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-brand/30 bg-brand/10 p-2.5 text-xs font-semibold text-ink">
          <Loader2 size={14} className="shrink-0 animate-spin text-brand" />
          <span>Scraping {companyName ? `${companyName}'s` : 'the company\'s'} annual report and comparing it with the finance template…</span>
        </div>
      )}

      {status === 'ready' && (
        <div className="mt-3 text-xs leading-relaxed text-muted">
          {companyName ? (
            <>
              <p>I can research <strong className="text-ink">{companyName}</strong> on public sources and add it to this workspace&apos;s business model.</p>
              <button type="button" className="btn-primary btn-sm mt-3" onClick={generate}>Research my company</button>
            </>
          ) : (
            <>
              <p>I don&apos;t have your organisation&apos;s details yet. Complete your company profile and I can build your business model from public information.</p>
              <Link to="/company-profile" className="btn-primary btn-sm mt-3 inline-block">Complete company profile</Link>
            </>
          )}
        </div>
      )}

      <ol className="mt-3 space-y-2" aria-live="polite">
        {thoughts.map((t, i) => {
          const active = streaming && i === thoughts.length - 1
          return (
            <li key={i} className="flex gap-2 rounded-xl border border-line bg-surface2/50 p-2.5 text-xs leading-relaxed text-muted">
              {active
                ? <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin text-brand" />
                : <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-brand" />}
              <span className="whitespace-pre-line">{rich(t)}</span>
            </li>
          )
        })}
      </ol>
      {streaming && <p className="mt-2 text-[11px] text-muted animate-pulse">Thinking…</p>}

      {status === 'done' && graph && (
        <div className="mt-3 text-xs text-muted">
          {thoughts.length === 0 && (
            <p className="mb-2">The business model for <strong className="text-ink">{graph.company}</strong> is shown on the graph. Click any node to inspect it.</p>
          )}
          {graph.sources?.length > 0 && (
            <>
              <p className="font-semibold text-ink">Sources</p>
              <ul className="mt-1 space-y-0.5">
                {graph.sources.filter((s) => /^https?:\/\//i.test(s)).map((s) => (
                  <li key={s}><a className="text-brand hover:underline break-all" href={s} target="_blank" rel="noopener noreferrer">{s}</a></li>
                ))}
              </ul>
            </>
          )}
          <button type="button" className="btn-ghost btn-sm mt-3" onClick={generate}>Research again</button>
        </div>
      )}

      {status === 'error' && (
        <div className="mt-3 text-xs">
          <p role="alert" className="text-bad">{error}</p>
          <button type="button" className="btn-primary btn-sm mt-2" onClick={generate}>Try again</button>
        </div>
      )}
      <div ref={endRef} />
    </div>
  )
}
