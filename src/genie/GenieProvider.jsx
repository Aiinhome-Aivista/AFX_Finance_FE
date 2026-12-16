/**
 * GenieProvider — app-wide, context-aware assistant.
 *
 * [GENIE | Created 2026-12-08 17:10 IST (+05:30)]
 *
 * Monitors:
 *   - WHERE the user is: route -> page (detectPage), plus the live state each page publishes (useGenieState).
 *   - WHAT the user does: clicks (incl. clicks on disabled buttons), typing, sending, file uploads, page changes.
 * and turns that into real-time guidance (engine.computeGuidance / engine.acknowledge), rendered by <GenieGuide/>.
 *
 * Nothing is sent to the server: activity stays in this browser tab (sessionStorage).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { acknowledge, computeGuidance, detectPage, PAGES } from './engine'
import GenieGuide from '../components/genie/GenieGuide'

const Ctx = createContext(null)
const ACTIVITY_KEY = 'afx_genie_activity'
const MAX_ACTIVITY = 25

const loadActivity = () => {
  try {
    return JSON.parse(sessionStorage.getItem(ACTIVITY_KEY)) || []
  } catch {
    return []
  }
}

/** Human-readable line for the "What you've done" list. */
export function describeActivity(ev) {
  const what = ev.label ? `“${ev.label}”` : 'an item'
  switch (ev.type) {
    case 'navigate':
      return `Opened ${PAGES[ev.page] || 'a page'}`
    case 'submit':
      return ev.target === 'chat-input' ? 'Sent an answer to the chatbot' : 'Submitted a form'
    case 'upload':
      return `Uploaded ${ev.count || 1} file${ev.count === 1 ? '' : 's'}`
    case 'typing':
      return ev.target === 'chat-input' ? 'Started typing an answer' : `Typed in ${what}`
    case 'click':
      return ev.disabled ? `Tried ${what} (not available yet)` : `Clicked ${what}`
    default:
      return ev.type
  }
}

const labelOf = (el) =>
  (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || el.value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48)

