/**
 * Genie — context-aware, real-time interactive assistant (bottom-right corner).
 *
 * [GENIE | Created 2026-12-08 16:30 IST, reworked 2026-12-08 17:10 IST (+05:30)]
 *
 * Rendered once for the whole app by <GenieProvider/>, which tells it:
 *   guide    — where the user is and the single next step (re-computed from live page state)
 *   ack      — a reaction to the action the user just performed
 *   activity — recent actions ("What you've done")
 *
 * Behaviour
 *   - LIVE COACHING (default on): when the user pauses, Genie points at the exact control to click next — a
 *     pulsing ring + short callout, without blocking the page. It hides while the user types or clicks, re-appears
 *     after a pause, nudges again if the user seems stuck, and points at the right control when the user tries
 *     something that isn't available yet.
 *   - REACTIONS: short bubble confirming what just happened ("Added to your list! Now click it on the right").
 *   - PANEL: progress, next step with "Show me" / "Do it" buttons, recent activity, tour, common questions.
 *   - SPOTLIGHT / TOUR: dims the page and walks through the key controls step by step.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  Map as MapIcon,
  MousePointerClick,
  Radar,
  X,
} from 'lucide-react'
import GenieAvatar from './GenieAvatar' // [GENIE | 2026-12-08 17:50 IST] animated character

const LS_KEY = 'afx_genie_v1'
const loadPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY)) || {}
  } catch {
    return {}
  }
}
const savePrefs = (p) => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(p))
  } catch {
    /* ignore */
  }
}

const findTarget = (t) => {
  if (!t) return null
  const el = document.querySelector(`[data-genie="${t}"]`)
  return el && el.getClientRects().length > 0 ? el : null
}

/** Follows an element's position on screen (scroll, resize, layout changes). */
function useTrackedRect(target, key, scroll) {
  const [rect, setRect] = useState(null)
  const [missing, setMissing] = useState(false)
  useLayoutEffect(() => {
    const el = findTarget(target)
    if (!el) {
      setMissing(true)
      setRect(null)
      return undefined
    }
    setMissing(false)
    if (scroll) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
    let raf
    const tick = () => {
      const r = el.getBoundingClientRect()
      setRect((p) =>
        p && p.top === r.top && p.left === r.left && p.width === r.width && p.height === r.height
          ? p
          : { top: r.top, left: r.left, width: r.width, height: r.height },
      )
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [target, key, scroll])
  return { rect, missing }
}

function calloutPos(rect, cw, ch = 150) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (!rect) return { top: vh / 2 - 60, left: vw / 2 - cw / 2 }
  const below = rect.top + rect.height + 18
  const top = below + ch < vh ? below : Math.max(12, rect.top - 18 - ch)
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - cw / 2), vw - cw - 12)
  return { top, left }
}

