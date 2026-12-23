import http, { apiBase, tokenStore } from './client'

export const workspace = {
  kg0: (model) => http.get('/workspace/kg0', { params: { model } }).then((r) => r.data),
  /** { kg_0, kg_temp_1, kg_temp_2, kg_temp_2_building } - the inputs of the Step 4 comparison. */
  ontologies: (model) => http.get('/workspace/ontologies', { params: { model } }).then((r) => r.data),
  comparison: (model) => http.get('/workspace/comparison', { params: { model } }).then((r) => r.data),
  /** Executive business impact of one difference, written on demand from that change's own facts. */
  reviewImpact: (model, itemId, domain) =>
    http.post('/workspace/review-impact', { model, item_id: itemId, domain }, { timeout: 150000 }).then((r) => r.data.impact),
  saveReviewComment: (body) => http.put('/workspace/review-comments', body).then((r) => r.data),
  saveBaseTemplate: (model, template) => http.put('/workspace/base-template', { model, template }).then((r) => r.data),
}

/** POSTs the generate request and calls onEvent for every newline-delimited JSON event as it arrives.
 *  Uses fetch because axios cannot read a response while it is still streaming. */
export async function streamKg0(model, signal, onEvent) {
  const res = await fetch(`${apiBase}/api/workspace/kg0/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenStore.get()}` },
    body: JSON.stringify({ model }),
    signal,
  })
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error?.message || `Request failed (${res.status}).`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()
    lines.filter((l) => l.trim()).forEach((l) => onEvent(JSON.parse(l)))
    if (done) {
      window.dispatchEvent(new CustomEvent('afx_journey_refresh')) // the research is saved: show it in the journey
      return
    }
  }
}
