import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DOMAIN_SLUGS } from './ontologyData'

/** Which part of the Finance Knowledge Graph a workspace is being worked on: 'all' ("All Models") or the slug of one sub-domain.
 *  It is chosen on the Template step (Next, or a sub-domain) and then kept per workspace for the whole journey, so the top stepper
 *  and every inline Back link can rebuild the exact same context instead of falling back to the first sub-domain. */
const KEY = 'afx_scope_by_model'

const read = () => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}') || {} } catch { return {} }
}

export const currentModel = (searchParams) =>
  (searchParams && searchParams.get('model')) || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem('afx_active_model_name') || ''

export function rememberScope(model, scope) {
  if (!model || !scope) return
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...read(), [model]: scope })) } catch { /* private mode */ }
}

export const recallScope = (model) => (model ? read()[model] || null : null)

/** The "anchor" sub-domain an All Models session runs on (its workflow carries the combined chat). */
export const anchorSlug = () => DOMAIN_SLUGS.f1 || 'planning_budgeting_forecasting'

/** A /finance URL for `stage` ('business' | 'data' | 'review' | 'twin') in the workspace's remembered scope.
 *  `currentSlug` is only used when nothing was remembered (a plain single sub-domain visit). */
export function stageUrl(stage, { model, currentSlug } = {}) {
  const m = model ?? currentModel()
  const scope = recallScope(m)
  const slug = scope === 'all' ? anchorSlug() : scope || currentSlug
  if (!slug) return '/finance'
  const qs = new URLSearchParams()
  if (stage === 'data') qs.set('mode', 'upload')
  if (m) qs.set('model', m)
  const wf = sessionStorage.getItem(`afx_active_wf_${slug}`)
  if (wf) qs.set('wf', wf)
  if (scope === 'all') qs.set('scope', 'all')
  const path = stage === 'review' ? `/finance/${slug}/finalize` : stage === 'twin' ? `/finance/${slug}/twin` : `/finance/${slug}`
  return qs.toString() ? `${path}?${qs}` : path
}

/** On a workflow page: a ?scope=all in the URL is remembered; a URL that lost it gets it back; a plain sub-domain visit is remembered as that
 *  sub-domain. (Choosing another sub-domain calls rememberScope first, so that choice wins.) */
export function useScopeSync(slug) {
  const [sp, setSp] = useSearchParams()
  const model = currentModel(sp)
  const urlAll = sp.get('scope') === 'all'
  useEffect(() => {
    if (!model) return
    if (urlAll) { rememberScope(model, 'all'); return }
    if (recallScope(model) === 'all') {
      const next = new URLSearchParams(sp)
      next.set('scope', 'all')
      setSp(next, { replace: true })
    } else if (slug) {
      rememberScope(model, slug)
    }
  }, [model, urlAll, slug]) // eslint-disable-line react-hooks/exhaustive-deps
}