/* --------------------------------------------------------------------------------- spotlight / tour (dims) */
function Spotlight({ spot, onClose, onNext, onPrev }) {
  const { rect, missing } = useTrackedRect(spot.target, spot.key, true)
  const ref = useRef(null)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const onDown = (e) => {
      if (!spot.tour && ref.current && !ref.current.contains(e.target)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown, true)
    }
  }, [onClose, spot.tour])
  const pad = 6
  const cw = Math.min(300, window.innerWidth - 24)
  const pos = calloutPos(rect, cw)
  return createPortal(
    <div className="fixed inset-0 z-[70] pointer-events-none" data-genie-ui>
      {rect ? (
        <div
          className="absolute rounded-xl border-2 border-brand transition-all duration-200"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.55), 0 0 0 6px rgba(16, 185, 129, 0.25)',
          }}
        >
          <span className="absolute -inset-1 rounded-xl border-2 border-brand/60 animate-ping" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-black/40" />
      )}
      <div
        ref={ref}
        role="dialog"
        aria-label={spot.title || 'Genie tip'}
        className="pointer-events-auto absolute rounded-2xl border border-brand/40 bg-surface p-3.5 shadow-2xl"
        style={{ ...pos, width: cw }}
      >
        <div className="flex items-start gap-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/10">
            <GenieAvatar size={34} mood="talk" />
          </span>
          <div className="min-w-0">
            {spot.title && <p className="text-[13px] font-bold text-ink">{spot.title}</p>}
            <p className="mt-0.5 text-xs leading-relaxed text-ink/85">
              {missing ? 'That part isn’t on the screen right now. Try again after the page changes.' : spot.text}
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold text-muted">
            {spot.tour ? `Step ${spot.index + 1} of ${spot.total}` : 'Press Esc to close'}
          </span>
          <div className="flex items-center gap-1.5">
            {spot.tour && spot.index > 0 && (
              <button type="button" className="btn-ghost btn-sm text-[11px] px-2.5 py-1" onClick={onPrev}>
                Back
              </button>
            )}
            {spot.tour && spot.index < spot.total - 1 ? (
              <button type="button" className="btn-primary btn-sm text-[11px] px-2.5 py-1" onClick={onNext}>
                Next
              </button>
            ) : (
              <button type="button" className="btn-primary btn-sm text-[11px] px-2.5 py-1" onClick={onClose}>
                Got it
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* --------------------------------------------------------------------------------- coach mark (non-blocking) */
function CoachMark({ coach, onDo, onDismiss }) {
  const { rect } = useTrackedRect(coach.target, coach.key, false)
  if (!rect) return null
  const pad = 5
  const cw = Math.min(260, window.innerWidth - 24)
  const pos = calloutPos(rect, cw, 120)
  const above = pos.top < rect.top
  return createPortal(
    <div className="fixed inset-0 z-[65] pointer-events-none" data-genie-ui>
      <div
        className="absolute rounded-xl border-2 border-amber-400 transition-all duration-200"
        style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, boxShadow: '0 0 0 4px rgba(251,191,36,0.25), 0 0 24px rgba(251,191,36,0.45)' }}
      >
        <span className="absolute -inset-1 rounded-xl border-2 border-amber-400/70 animate-ping" />
      </div>
      <div
        role="status"
        className="pointer-events-auto absolute rounded-xl border border-amber-400/50 bg-surface p-2.5 shadow-2xl"
        style={{ ...pos, width: cw }}
      >
        <span
          className={`absolute left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-amber-400/50 bg-surface ${above ? '-bottom-1.5 border-b border-r' : '-top-1.5 border-l border-t'}`}
        />
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          <GenieAvatar size={18} mood="talk" /> {coach.kicker || 'Next step'}
        </p>
        <p className="mt-0.5 text-[12px] font-bold text-ink">{coach.title}</p>
        {coach.text && <p className="mt-0.5 text-[11px] leading-snug text-ink/80 line-clamp-3">{coach.text}</p>}
        <div className="mt-2 flex items-center justify-end gap-1.5">
          <button type="button" className="btn-ghost btn-sm text-[10.5px] px-2 py-0.5" onClick={onDismiss}>
            Hide
          </button>
          {coach.doIt && (
            <button type="button" className="btn-primary btn-sm text-[10.5px] px-2 py-0.5" onClick={onDo}>
              {coach.doIt.label}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

const TONE = {
  ok: 'border-emerald-500/40',
  info: 'border-brand/40',
  warn: 'border-amber-400/60',
}

const ago = (t) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  return m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`
}

/* --------------------------------------------------------------------------------- Genie */
export default function GenieGuide({ guide, pageKey, onAction, ack, activity = [], describeActivity, getIdleMs, isTyping, title = 'Genie' }) {
  const prefs = useRef(loadPrefs())
  const [open, setOpen] = useState(() => !prefs.current.seen)
  const [coachOn, setCoachOn] = useState(prefs.current.coach !== false)
  const [offset, setOffset] = useState(prefs.current.offset || { right: 20, bottom: 20 })
  const [spot, setSpot] = useState(null)
  const [coach, setCoach] = useState(null)
  const [bubble, setBubble] = useState(null)
  const [unseen, setUnseen] = useState(false)
  const [openTip, setOpenTip] = useState(null)
  const [showAllActivity, setShowAllActivity] = useState(false)
  const drag = useRef(null)
  const coachState = useRef({ stepId: null, since: Date.now(), shows: 0, dismissed: new Set() })
  const coachRef = useRef(null)
  coachRef.current = coach

  const step = guide?.step
  const persist = (patch) => {
    prefs.current = { ...prefs.current, ...patch }
    savePrefs(prefs.current)
  }
  useEffect(() => {
    if (open) persist({ seen: true })
  }, [open])

  // ---------------------------------------------------------------- step changes
  useEffect(() => {
    if (!step?.id) return
    const cs = coachState.current
    if (cs.stepId !== step.id) {
      const first = cs.stepId === null
      cs.stepId = step.id
      cs.since = Date.now()
      cs.shows = 0
      setCoach(null)
      if (!first && !open && step.id !== 'loading') setUnseen(true)
    }
  }, [step?.id, open])

  // ---------------------------------------------------------------- reactions to user actions
  useEffect(() => {
    if (!ack) return undefined
    setBubble(ack)
    // tried something that isn't available yet -> point at what to do instead, right away
    if (ack.point && coachOn && step) {
      setCoach({ key: Date.now(), target: ack.point, kicker: 'Do this first', title: step.title, text: step.text, doIt: step.actions?.find((a) => a.action) })
    }
    const t = setTimeout(() => setBubble((b) => (b?.id === ack.id ? null : b)), 5000)
    return () => clearTimeout(t)
  }, [ack?.id])

  // ---------------------------------------------------------------- live coaching loop
  useEffect(() => {
    if (!coachOn) {
      setCoach(null)
      return undefined
    }
    const iv = setInterval(() => {
      const cs = coachState.current
      if (!step?.target || step.id === 'loading' || open || spot) return
      if (isTyping?.()) {
        setCoach(null)
        return
      }
      const idle = getIdleMs ? getIdleMs() : 99999
      const onStep = Date.now() - cs.since
      if (cs.dismissed.has(step.id) || !findTarget(step.target)) return
      if (coachRef.current) return // already pointing; it hides itself when the user clicks
      // first hint after a short pause; repeat after longer pauses (max 4); a "stuck" nudge after 40s on one step
      const wait = cs.shows === 0 ? 2500 : 12000
      if (idle < wait || cs.shows >= 4) return
      cs.shows += 1
      setCoach({
        key: Date.now(),
        target: step.target,
        kicker: onStep > 40000 ? 'Need a hand?' : 'Next step',
        title: step.title,
        text: step.text,
        doIt: step.actions?.find((a) => a.action),
      })
    }, 700)
    return () => clearInterval(iv)
  }, [coachOn, step, open, spot, getIdleMs, isTyping])

  // hide the coach mark as soon as the user clicks anything (they're acting); it can come back after a pause
  useEffect(() => {
    if (!coach) return undefined
    const onDown = (e) => {
      if (e.target.closest?.('[data-genie-ui]')) return
      setCoach(null)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [coach])

  // page changed -> drop anything pointing at the old page
  useEffect(() => {
    setCoach(null)
    setSpot(null)
  }, [pageKey])

  const showMe = useCallback((target, text, titleText) => {
    setCoach(null)
    setSpot({ key: Date.now(), target, text, title: titleText })
  }, [])

  const runAction = (a) => {
    setUnseen(false)
    setCoach(null)
    if (a.action) {
      onAction?.(a.action)
    } else if (a.target) {
      setOpen(false)
      showMe(a.target, step?.text, step?.title)
    }
  }

  const startTour = () => {
    const tour = guide?.tour || []
    if (!tour.length) return
    setOpen(false)
    setSpot({ key: Date.now(), tour: true, index: 0, total: tour.length, ...tour[0] })
  }
  const moveTour = (d) =>
    setSpot((s) => {
      const tour = guide?.tour || []
      const index = Math.min(Math.max(0, s.index + d), tour.length - 1)
      return { key: Date.now(), tour: true, index, total: tour.length, ...tour[index] }
    })

  // ---------------------------------------------------------------- drag the launcher
  const onPointerDown = (e) => {
    drag.current = { x: e.clientX, y: e.clientY, start: offset, moved: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
    if (d.moved) {
      setOffset({
        right: Math.min(Math.max(8, d.start.right - dx), window.innerWidth - 80),
        bottom: Math.min(Math.max(8, d.start.bottom - dy), window.innerHeight - 100),
      })
    }
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.moved) persist({ offset })
    else {
      setOpen((o) => !o)
      setUnseen(false)
      setBubble(null)
    }
  }

  if (!guide) return null
  const vw = window.innerWidth
  const vh = window.innerHeight
  const side = offset.right < vw / 2 ? { right: offset.right } : { left: Math.max(8, vw - offset.right - 64) }
  const nearTop = offset.bottom > vh / 2
  const floatPos = nearTop ? { ...side, top: vh - offset.bottom + 8 } : { ...side, bottom: offset.bottom + 92 }
  // [GENIE | 2026-12-08 17:50 IST] the character's mood follows what Genie is doing
  const launcherMood = open ? 'happy' : bubble || coach || unseen ? 'talk' : 'idle'
  const recent = showAllActivity ? activity.slice(0, 12) : activity.slice(0, 4)

  return (
    <div data-genie-ui>
      {/* Reaction bubble */}
      {bubble && !open && (
        <div
          className={`fixed z-[56] w-[270px] rounded-2xl border bg-surface p-3 shadow-2xl ${TONE[bubble.tone] || TONE.info}`}
          style={floatPos}
          role="status"
          aria-live="polite"
        >
          <button type="button" className="absolute right-2 top-2 text-muted hover:text-ink cursor-pointer" onClick={() => setBubble(null)} aria-label="Dismiss">
            <X size={13} />
          </button>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
            <Radar size={11} className="text-brand" /> Genie noticed
          </p>
          <p className="mt-1 pr-3 text-[12px] leading-relaxed text-ink">{bubble.text}</p>
        </div>
      )}

      {/* Panel */}
      {open && (
        <div
          className="fixed z-[56] flex max-h-[74vh] w-[350px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
          style={floatPos}
          role="dialog"
          aria-label="Genie assistant"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line bg-gradient-to-r from-brand/15 to-transparent px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span
                className="genie-badge grid h-10 w-10 place-items-center rounded-xl shadow-sm"
              >
                <GenieAvatar size={38} mood="happy" />
              </span>
              <div>
                <p className="text-[13px] font-bold leading-tight text-ink">{title}</p>
                <p className="text-[10.5px] text-muted">
                  Watching: <span className="font-semibold text-ink/80">{guide.pageLabel}</span>
                </p>
              </div>
            </div>
            <button type="button" className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink cursor-pointer" onClick={() => setOpen(false)} aria-label="Hide Genie panel">
              <X size={14} />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-3.5 scroll-thin">
            {/* Journey */}
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">You are here</p>
              <ol className="flex items-start">
                {guide.journey.map((j, i) => (
                  <li key={j.id} className="flex flex-1 flex-col items-center text-center">
                    <div className="flex w-full items-center">
                      <span className={`h-0.5 flex-1 ${i === 0 ? 'opacity-0' : j.status === 'todo' ? 'bg-line' : 'bg-brand'}`} />
                      <span
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-bold ${j.status === 'done' ? 'bg-brand text-white' : j.status === 'current' ? 'border-2 border-brand bg-brand/15 text-brand ring-4 ring-brand/15' : 'border border-line bg-surface2 text-muted'}`}
                      >
                        {j.status === 'done' ? <Check size={11} /> : i + 1}
                      </span>
                      <span className={`h-0.5 flex-1 ${i === guide.journey.length - 1 ? 'opacity-0' : guide.journey[i + 1].status === 'todo' ? 'bg-line' : 'bg-brand'}`} />
                    </div>
                    <span className={`mt-1 text-[9.5px] leading-tight ${j.status === 'current' ? 'font-bold text-brand' : 'text-muted'}`}>{j.label}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Next step */}
            {step && (
              <div className="rounded-xl border border-brand/30 bg-brand/5 p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-brand">
                  <MousePointerClick size={12} /> What to do now
                </p>
                <p className="mt-1 text-[13px] font-bold text-ink">{step.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink/85">{step.text}</p>
                {step.actions?.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {step.actions.map((a) => (
                      <button key={a.label} type="button" className={`${a.primary ? 'btn-primary' : 'btn-ghost'} btn-sm text-[11px] px-2.5 py-1`} onClick={() => runAction(a)}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {guide.hint && (
              <p className="flex gap-1.5 rounded-lg border border-line bg-surface2/50 p-2 text-[11px] leading-relaxed text-ink/85">
                <Lightbulb size={13} className="mt-0.5 shrink-0 text-amber-500" />
                {guide.hint}
              </p>
            )}

            {/* Live coaching toggle */}
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">Live coaching</span>
                <span className="block text-[10.5px] text-muted">Point at the next thing to click when I see you pause</span>
              </span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-[rgb(var(--brand))]"
                checked={coachOn}
                onChange={(e) => {
                  setCoachOn(e.target.checked)
                  persist({ coach: e.target.checked })
                }}
              />
            </label>

            {/* Recent activity */}
            {activity.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  <Activity size={11} /> What you’ve done
                </p>
                <ul className="space-y-1">
                  {recent.map((a) => (
                    <li key={a.t} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`truncate ${a.disabled ? 'text-amber-600 dark:text-amber-400' : 'text-ink/85'}`}>{describeActivity?.(a)}</span>
                      <span className="shrink-0 text-[10px] text-muted">{ago(a.t)}</span>
                    </li>
                  ))}
                </ul>
                {activity.length > 4 && (
                  <button type="button" className="mt-1 text-[10.5px] font-semibold text-brand hover:underline cursor-pointer" onClick={() => setShowAllActivity((v) => !v)}>
                    {showAllActivity ? 'Show less' : 'Show more'}
                  </button>
                )}
              </div>
            )}

            {guide.tour?.length > 0 && (
              <button type="button" onClick={startTour} className="flex w-full items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 text-left hover:bg-surface2 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <MapIcon size={14} className="text-brand" /> Take a quick tour of this page
                </span>
                <span className="text-[10px] text-muted">{guide.tour.length} steps</span>
              </button>
            )}

            {guide.tips?.length > 0 && (
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">Common questions</p>
                <ul className="divide-y divide-line/60 rounded-xl border border-line">
                  {guide.tips.map((t, i) => (
                    <li key={t.q}>
                      <button type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-ink hover:bg-surface2/60 cursor-pointer" onClick={() => setOpenTip(openTip === i ? null : i)} aria-expanded={openTip === i}>
                        {t.q}
                        {openTip === i ? <ChevronDown size={13} className="text-muted" /> : <ChevronRight size={13} className="text-muted" />}
                      </button>
                      {openTip === i && (
                        <div className="px-3 pb-2.5">
                          <p className="text-[11.5px] leading-relaxed text-ink/80">{t.a}</p>
                          {t.target && (
                            <button
                              type="button"
                              className="mt-1.5 text-[11px] font-semibold text-brand hover:underline cursor-pointer"
                              onClick={() => {
                                setOpen(false)
                                showMe(t.target, t.a, t.q)
                              }}
                            >
                              Show me →
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Launcher */}
      <button
        type="button"
        // [GENIE | 2026-12-08 17:50 IST] magic-orb launcher with the animated genie popping out of it
        className="genie-launcher-enter fixed z-[57] grid h-16 w-16 touch-none select-none place-items-center rounded-full text-white shadow-xl shadow-brand/30 ring-2 ring-brand/60 transition-transform hover:scale-110 active:scale-95 cursor-grab genie-orb"
        style={{ right: offset.right, bottom: offset.bottom }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setOpen((o) => !o)
          }
        }}
        aria-label={open ? 'Close Genie' : 'Open Genie'}
        aria-expanded={open}
        title="Genie — your guide (drag to move)"
      >
        <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2">
          <GenieAvatar size={84} mood={launcherMood} />
        </span>
        {open && (
          <span className="pointer-events-none absolute -bottom-1 -left-1 grid h-5 w-5 place-items-center rounded-full border-2 border-surface bg-ink text-surface">
            <X size={11} />
          </span>
        )}
        {coachOn && !open && <span className="absolute inset-0 rounded-full border-2 border-brand/40 animate-ping pointer-events-none" style={{ animationDuration: '3s' }} />}
        {unseen && !open && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex h-4 w-4 rounded-full border-2 border-surface bg-amber-400" />
          </span>
        )}
      </button>

      {coach && !spot && !open && (
        <CoachMark
          coach={coach}
          onDismiss={() => {
            coachState.current.dismissed.add(step?.id)
            setCoach(null)
          }}
          onDo={() => {
            const a = coach.doIt
            setCoach(null)
            if (a) runAction(a)
          }}
        />
      )}

      {spot && <Spotlight spot={spot} onClose={() => setSpot(null)} onNext={() => moveTour(1)} onPrev={() => moveTour(-1)} />}
    </div>
  )
}
