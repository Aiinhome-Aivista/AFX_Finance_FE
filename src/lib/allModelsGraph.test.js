// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map()
vi.stubGlobal('sessionStorage', { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) })

import { loadAllModelsGraph, overlayGraph, saveAllModelsGraph } from './allModelsGraph'

beforeEach(() => store.clear())

describe('All Models graph hand-over', () => {
  it('carries over every node, edge and flow exactly, whatever the number of clusters', () => {
    const nodes = Array.from({ length: 11 * 5 }, (_, i) => ({ id: `n${i}`, name: `N${i}`, group_key: `c${i % 11}`, group_name: `Cluster ${i % 11}` }))
    const edges = nodes.slice(1).map((n, i) => ({ source: `n${i}`, target: n.id, label: 'to' }))
    saveAllModelsGraph('WS', { nodes, edges, flows: [{ key: 'f' }] })
    const got = loadAllModelsGraph('WS')
    expect(got.nodes).toEqual(nodes)
    expect(got.edges).toEqual(edges)
    expect(got.flows).toEqual([{ key: 'f' }])
    expect(new Set(got.nodes.map((n) => n.group_key)).size).toBe(11)
  })

  it('is per workspace, and empty or missing data means "fetch it instead"', () => {
    saveAllModelsGraph('A', { nodes: [{ id: 'x' }], edges: [] })
    expect(loadAllModelsGraph('B')).toBeNull()
    saveAllModelsGraph('C', { nodes: [], edges: [] })
    expect(loadAllModelsGraph('C')).toBeNull()
  })

  it('lays the workspace\'s own changes over the full graph without ever dropping part of it', () => {
    const full = { nodes: [{ id: 'a', name: 'A', group_key: 'c1' }, { id: 'b', name: 'B', group_key: 'c2' }], edges: [{ source: 'a', target: 'b', label: 'x' }], flows: [1] }
    const own = { nodes: [{ id: 'a', name: 'A edited' }, { id: 'new', name: 'New' }], edges: [{ source: 'a', target: 'new', label: 'y' }], domain: { slug: 'f1' } }
    const out = overlayGraph(full, own)
    expect(out.nodes.map((n) => n.id).sort()).toEqual(['a', 'b', 'new'])
    expect(out.nodes.find((n) => n.id === 'a')).toMatchObject({ name: 'A edited', group_key: 'c1' })
    expect(out.edges.length).toBe(2)
    expect(out.flows).toEqual([1])
    expect(overlayGraph(null, own)).toBe(own)
  })
})
