import { describe, it, expect } from 'vitest'
import { buildKpiImpactGraph, matchOntologyNodes } from './kpiGraphImpact'

const base = {
  nodes: [
    { key: 'inv', name: 'CustomerInvoice', d: 'f1', attributes: ['receivable amount', 'due date'] },
    { key: 'ar', name: 'Receivables Ledger', d: 'f1', attributes: ['outstanding balance'] },
    { key: 'cash', name: 'CashPosition', d: 'f2' },
    { key: 'far', name: 'FarAway', d: 'f3' },
  ],
  edges: [{ source: 'ar', target: 'cash', label: 'funds' }, { source: 'cash', target: 'far', label: 'feeds' }],
}
const kpis = [
  { key: 'oar', name: 'Outstanding Accounts Receivable (OAR)', group: 'Finance', display: '1K', formula: 'sum of outstanding balance in the receivables ledger', columns: ['outstanding balance'] },
  { key: 'zones', name: 'Zone Distribution', group: 'Dealer Network', display: '2', formula: 'count', columns: [] },
]
const whatIf = { edited: ['oar'], impacted: ['oar', 'zones'], derived: { oar: { display: '2K' } }, graph: { nodes: [{ id: 'new:risk', name: 'Risk', isNew: true, detail: 'x' }], links: [{ from: 'oar', to: 'new:risk', label: 'creates', isNew: true }] } }

describe('buildKpiImpactGraph', () => {
  it('has no hand-written KPI list: one cluster per API group', () => {
    const g = buildKpiImpactGraph(base, kpis, {})
    expect(new Set(g.nodes.filter((n) => n.kind === 'kpi').map((n) => n.group_name))).toEqual(new Set(['KPIs · Finance', 'KPIs · Dealer Network']))
  })
  it('links a KPI to company nodes by shared terms', () => {
    expect(matchOntologyNodes(kpis[0], base.nodes).map((n) => n.key)).toContain('ar')
  })
  it('spreads an edit along the graph edges, max 2 links, and flags those nodes', () => {
    const g = buildKpiImpactGraph(base, kpis, whatIf)
    const by = Object.fromEntries(g.nodes.map((n) => [n.key, n]))
    expect(by.ar.is_discrepancy).toBe(true)          // 1 link from the KPI
    expect(by.cash.impact_depth).toBe(2)             // 2 links
    expect(by.far.is_discrepancy).toBeUndefined()    // 3 links: untouched
    expect(by['kpi:oar'].is_discrepancy).toBe(true)
    expect(by['kpi:zones'].is_discrepancy).toBe(true) // recalculated by the what-if
  })
  it('keeps every company node/edge and adds the what-if NEW nodes and links', () => {
    const g = buildKpiImpactGraph(base, kpis, whatIf)
    expect(base.nodes.every((b) => g.nodes.some((n) => n.key === b.key))).toBe(true)
    expect(g.nodes.find((n) => n.key === 'kpi:new:risk').gap_status).toBe('new')
    expect(g.edges).toContainEqual({ source: 'kpi:oar', target: 'kpi:new:risk', label: 'creates' })
  })
  it('without an edit nothing turns red', () => {
    expect(buildKpiImpactGraph(base, kpis, {}).nodes.some((n) => n.is_discrepancy)).toBe(false)
  })
  it('works with no company graph', () => {
    expect(buildKpiImpactGraph(null, kpis, {}).nodes).toHaveLength(2)
  })
})
