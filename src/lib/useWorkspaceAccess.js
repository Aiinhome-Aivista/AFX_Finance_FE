import { useEffect, useState } from 'react'
import http from '../api/client'

/** Is the open workspace a PUBLISHED one that belongs to someone else? Then it is explore-only (read-only) for this user.
 *  The server decides (GET /workspace/access); the request carries the same workflow/model headers as every other call. */
const cache = new Map()

const keyOf = () => {
  if (typeof window === 'undefined') return ''
  const s = window.sessionStorage
  return [window.location.pathname, window.location.search, s?.getItem('afx_current_workspace'), s?.getItem('afx_active_model_name')].join('|')
}

export const resetWorkspaceAccess = () => cache.clear()

export default function useWorkspaceAccess() {
  const key = keyOf()
  const [state, setState] = useState(() => cache.get(key)?.value || { readOnly: false, createdByName: null })

  useEffect(() => {
    let live = true
    let entry = cache.get(key)
    if (!entry) {
      const promise = http.get('/workspace/access').then(
        (r) => ({ readOnly: Boolean(r.data?.read_only), createdByName: r.data?.created_by_name || null }),
        () => ({ readOnly: false, createdByName: null }), // when unsure, never lock anyone out of their own workspace
      )
      entry = { promise, value: null }
      cache.set(key, entry)
      promise.then((v) => { entry.value = v })
    }
    entry.promise.then((v) => live && setState(v))
    return () => { live = false }
  }, [key])

  return state
}
