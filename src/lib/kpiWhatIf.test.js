import { describe, it, expect } from 'vitest'
import { applyWhatIf, impactGraph, parseInput } from './kpiWhatIf'

const kpis = [
  { key: 'oar', name: 'OAR', value: 1000, display: '1.00K', status: 'available' },
  { key: 'dso', name: 'DSO', value: 30, display: '30.0 days', status: 'available' },
  { key: 'art', name: 'ART', value: 4, display: '4.00x', status: 'available' },
  { key: 'payment_terms', name: 'Terms', value: 30, display: '30 days most common', status: 'available' },
  { key: 'aged_receivables', name: 'Aged', value: 50, display: '50% older', status: 'available', detail: [{ label: '0-30 days', amount: 500, share: 50 }, { label: 'Over 180 days', amount: 500, share: 50 }] },
  { key: 'credit_concentration', name: 'Conc', value: 20, display: '20%', status: 'available', detail: [{ label: 'A', amount: 200, share: 20 }, { label: 'B', amount: 100, share: 10 }] },
  { key: 'dealer_count', name: 'Dealers', value: 100, display: '100 dealers', status: 'available' },
  { key: 'dealer_regions', name: 'Regions', value: 2, display: '2 regions', status: 'available', detail: [{ label: 'MH', count: 60, share: 60 }, { label: 'KA', count: 40, share: 40 }] },
  { key: 'zones', name: 'Zones', value: 1, display: '1 zone', status: 'available', detail: [{ label: 'West', count: 100, share: 100 }] },
  { key: 'unique_ids', name: 'IPANNO', value: 80, display: '80 unique of 100 dealers', status: 'available' },
]

describe('kpi what-if', () => {
  it('parses K/M/B suffixes and rejects text', () => {
    expect(parseInput('250M')).toBe(250e6)
    expect(parseInput('1,500')).toBe(1500)
    expect(parseInput('abc')).toBeNull()
  })

  it('editing OAR scales ART (inversely) and the amounts, and leaves DSO and the dealer KPIs alone', () => {
    const r = applyWhatIf(kpis, { oar: 2000 })
    expect(r.derived.oar.edited).toBe(true)
    expect(r.derived.art.value).toBe(2)
    expect(r.derived.aged_receivables.rows['0-30 days'].amount).toBe(1000)
    expect(r.derived.credit_concentration.rows.A.amount).toBe(400)
    expect(r.impacted).toEqual(expect.arrayContaining(['oar', 'art', 'aged_receivables', 'credit_concentration']))
    expect(r.impacted).not.toContain('dso')
    expect(r.impacted).not.toContain('dealer_count')
  })

  it('editing payment terms moves DSO and, through it, OAR', () => {
    const r = applyWhatIf(kpis, { payment_terms: 45 })
    expect(r.derived.dso.value).toBe(45)
    expect(r.derived.oar.value).toBe(1500)
    expect(r.derived.dso.edited).toBe(false)
  })

  it('DSO of zero cannot scale OAR: only the terms and DSO move', () => {
    const zero = kpis.map((k) => (k.key === 'dso' ? { ...k, value: 0 } : k.key === 'payment_terms' ? { ...k, value: 0 } : k))
    const r = applyWhatIf(zero, { payment_terms: 10 })
    expect(r.impacted).toContain('dso')
    expect(r.impacted).not.toContain('oar')
  })

  it('editing credit concentration rebalances the other customers', () => {
    const r = applyWhatIf(kpis, { credit_concentration: 40 })
    expect(r.derived.credit_concentration.rows.A.share).toBe(40)
    expect(r.derived.credit_concentration.rows.B.share).toBe(7.5) // 10 x (60/80)
  })

  it('editing dealers scales counts', () => {
    const r = applyWhatIf(kpis, { dealer_count: 200 })
    expect(r.derived.dealer_regions.rows.MH.count).toBe(120)
    expect(r.derived.unique_ids.display).toBe('160 unique of 200 dealers')
  })

  it('no edits, or an edit on a KPI without data, changes nothing', () => {
    expect(applyWhatIf(kpis, {}).impacted).toEqual([])
    expect(applyWhatIf(kpis.map((k) => (k.key === 'oar' ? { ...k, value: null, status: 'needs_data' } : k)), { oar: 5 }).impacted).toEqual([])
  })

  it('graph: affected nodes carry original + updated values; thresholds add NEW nodes and links', () => {
    const g = impactGraph(kpis, { oar: 1500, credit_concentration: 30, payment_terms: 45 }).graph
    const oar = g.nodes.find((n) => n.id === 'oar')
    expect(oar.original).toBe('1.00K')
    expect(oar.updated).toBeTruthy()
    expect(g.nodes.find((n) => n.id === 'dealer_count').affected).toBe(false)
    const fresh = g.nodes.filter((n) => n.isNew).map((n) => n.id)
    expect(fresh).toEqual(expect.arrayContaining(['new:cash-tied', 'new:concentration-risk', 'new:collection-delay']))
    expect(g.links.some((l) => l.isNew && l.from === 'payment_terms' && l.to === 'oar')).toBe(true)
    expect(g.links.find((l) => l.from === 'dso' && l.to === 'oar').affected).toBe(true)
  })

  it('small edits add no new nodes', () => {
    expect(impactGraph(kpis, { oar: 1020 }).graph.nodes.some((n) => n.isNew)).toBe(false)
  })
})
