import { describe, expect, it } from 'vitest'
import { computeDynamicLayout, LAYOUT_SPACING } from './ontologyData'

const build = (groups, per, withSpine = false) => {
  const nodes = []
  for (let g = 0; g < groups; g++)
    for (let i = 0; i < per; i++)
      nodes.push({ key: `g${g}n${i}`, name: `Cluster ${g} Long Entity Name ${i}`, group_key: `grp${g}`, group_name: `Group ${g}` })
  if (withSpine) for (let i = 0; i < 6; i++) nodes.push({ key: `sp${i}`, name: `Master Data Spine Entity ${i}`, group_key: 'spine', group_name: 'Spine' })
  return nodes
}
const overlaps = (nodes, pad = 0) => {
  let n = 0
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]
      const gx = Math.abs(a.x - b.x) - (a.w + b.w) / 2 - pad
      const gy = Math.abs(a.y - b.y) - (a.h + b.h) / 2 - pad
      if (gx < 0 && gy < 0) n++
    }
  return n
}

describe('computeDynamicLayout spacing', () => {
  it.each([[11, 9, false], [8, 12, false], [3, 5, false], [1, 15, false], [9, 8, true]])(
    '%i clusters x %i (spine=%s): no card overlaps and padding is kept',
    (g, per, spine) => {
      const L = computeDynamicLayout(build(g, per, spine), [], 'all', null)
      expect(overlaps(L.nodes, LAYOUT_SPACING.cardPadding - 1)).toBe(0)
    },
  )

  it('keeps cluster halos apart for any number of clusters', () => {
    const L = computeDynamicLayout(build(11, 9), [], 'all', null)
    const ms = Object.values(L.domMetas)
    for (let i = 0; i < ms.length; i++)
      for (let j = i + 1; j < ms.length; j++)
        expect(Math.hypot(ms[i].cx - ms[j].cx, ms[i].cy - ms[j].cy)).toBeGreaterThanOrEqual(ms[i].r + ms[j].r + 2 * LAYOUT_SPACING.haloExtra)
  })
})

import { applyClusterOffsets } from './ontologyData'

describe('applyClusterOffsets (dragging a cluster)', () => {
  const nodes = build(3, 4)
  const edges = [{ source: 'g0n0', target: 'g1n0', label: 'x' }, { source: 'g1n1', target: 'g1n2', label: 'y' }, { source: 'g2n0', target: 'g2n1', label: 'z' }]
  const base = computeDynamicLayout(nodes, edges, 'all', null)

  it('returns the same layout when nothing was dragged', () => {
    expect(applyClusterOffsets(base, {})).toBe(base)
  })

  it('moves every card, the halo and the touching edges of the dragged cluster only', () => {
    const L = applyClusterOffsets(base, { grp0: { x: 100, y: -50 } })
    base.nodes.forEach((n, i) => {
      const moved = n.d === 'grp0'
      expect(L.nodes[i].x - n.x).toBe(moved ? 100 : 0)
      expect(L.nodes[i].y - n.y).toBe(moved ? -50 : 0)
    })
    expect(L.domMetas.grp0.cx - base.domMetas.grp0.cx).toBe(100)
    expect(L.domMetas.grp1.cx).toBe(base.domMetas.grp1.cx)
    const cross = L.edges.find((e) => e.srcId === 'g0n0')
    expect(cross.sx).not.toBe(base.edges.find((e) => e.srcId === 'g0n0').sx) // edge re-routed
    expect(L.edges.find((e) => e.srcId === 'g2n0')).toBe(base.edges.find((e) => e.srcId === 'g2n0')) // untouched edge reused
    expect(L.byId.g0n0.x).toBe(base.byId.g0n0.x + 100) // lookup points at the moved card
  })
})
