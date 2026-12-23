// The exact graph shown under "All Models" on the Template step, handed to the Business Input step as-is.
// Nothing here knows about sub-domains (F1-F8) or cluster counts: whatever dataset was on screen is what is carried over.
const keyFor = (model) => `afx_all_models_graph:${model || 'default'}`

export function saveAllModelsGraph(model, graph) {
  try {
    sessionStorage.setItem(keyFor(model), JSON.stringify({ nodes: graph.nodes || [], edges: graph.edges || [], flows: graph.flows || [] }))
  } catch { /* storage full or unavailable: the next step fetches the same graph itself */ }
}

export function loadAllModelsGraph(model) {
  try {
    const g = JSON.parse(sessionStorage.getItem(keyFor(model)) || 'null')
    return g && Array.isArray(g.nodes) && g.nodes.length ? g : null
  } catch {
    return null
  }
}

/** The handed-over graph with this workspace's own changes laid over it (never removing anything from it). */
export function overlayGraph(full, own) {
  if (!full?.nodes?.length) return own
  const nk = (n) => String(n.key || n.id)
  const ek = (e) => `${e.source?.id || e.source || e.srcId}|${e.target?.id || e.target || e.tgtId}|${e.label || ''}`
  const nodes = new Map(full.nodes.map((n) => [nk(n), n]))
  for (const n of own?.nodes || []) nodes.set(nk(n), { ...nodes.get(nk(n)), ...n })
  const edges = new Map((full.edges || []).map((e) => [ek(e), e]))
  for (const e of own?.edges || []) edges.set(ek(e), { ...edges.get(ek(e)), ...e })
  return { ...(own || {}), nodes: [...nodes.values()], edges: [...edges.values()], flows: full.flows || own?.flows }
}