export function GenieProvider({ children }) {
  const loc = useLocation()
  const { user, role } = useAuth()
  const page = useMemo(() => detectPage(loc.pathname, loc.search), [loc.pathname, loc.search])
  const [pageStates, setPageStates] = useState({})
  const actionsRef = useRef({})
  const [activity, setActivity] = useState(loadActivity)
  const [ack, setAck] = useState(null)
  const lastInteraction = useRef(Date.now())
  const lastTyping = useRef(0)

  const guidance = useMemo(
    () => computeGuidance({ page, role, pageState: pageStates[page.id] }),
    [page, role, pageStates],
  )
  const ctxRef = useRef({ page, guidance })
  ctxRef.current = { page, guidance }

  // ---------------------------------------------------------------- page state publishing
  const publish = useCallback((id, state) => {
    setPageStates((prev) => ({ ...prev, [id]: state }))
  }, [])
  const unpublish = useCallback((id) => {
    setPageStates((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
    delete actionsRef.current[id]
  }, [])

  // ---------------------------------------------------------------- activity recording
  const record = useCallback((ev, { silent = false } = {}) => {
    const entry = { ...ev, page: ctxRef.current.page.id, t: Date.now() }
    setActivity((a) => {
      const next = [entry, ...a].slice(0, MAX_ACTIVITY)
      try {
        sessionStorage.setItem(ACTIVITY_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
    if (silent) return
    const r = acknowledge(ev, ctxRef.current)
    if (r) setAck({ ...r, id: entry.t })
  }, [])

  // route changes -> "navigate" (reaction waits a moment so the new page can publish its state first)
  const firstRoute = useRef(true)
  useEffect(() => {
    if (page.id === 'auth') return undefined
    if (firstRoute.current) {
      firstRoute.current = false
      return undefined
    }
    const t = setTimeout(() => record({ type: 'navigate' }), 450)
    return () => clearTimeout(t)
  }, [page.id, page.mode, record])

  // global listeners: clicks, disabled clicks, typing, Enter-to-send, file uploads, drops
  useEffect(() => {
    const isGenieUi = (el) => el?.closest?.('[data-genie-ui]')
    const touch = () => {
      lastInteraction.current = Date.now()
    }
    // disabled buttons swallow "click", but pointerdown still fires -> lets Genie explain why nothing happened
    const onPointerDown = (e) => {
      touch()
      if (isGenieUi(e.target)) return
      const el = e.target.closest?.('button,[role="button"],a')
      if (el && (el.disabled || el.getAttribute('aria-disabled') === 'true')) {
        record({ type: 'click', target: el.closest('[data-genie]')?.dataset.genie, label: labelOf(el), disabled: true })
      }
    }
    const onClick = (e) => {
      if (isGenieUi(e.target)) return
      const el = e.target.closest?.('[data-genie],button,a,[role="tab"],[role="button"],[role="option"]')
      if (!el || el.disabled) return
      const target = e.target.closest('[data-genie]')?.dataset.genie
      if (el.matches('textarea,input')) return
      record({ type: 'click', target, label: labelOf(el.closest('button,a,[role]') || el) })
    }
    const typingLogged = new WeakSet()
    const onInput = (e) => {
      touch()
      lastTyping.current = Date.now()
      const el = e.target
      if (isGenieUi(el) || !el?.dataset?.genie || typingLogged.has(el)) return
      typingLogged.add(el)
      record({ type: 'typing', target: el.dataset.genie }, { silent: true })
    }
    const onKeyDown = (e) => {
      touch()
      const el = e.target
      if (e.key === 'Enter' && !e.shiftKey && el?.dataset?.genie && el.matches('textarea,input') && el.value?.trim()) {
        typingLogged.delete(el)
        record({ type: 'submit', target: el.dataset.genie })
      }
    }
    const onSubmit = (e) => {
      const field = e.target.querySelector?.('[data-genie]')
      if (field?.dataset.genie === 'chat-input') record({ type: 'submit', target: 'chat-input' })
    }
    const onChange = (e) => {
      const el = e.target
      if (el?.type === 'file' && el.files?.length) record({ type: 'upload', count: el.files.length })
    }
    const onDrop = (e) => {
      const n = e.dataTransfer?.files?.length
      if (n && e.target.closest?.('[data-genie="upload-zone"]')) record({ type: 'upload', count: n })
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('click', onClick, true)
    document.addEventListener('input', onInput, true)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('submit', onSubmit, true)
    document.addEventListener('change', onChange, true)
    document.addEventListener('drop', onDrop, true)
    document.addEventListener('wheel', touch, { passive: true, capture: true })
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('input', onInput, true)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('submit', onSubmit, true)
      document.removeEventListener('change', onChange, true)
      document.removeEventListener('drop', onDrop, true)
      document.removeEventListener('wheel', touch, { capture: true })
    }
  }, [record])

  const runAction = useCallback(
    (key) => {
      const fn = actionsRef.current[ctxRef.current.page.id]?.[key]
      if (fn) fn()
    },
    [],
  )

  const getIdleMs = useCallback(() => Date.now() - lastInteraction.current, [])
  const isTyping = useCallback(() => Date.now() - lastTyping.current < 4000, [])
  const value = useMemo(() => ({ publish, unpublish, actionsRef, record }), [publish, unpublish, record])
  const showGenie = Boolean(user) && page.id !== 'auth'

  return (
    <Ctx.Provider value={value}>
      {children}
      {showGenie && (
        <GenieGuide
          guide={guidance}
          pageKey={`${page.id}:${page.mode || ''}`}
          onAction={runAction}
          ack={ack}
          activity={activity}
          describeActivity={describeActivity}
          getIdleMs={getIdleMs}
          isTyping={isTyping}
        />
      )}
    </Ctx.Provider>
  )
}

/**
 * Pages call this to tell Genie their live state (small, serialisable) and the actions Genie may run for the user.
 * Re-publishes only when the state actually changes.
 */
export function useGenieState(pageId, state, actions) {
  const ctx = useContext(Ctx)
  const json = JSON.stringify(state ?? null)
  useEffect(() => {
    if (ctx) ctx.publish(pageId, JSON.parse(json))
  }, [ctx, pageId, json])
  useEffect(() => {
    if (ctx && actions) ctx.actionsRef.current[pageId] = actions
  })
  useEffect(() => () => ctx?.unpublish(pageId), [ctx, pageId])
}

export const useGenie = () => useContext(Ctx)
