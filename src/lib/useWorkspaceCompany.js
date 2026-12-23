import { useEffect, useState } from 'react'
import http from '../api/client'

/** Which Company Profile the open workspace was created with: 'own' (the user's), 'client' (a consultant's client) or null
 *  (no workspace open). Answered by the server from what was stored when the workspace was created. */
const cache = new Map()
const NONE = { mode: null, profile: null, workspaceName: null }

const modelOf = () => {
  if (typeof window === 'undefined') return ''
  const s = window.sessionStorage
  return new URLSearchParams(window.location.search).get('model') || s?.getItem('afx_current_workspace') || s?.getItem('afx_active_model_name') || ''
}

export const resetWorkspaceCompany = () => cache.clear()

export default function useWorkspaceCompany() {
  const model = modelOf()
  const [state, setState] = useState(() => cache.get(model)?.value || NONE)

  useEffect(() => {
    let live = true
    if (!model) { setState(NONE); return undefined }
    let entry = cache.get(model)
    if (!entry) {
      const promise = http.get('/workspace/company-profile', { params: { model } }).then(
        (r) => ({ mode: r.data?.mode || null, profile: r.data?.company_profile || null, workspaceName: r.data?.workspace_name || model }),
        () => NONE, // unsure: keep the user's own Company Profile entry
      )
      entry = { promise, value: null }
      cache.set(model, entry)
      promise.then((v) => { entry.value = v })
    }
    entry.promise.then((v) => live && setState(v))
    return () => { live = false }
  }, [model])

  return state
}
