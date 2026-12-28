import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Loader2, Minus, Plus, Send } from 'lucide-react'
import ChatChart from './ChatChart'
import Markdown from './Markdown'
import { analyst } from '../../api'

const pretty = (s) => String(s ?? '').replace(/_/g, ' ')
const cell = (v) => (typeof v === 'number' ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v ?? '—')

function AssistantMessage({ m, onAsk }) {
  const rows = m.table?.rows || []
  return (
    <div className="max-w-[92%] space-y-2 rounded-2xl rounded-tl-sm border border-line bg-surface2 px-4 py-3 text-sm text-ink">
      <Markdown text={m.content} className={m.unanswerable ? 'text-muted' : ''} />
      {m.chart && <ChatChart chart={m.chart} />}
      {rows.length > 1 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-brand">View table ({rows.length} rows)</summary>
          <div className="mt-1 max-h-48 overflow-auto rounded-lg border border-line">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-surface2">
                <tr>{m.table.columns.map((c) => <th key={c} className="px-2 py-1 font-semibold">{pretty(c)}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-line">{r.map((v, j) => <td key={j} className="px-2 py-1">{cell(v)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {m.followUps?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {m.followUps.map((q) => (
            <button key={q} type="button" onClick={() => onAsk(q)} className="rounded-full border border-brand/40 bg-brand/5 px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand/10">
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function AnalystChatDock({ wf, modelName, version }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, busy, open])

  const ask = async (text) => {
    const question = (text ?? input).trim()
    if (!question || busy) return
    setInput('')
    setOpen(true)
    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }))
    setMessages((p) => [...p, { role: 'user', content: question }])
    setBusy(true)
    try {
      const r = await analyst.chat(wf, question, history)
      setMessages((p) => [...p, {
        role: 'assistant', content: r.answer, table: r.table, chart: r.chart,
        followUps: r.follow_ups, unanswerable: r.unanswerable,
      }])
    } catch (e) {
      setMessages((p) => [...p, { role: 'assistant', content: e.message || 'Something went wrong.', unanswerable: true, followUps: [] }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Speak to your data" className="absolute inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur shadow-[0_-6px_24px_rgb(0_0_0/0.08)]">
      <div className="w-full px-4 sm:px-6">
        <div className="flex items-center gap-2.5 py-2">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? 'Collapse chat' : 'Expand chat'}
            className="w-6 h-6 rounded-md bg-surface2 hover:bg-surface border border-line text-ink transition-colors flex items-center justify-center shadow-2xs cursor-pointer"
          >
            {open ? <Minus size={13} /> : <Plus size={13} />}
          </button>
          <h2 className="text-sm font-extrabold text-ink tracking-tight leading-none">
            Speak to your data
          </h2>
          <span className="truncate text-xs text-muted font-medium">{modelName}</span>
        </div>

        {open && (
          <div className="max-h-[48vh] min-h-[160px] space-y-3 overflow-y-auto pb-3" role="log" aria-live="polite">
            {messages.length === 0 && (
              <p className="py-6 text-center text-sm text-muted">
                Ask about the data shown above, e.g. “Which region has the highest net revenue?” or “How did gross sales trend month by month?”
              </p>
            )}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end"><p className="max-w-[80%] rounded-2xl rounded-tr-sm bg-brand px-4 py-2 text-sm text-brand-ink">{m.content}</p></div>
              ) : (
                <AssistantMessage key={i} m={m} onAsk={ask} />
              ),
            )}
            {busy && <p role="status" aria-label="Loading answer" className="flex items-center gap-1 px-1 py-2">
                {[0, 150, 300].map((d) => (
                  <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-brand/70" style={{ animationDelay: `${d}ms` }} />
                ))}
              </p>}
            <div ref={endRef} />
          </div>
        )}

        <form className="flex items-center gap-2 pb-3" onSubmit={(e) => { e.preventDefault(); ask() }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={() => setOpen(true)}
            maxLength={500}
            placeholder="Ask anything about your data..."
            aria-label="Ask a question about the data"
            className="min-w-0 flex-1 rounded-xl border border-line bg-surface2 px-4 py-2.5 text-sm text-ink outline-none focus:border-brand"
          />
          <button type="submit" disabled={busy || !input.trim()} aria-label="Send question" className="btn-primary grid h-10 w-10 place-items-center rounded-xl disabled:opacity-50">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </section>
  )
}
