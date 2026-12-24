// Builds the "Impact on the Knowledge Graph" from live data only: the company graph, the KPIs the API returned and the
// what-if result. Nothing here lists KPI names, positions or links by hand.

const STOP = new Set(['the', 'and', 'for', 'per', 'with', 'from', 'total', 'average', 'avg', 'count', 'number', 'rate', 'data', 'days', 'most', 'common'])
const tokens = (...parts) => {
  const out = new Set()
  for (const p of parts.flat()) {
    String(p ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).forEach((t) => { if (t.length >= 3 && !STOP.has(t)) out.add(t) })
  }
  return out
}
const nodeId = (n) => String(n.key || n.id)
const kpiId = (key) => `kpi:${key}`
const attrNames = (n) => (n.attributes || n.a || []).map((a) => (typeof a === 'string' ? a : a?.name || a?.key || ''))
const overlap = (a, b) => { let c = 0; a.forEach((t) => { if (b.has(t)) c += 1 }); return c }

/** Company nodes a KPI describes: those sharing the most words with the KPI's name, key, columns and formula (at least 2 words,
 *  or the node's whole name), best two. */
export function matchOntologyNodes(kpi, nodes, limit = 2) {
  const kt = tokens(kpi.name, kpi.key, kpi.columns || [], kpi.formula)
  return nodes
    .map((n) => {
      const nt = tokens(n.name || n.n, attrNames(n))
      const nameT = tokens(n.name || n.n)
      const whole = nameT.size > 0 && overlap(nameT, kt) === nameT.size
      return { n, score: overlap(nt, kt) + (whole ? 2 : 0) }
    })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.n)
}

/** `base` = company graph {nodes, edges}; `kpis` = API KPIs; `whatIf` = impactGraph() result ({impacted, edited, derived, graph}). */
export function buildKpiImpactGraph(base, kpis = [], whatIf = {}, maxDepth = 2) {
  const nodes = [...(base?.nodes || [])]
  const edges = [...(base?.edges || [])]
  const company = nodes.slice()
  const impacted = new Set(whatIf.impacted || [])
  const edited = new Set(whatIf.edited || [])
  const derived = whatIf.derived || {}
  const kpiEdges = []

  // one cluster per KPI group the API reports
  for (const k of kpis) {
    const hot = impacted.has(k.key)
    const d = derived[k.key]
    const group = String(k.group || 'KPIs')
    nodes.push({
      id: kpiId(k.key), key: kpiId(k.key), name: k.name, kind: 'kpi', group_key: `kpi-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      group_name: `KPIs · ${group}`, color: hot ? '#ef4444' : '#0ea5e9', is_discrepancy: hot,
      definition: [k.formula, k.display && `Now: ${k.display}`, hot && d?.display && `What-if: ${d.display}`].filter(Boolean).join(' · '),
      attributes: k.columns || [],
    })
    for (const n of matchOntologyNodes(k, company)) edges.push({ source: kpiId(k.key), target: nodeId(n), label: 'measures' })
  }
  // KPI -> KPI: an edited KPI drives every KPI the what-if recalculated; a formula that names another KPI depends on it
  edited.forEach((e) => impacted.forEach((i) => { if (i !== e) kpiEdges.push({ source: kpiId(e), target: kpiId(i), label: 'drives' }) }))
  for (const a of kpis) {
    const ft = tokens(a.formula)
    for (const b of kpis) if (a.key !== b.key && ft.has(String(b.key).toLowerCase().replace(/_/g, '')) ) kpiEdges.push({ source: kpiId(b.key), target: kpiId(a.key), label: 'feeds' })
  }
  // risk / opportunity nodes the change introduces (computed by the what-if, flagged isNew)
  for (const n of (whatIf.graph?.nodes || []).filter((x) => x.isNew)) {
    nodes.push({
      id: kpiId(n.id), key: kpiId(n.id), name: n.name, kind: 'kpi', group_key: 'kpi-new', group_name: 'KPIs · New from this change',
      color: n.tone === 'amber' ? '#f59e0b' : '#ef4444', is_discrepancy: true, gap_status: 'new', definition: n.detail || '', attributes: [],
    })
  }
  for (const l of (whatIf.graph?.links || []).filter((x) => x.isNew)) kpiEdges.push({ source: kpiId(l.from), target: kpiId(l.to), label: l.label || '' })
  edges.push(...kpiEdges)

  // spread the impact along the graph's own edges, starting from the edited KPIs
  const adj = new Map()
  const link = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); adj.get(a).add(b) }
  const key = (v) => String(v?.id ?? v?.key ?? v)
  edges.forEach((e) => { const s = key(e.source ?? e.srcId); const t = key(e.target ?? e.tgtId); link(s, t); link(t, s) })
  const depth = new Map([...edited].map((e) => [kpiId(e), 0]))
  let frontier = [...depth.keys()]
  for (let d = 1; d <= maxDepth && frontier.length; d += 1) {
    const next = []
    for (const id of frontier) for (const nb of adj.get(id) || []) if (!depth.has(nb)) { depth.set(nb, d); next.push(nb) }
    frontier = next
  }
  const out = nodes.map((n) => {
    if (n.kind === 'kpi' || !depth.has(nodeId(n))) return n
    const d = depth.get(nodeId(n))
    return { ...n, color: '#ef4444', is_discrepancy: true, impact_depth: d, definition: `${n.definition || n.def || ''}${n.definition || n.def ? ' · ' : ''}Affected by your KPI edit (${d} link${d === 1 ? '' : 's'} away)` }
  })
  return { ...(base || {}), nodes: out, edges, impactedCount: [...depth.keys()].filter((id) => !id.startsWith('kpi:')).length }
}
