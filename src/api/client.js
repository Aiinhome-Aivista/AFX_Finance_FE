import axios from 'axios'

const TOKEN_KEY = 'fkg-token'
const USER_KEY = 'fkg-user'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export const userStore = {
  get: () => {
    try {
      const v = localStorage.getItem(USER_KEY)
      return v ? JSON.parse(v) : null
    } catch {
      return null
    }
  },
  set: (u) => {
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(u))
    } catch {}
  },
  clear: () => localStorage.removeItem(USER_KEY),
}

export const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
const http = axios.create({ baseURL: (apiBase ? apiBase : '') + '/api', timeout: 60000 })

http.interceptors.request.use((cfg) => {
  const t = tokenStore.get()
  if (t) cfg.headers.Authorization = `Bearer ${t}`

  try {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location?.search || '')
      let wf = sp.get('wf')
      let model = sp.get('model')

      // Fallback: check active workspace in sessionStorage if not in current URL
      if (!model) {
        model = sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem('afx_active_model_name')
      }

      if (!wf && window.location?.pathname) {
        const parts = window.location.pathname.split('/').filter(Boolean)
        if (parts[0] === 'finance' && parts[1]) {
          const domSlug = parts[1]
          wf = sessionStorage.getItem(`afx_active_wf_${domSlug}`)
          if (!model) {
            model = sessionStorage.getItem(`afx_active_model_${domSlug}`)
          }
        }
      }

      // Only treat as explicit fresh if requested in URL and no active model/wf is attached
      const isExplicitFresh = sp.get('fresh') === '1' && !model && !wf
      if (isExplicitFresh) {
        wf = null
        model = null
      }

      // "All Models" scope (Template step -> Next): the chat works on the whole Finance Knowledge Graph
      if (sp.get('scope') === 'all') cfg.headers['X-Finance-Scope'] = 'all'

      if (wf && !cfg.headers['X-Workflow-Id']) {
        cfg.headers['X-Workflow-Id'] = wf
      }
      if (model && !cfg.headers['X-Model-Name']) {
        cfg.headers['X-Model-Name'] = model
      }
    }
  } catch {}

  return cfg
})

let onUnauthorized = () => {}
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn }

// Anything that changes the workspace (an answer, an upload, a review decision ...) refreshes the journey card and its log.
let journeyTimer = null
const notifyJourney = () => {
  if (typeof window === 'undefined') return
  clearTimeout(journeyTimer)
  journeyTimer = setTimeout(() => window.dispatchEvent(new CustomEvent('afx_journey_refresh')), 500)
}

http.interceptors.response.use(
  (r) => {
    const method = String(r.config?.method || 'get').toLowerCase()
    const url = String(r.config?.url || '')
    if (method !== 'get' && !/\/(auth|workspace\/journey|review-impact|company-baseline|search)/.test(url)) notifyJourney()
    return r
  },
  (err) => {
    const status = err.response?.status
    const e = err.response?.data?.error
    const out = new Error(e?.message || (err.code === 'ECONNABORTED' ? 'The request timed out.' : err.message === 'Network Error' ? 'Cannot reach the server. Is the backend running?' : 'Something went wrong.'))
    out.status = status
    out.code = e?.code
    out.details = e?.details
    if (status === 401 && tokenStore.get() && !err.config?.url?.includes('/auth/login')) onUnauthorized()
    return Promise.reject(out)
  },
)

// Identical GETs issued while one is already in flight (React StrictMode, several components asking for the same thing)
// share that one request. Nothing is cached afterwards, so later reads still see fresh data.
const inflight = new Map()
const rawGet = http.get.bind(http)
http.get = (url, config = {}) => {
  if (config.signal || config.noDedupe) return rawGet(url, config)
  let ctx = ''
  try { ctx = `${window.location.search}|${tokenStore.get()}|${sessionStorage.getItem('afx_current_workspace')}|${sessionStorage.getItem('afx_active_model_name')}` } catch { /* no window */ }
  const key = `${url}|${JSON.stringify(config.params || {})}|${ctx}`
  if (inflight.has(key)) return inflight.get(key)
  const p = rawGet(url, config).finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

export default http
