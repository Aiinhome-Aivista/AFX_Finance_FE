import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  SkipForward,
  Sparkles,
  User,
  Zap,
} from 'lucide-react'
import { Spinner, Loading } from '../common/States'
import ConfirmDialog from '../common/ConfirmDialog'
import useWorkspaceAccess from '../../lib/useWorkspaceAccess'
import { chat, graphs } from '../../api'

// [MODEL-EVAL | 2026-11-28 12:05 IST] Model Eval runs inside this chatbox (no separate window): the backend evaluates
// every answer before it reaches the K graph; the reply text carries held changes + fixes, and this chip shows the verdict.
const EVAL_STYLE = {
  pass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  warn: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/35',
  fail: 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/35',
  blocked: 'bg-red-600/15 text-red-800 dark:text-red-300 border-red-600/45',
}
// [MODEL-EVAL | 2026-11-28 12:40 IST] plain-language labels for non-technical users (score only in the tooltip)
const EVAL_LABEL = {
  pass: 'Quick check: all good',
  warn: 'Quick check: a few notes',
  fail: 'Quick check: some changes not added',
  blocked: 'Quick check: not saved',
}
function EvalChip({ evalMeta }) {
  const s = evalMeta.summary || {}
  return (
    <span className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-1.5 text-[10px] text-muted">
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${EVAL_STYLE[evalMeta.verdict] || EVAL_STYLE.warn}`}
        title={`Model Eval score ${evalMeta.score}/100`}
      >
        <ShieldCheck size={11} />
        {EVAL_LABEL[evalMeta.verdict] || 'Quick check'}
      </span>
      <span>
        {s.ops_approved ?? 0} added{s.ops_held ? ` · ${s.ops_held} not added` : ''}
      </span>
    </span>
  )
}
import { useToast } from '../../context/ToastContext'
import { useWorkflow } from '../../context/WorkflowContext'

const KIND_LABEL = {
  question: 'Question',
  ack: 'Acknowledgment',
  decision: 'Session Decision',
  proposal: 'Change Proposal',
  node_qa: 'Entity Analysis',
  intro: 'Welcome',
  system: 'System',
  telemetry: 'Finance Data Assistant',
  gap_summary: 'Gap Analysis',
}

function formatCleanContent(text) {
  if (!text || typeof text !== 'string') return ''
  return text
    // Replace raw unicode escape representations if any (e.g. \ud83d)
    .replace(/\\u[0-9a-fA-F]{4}/g, (match) => {
      try {
        return JSON.parse(`"${match}"`)
      } catch {
        return ''
      }
    })
    // Remove emojis & symbol sequences
    .replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
    // Normalize smart curly quotes, dashes, and bullets
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/[—–]/g, '-')
    // Clean KG technical terms from existing stored conversation history
    .replace(/\bKG1 entities\b/gi, 'baseline entities')
    .replace(/\bKG1 core nodes\b/gi, 'baseline core nodes')
    .replace(/\(KG2 Evolution\)/gi, '')
    .replace(/\(KG2\)/gi, '')
    .replace(/\bwith KG1\b/gi, 'with the baseline model')
    .replace(/\bKG1\b/g, 'Baseline')
    .replace(/\bKG2\b/g, 'Gap Analysis')
    // Strip markdown bold asterisks: **text** -> text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[ \t]*\*[ \t]+/gm, '- ')
    // Replace technical terms KG1 / KG2 / KG0 with user-friendly domain terminology
    .replace(/\bGap Analysis \(KG2 Evolution\) Complete\b/gi, 'Gap Analysis Complete')
    .replace(/\(KG2 Evolution\)/gi, '')
    .replace(/\(KG2\)/gi, '')
    .replace(/\bwith KG1\b/gi, 'with your core domain model')
    .replace(/\bacross (\d+) KG1 entities\b/gi, 'across $1 entities')
    .replace(/\bKG1 entities\b/gi, 'entities')
    .replace(/\bKG1\b/g, 'Domain Model')
    .replace(/\bKG2\b/g, 'Telemetry Analysis')
    .replace(/\bKG0\b/g, 'Reference Model')
    .trim()
}

export default function ChatPanel({
  slug,
  domainName,
  snap,
  setSnap,
  askNode,
  nodeName,
  onProposal,
  onGraphUpdate,
  onAnsweringChange,
  locked,
  disabledReason,
  onSwitchToDetails,
  onNextToUpload,
  isUploadOpen,
  parsingProgress,
}) {
  const toast = useToast()
  const { updateDomainWorkflow } = useWorkflow()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [showReopenConfirm, setShowReopenConfirm] = useState(false)
  const [unlockedLocally, setUnlockedLocally] = useState(false)
  const [mode, setMode] = useState('answer')
  const [wittyDialogue, setWittyDialogue] = useState(null)
  const end = useRef(null)

  const isEffectivelyLocked = locked && !unlockedLocally
  const { readOnly } = useWorkspaceAccess() // published by someone else: explore only

  useEffect(() => {
    if (!locked) {
      setUnlockedLocally(false)
    }
  }, [locked])

  const doReopen = async () => {
    try {
      setReopening(true)
      await graphs.reopen(slug)
      setUnlockedLocally(true)
      setShowReopenConfirm(false)
      toast.success('Model successfully unlocked!')
      if (updateDomainWorkflow) {
        updateDomainWorkflow(slug, {
          isFinalized: false,
          isGapMode: false,
          viewMode: 'chat',
        })
      }
      const updatedSnap = await chat.get(slug).catch(() => null)
      if (updatedSnap && setSnap) {
        setSnap(updatedSnap)
      }
      if (onGraphUpdate) {
        onGraphUpdate({ reopened: true })
      }
    } catch (err) {
      toast.error(err.message || 'Failed to unlock model')
    } finally {
      setReopening(false)
    }
  }

  // Interactive witty bot updates while parsing data (MOM Step 4)
  useEffect(() => {
    if (!parsingProgress?.fileName) return

    const { fileName } = parsingProgress
    setWittyDialogue({
      text: `Let me read your data and do a deep dive into “${fileName}”...`,
      sub: 'Scanning document headers & schemas',
      step: 1,
    })

    const t1 = setTimeout(() => {
      setWittyDialogue({
        text: `Crunching through rows and formulas... I don't even have a coffee break!`,
        sub: 'Parsing table dimensions and identifiers',
        step: 2,
      })
    }, 2200)

    const t2 = setTimeout(() => {
      setWittyDialogue({
        text: `Cross-referencing telemetry columns with your core business model and rules...`,
        sub: 'Correlating with Finance ontology',
        step: 3,
      })
    }, 4500)

    const t3 = setTimeout(() => {
      setWittyDialogue({
        text: `Data parsing complete for “${fileName}”! Synthesizing Gap Analysis...`,
        sub: 'Ready for discrepancy review',
        step: 4,
      })
      // fetch persisted telemetry message from backend
      chat.get(slug).then(setSnap).catch(() => { })
    }, 7000)

    const t4 = setTimeout(() => {
      setWittyDialogue(null)
    }, 12000)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      clearTimeout(t3)
      clearTimeout(t4)
    }
  }, [parsingProgress?.timestamp, parsingProgress?.fileName, slug, setSnap])

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [snap?.messages?.length, wittyDialogue])

  useEffect(() => {
    if (askNode) {
      setMode('ask')
    }
  }, [askNode])

  const merge = (r) => {
    setSnap((s) => ({ ...r, messages: [...(s?.messages || []), ...r.messages] }))
    // [MODEL-EVAL | 2026-11-28 12:05 IST] flag held changes; details are in the chatbot's reply in this chatbox
    const ev = r?.model_eval
    if (ev && (ev.summary?.ops_held > 0 || ev.verdict === 'blocked')) {
      toast.error(`${ev.summary?.ops_held || 0} change(s) were not added — the chatbot reply explains why.`)
    }
    if (r?.graph_updated || r?.graph) {
      onGraphUpdate?.(r)
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('afx_journey_refresh'))
    }
  }

  const run = async (fn, after) => {
    setBusy(true)
    try {
      const r = await fn()
      after?.(r)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const start = () => run(() => chat.start(slug), (r) => {
    setSnap(r)
    if (r?.graph_updated || r?.graph) onGraphUpdate?.(r)
  })

  const handleDecision = (action) => {
    run(
      () => chat.decision(slug, action),
      (r) => {
        merge(r)
      }
    )
  }

  const send = (e) => {
    e?.preventDefault()
    const msg = text.trim()
    if (!msg) return
    setText('')
    const isAnsweringQuestion = mode === 'answer' && !!activeSnap?.open_question
    if (isAnsweringQuestion) {
      onAnsweringChange?.(true)
    }
    if (mode === 'ask' && askNode) {
      run(() => chat.askNode(slug, askNode, msg), merge)
    } else if (isAnsweringQuestion) {
      run(
        () => chat.answer(slug, msg),
        (r) => {
          merge(r)
          onAnsweringChange?.(false)
        }
      ).catch(() => onAnsweringChange?.(false))
    } else {
      run(() => chat.message(slug, msg, askNode), merge)
    }
  }

  const skip = () => {
    onAnsweringChange?.(true)
    run(
      () => chat.answer(slug, 'skip'),
      (r) => {
        merge(r)
        onAnsweringChange?.(false)
      }
    ).catch(() => onAnsweringChange?.(false))
  }

  const propose = () =>
    run(
      () => chat.propose(slug),
      (r) => {
        merge(r)
        if (r.proposal) {
          onProposal?.(r.proposal)
          toast.success('Generated proposed changes. Ready for review!')
        } else {
          toast.success('Your answers align with the reference graph — no structural changes needed.')
        }
      }
    )

  const activeSnap = snap || {
    conversation_id: null,
    messages: [],
    open_question: null,
    progress: { answered: 0, planned: 0, plan_complete: false },
    pending_change_count: 0,
    engine: 'Assistant',
    llm_enabled: false,
  }

  useEffect(() => {
    if (snap !== null && !activeSnap.conversation_id && !busy && slug) {
      start()
    }
  }, [snap, activeSnap.conversation_id, busy, slug])

  // If conversation is being started, show compact loading
  if (!activeSnap.conversation_id) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center bg-surface">
        <Loading label="Opening chat…" className="text-xs" />
      </div>
    )
  }

  const q = activeSnap.open_question
  const isComplete = Boolean(activeSnap.progress?.plan_complete && !q)
  const answeredCount = activeSnap.progress?.answered || 0

  return (
    <div className="flex h-full flex-col bg-surface/90 text-ink">
      {/* Sub-Header: Progress and status */}
      <div className="border-b border-line/70 px-4 py-2.5 bg-surface2/30">
        <div className="flex items-center justify-between text-xs text-muted">
          <div className="flex items-center gap-1.5 font-medium">
            {isComplete ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Domain Discovery Complete
                <span className="ml-1 text-muted font-normal text-[11px]">
                  ({answeredCount} {answeredCount === 1 ? 'question' : 'questions'} explored)
                </span>
              </span>
            ) : activeSnap.awaiting_session_decision ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                Session Check: Continue or Proceed?
              </span>
            ) : q ? (
              <>
                <span className="text-ink">Domain Discovery:</span>
                <span className="text-brand font-semibold">
                  Question #{answeredCount + 1}
                </span>
                <span className="text-muted text-[11px] font-normal">
                  (Context-driven)
                </span>
              </>
            ) : (
              <span className="text-ink font-semibold">Domain Discovery Active</span>
            )}
          </div>

          {activeSnap.pending_change_count > 0 && (
            <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[10px] font-bold text-warn border border-warn/30">
              {activeSnap.pending_change_count} change(s) proposed
            </span>
          )}
        </div>

        {/* Micro progress bar */}
        <div className="mt-2 h-1.5 w-full rounded-full bg-surface2 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${isComplete
              ? 'w-full bg-emerald-500'
              : 'bg-gradient-to-r from-brand to-indigo-500'
              }`}
            style={{ width: isComplete ? '100%' : `${Math.min(95, Math.max(20, (answeredCount + 1) * 20))}%` }}
          />
        </div>

        {/* Status indicator (Model Ready) */}
        {(isComplete || answeredCount >= 1) && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-500/30 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 font-semibold truncate">
              <CheckCircle2 size={14} className="text-[#10b981] shrink-0" />
              <span className="truncate">
                {isComplete ? 'Discovery Complete · Model Ready' : 'Nuances Captured · Model Ready'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Messages Thread */}
      <div className="scroll-thin flex-1 space-y-3.5 overflow-y-auto p-4" role="log" aria-live="polite" data-genie="chat-thread">
        {activeSnap.messages.map((m, idx) => {
          const isUser = m.role === 'user'
          const isDecisionMsg = m.kind === 'decision' || m.meta?.awaiting_session_decision
          const isTelemetry = m.kind === 'telemetry'

          return (
            <div key={m.id} className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}>
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-xl text-xs font-semibold shadow-2xs ${isUser
                  ? 'bg-brand text-white shadow-brand/20'
                  : isTelemetry
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-surface2 text-brand border border-line'
                  }`}
              >
                {isUser ? <User size={14} /> : isTelemetry ? <Sparkles size={14} className="text-[#10b981]" /> : <Bot size={14} />}
              </span>

              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-2xs ${isUser
                  ? 'bg-brand text-white rounded-tr-sm'
                  : isDecisionMsg
                    ? 'border-2 border-brand/50 bg-brand/10 text-ink rounded-tl-sm'
                    : isTelemetry
                      ? 'border border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25 rounded-tl-sm text-ink shadow-xs'
                      : m.kind === 'question'
                        ? 'border border-brand/40 bg-brand/5 rounded-tl-sm text-ink'
                        : 'border border-line/70 bg-surface2/70 text-ink rounded-tl-sm'
                  }`}
              >
                {KIND_LABEL[m.kind] && !isUser && (
                  <span
                    className={`mb-1 block text-[10px] font-bold uppercase tracking-wider ${isTelemetry ? 'text-emerald-700 dark:text-emerald-400' : 'text-brand'
                      }`}
                  >
                    {KIND_LABEL[m.kind]}
                    {m.meta?.followup ? ' · Follow-up' : m.meta?.repeated ? ' · Please Answer' : ''}
                  </span>
                )}
                <span className="whitespace-pre-wrap">{formatCleanContent(m.content || m.text)}</span>
                {/* [MODEL-EVAL | 2026-11-28 12:05 IST] verdict for the changes derived from this input */}
                {!isUser && m.meta?.model_eval?.verdict && (m.meta.model_eval.summary?.ops_total > 0 || m.meta.model_eval.summary?.fails > 0) && (
                  <EvalChip evalMeta={m.meta.model_eval} />
                )}
              </div>
            </div>
          )
        })}

        {/* Live Witty Dialogue Stream while parsing data (MOM Step 4) */}
        {wittyDialogue && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs shadow-sm transition-all duration-300 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                <Sparkles size={14} className="text-[#10b981] animate-spin" />
                <span>Finance Data Assistant</span>
              </div>
              <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/25 font-semibold">
                Deep Dive Step {wittyDialogue.step} of 4
              </span>
            </div>
            <p className="font-medium text-ink leading-relaxed">
              "{wittyDialogue.text}"
            </p>
            <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted">
              <span className="italic">{wittyDialogue.sub}</span>
              <div className="flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#10b981]" />
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-medium">Crunching</span>
              </div>
            </div>
          </div>
        )}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted pl-9">
            <Spinner size={14} />
            <span>Analyzing ontology & phrasing response…</span>
          </div>
        )}

        <div ref={end} />
      </div>

      {/* Bottom Controls & Input */}
      <div className="border-t border-line/70 p-3 bg-surface/95">
        <div className="space-y-2">
          {/* Context chip if a node is selected */}
          {askNode && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-brand/10 border border-brand/25 px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <Zap size={13} className="text-brand shrink-0" />
                <span className="text-muted">Target:</span>
                <span className="font-semibold text-brand truncate">{nodeName || askNode}</span>
              </div>
              {onSwitchToDetails && (
                <button
                  onClick={onSwitchToDetails}
                  className="text-[11px] font-semibold text-brand hover:underline shrink-0 cursor-pointer"
                >
                  View specs →
                </button>
              )}
            </div>
          )}

          {/* Session decision quick banner if awaiting decision */}
          {activeSnap.awaiting_session_decision && !isComplete && (
            <div data-genie="session-decision" className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs">
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                Ready to proceed, or continue exploring?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy || readOnly}
                  onClick={() => handleDecision('continue')}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink hover:text-brand transition cursor-pointer disabled:opacity-50"
                >
                  Continue
                </button>
                <button
                  type="button"
                  disabled={busy || readOnly}
                  onClick={() => handleDecision('proceed')}
                  className="rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand/90 transition cursor-pointer shadow-2xs disabled:opacity-50"
                >
                  Proceed
                </button>
              </div>
            </div>
          )}

          {/* Mode selection chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* <button
                type="button"
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer border ${
                  mode === 'chat' || (!q && mode !== 'ask')
                    ? 'bg-brand text-white border-brand shadow-2xs font-semibold'
                    : 'border-line bg-surface2 text-muted hover:text-ink'
                }`}
                onClick={() => setMode('chat')}
              >
                Graph Copilot
              </button> */}

            {/* {q && (
              <button
                type="button"
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer border ${mode === 'answer'
                  ? 'bg-brand text-white border-brand shadow-2xs font-semibold'
                  : 'border-line bg-surface2 text-muted hover:text-ink'
                  }`}
                onClick={() => setMode('answer')}
              >
                Answer
              </button>
            )} */}

            {/* <button
                type="button"
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer border ${mode === 'ask'
                    ? 'bg-brand text-white border-brand shadow-2xs font-semibold'
                    : 'border-line bg-surface2 text-muted hover:text-ink'
                  }`}
                onClick={() => setMode('ask')}
                disabled={!askNode}
                title={askNode ? '' : 'Click an entity on the graph first'}
              >
                {askNode ? `Ask about “${nodeName || askNode}”` : 'Ask selected node'}
              </button> */}

            {q && (
              <button
                type="button"
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-line bg-surface2 px-2.5 py-1 text-[11px] font-medium text-muted hover:text-ink cursor-pointer disabled:opacity-40"
                onClick={skip}
                disabled={busy || !q}
                title="Skip this question"
                data-genie="skip"
              >
                <SkipForward size={11} /> Skip
              </button>
            )}
          </div>

          {/* Input Form */}
          {readOnly ? (
            <p data-testid="chat-readonly" className="rounded-xl border border-line bg-surface2/50 px-3 py-2.5 text-xs text-muted">
              This workspace is published and read-only. You can read the conversation, but new messages are turned off.
            </p>
          ) : (
          <form onSubmit={send} className="relative flex items-stretch gap-2">
            <textarea
              className="input min-h-[46px] max-h-32 flex-1 resize-none rounded-xl border border-line bg-surface px-3 py-2 text-xs sm:text-[13px] text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand shadow-2xs"
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={4000}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  send(e)
                }
              }}
              placeholder={
                mode === 'ask'
                  ? `Ask about ${nodeName || 'this entity'}…`
                  : mode === 'answer' && q
                    ? 'Share your inputs..'
                    : 'Ask a question or describe your process…'
              }
              disabled={busy}
              aria-label="Message the assistant"
              data-genie="chat-input" // [GENIE | 2026-12-08 16:30 IST] guide anchor
            />

            <button
              type="submit"
              className="grid w-11 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-sm transition hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
              disabled={busy || !text.trim()}
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          </form>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={showReopenConfirm}
        title="Re-open and unlock this model for editing?"
        confirmLabel="Confirm Unlock"
        busy={reopening}
        onCancel={() => setShowReopenConfirm(false)}
        onConfirm={doReopen}
      >
        <p className="text-xs text-ink leading-relaxed">
          Your uploaded telemetry and files will remain safely preserved.
        </p>
      </ConfirmDialog>
    </div>
  )
}
