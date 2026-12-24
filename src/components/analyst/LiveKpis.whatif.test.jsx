import React from 'react'
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'

const store = {}
vi.stubGlobal('sessionStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: (k) => { delete store[k] } })

vi.mock('../../api', () => ({
  ontology: { overviewGraph: vi.fn(async () => ({ nodes: [{ key: 'a', name: 'Receivables', d: 'f1' }, { key: 'b', name: 'Cash', d: 'f1' }], edges: [{ source: 'a', target: 'b', label: 'feeds' }] })) },
  analyst: {
    kpis: vi.fn(async () => ({
      as_of: '2026-06-30',
      kpis: [
        { key: 'oar', name: 'Outstanding Accounts Receivable (OAR)', group: 'Finance & Process', display: '1.00K', value: 1000, status: 'available', detail: [] },
        { key: 'dso', name: 'Average DSO', group: 'Finance & Process', display: '30.0 days', value: 30, status: 'available', detail: [] },
        { key: 'art', name: 'ART', group: 'Finance & Process', display: '4.00x', value: 4, status: 'available', detail: [] },
        { key: 'zones', name: 'Zone Distribution', group: 'Dealer Network', display: '2 zones', value: 2, status: 'available', detail: [{ label: 'West', count: 10, share: 50 }] },
      ],
    })),
  },
}))

import LiveKpis from './LiveKpis'

beforeEach(() => { for (const k of Object.keys(store)) delete store[k] })
afterEach(cleanup)

const edit = (card, text) => {
  fireEvent.click(card.querySelector('button'))
  const input = screen.getByLabelText(/New value for/)
  fireEvent.change(input, { target: { value: text } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

describe('Live KPIs what-if', () => {
  it('keeps the original, shows only affected KPIs in red beside it, draws the graph, and resets', async () => {
    render(<LiveKpis wf="9" />)
    const oar = await screen.findByTestId('kpi-oar')
    edit(oar, '2000')

    expect(screen.getByTestId('kpi-new-oar').textContent).toBe('2.00K')
    expect(screen.getByTestId('kpi-new-oar').className).toContain('text-red-500')
    expect(screen.getByTestId('kpi-oar').textContent).toContain('1.00K') // the original is still there
    expect(screen.getByTestId('kpi-new-art').textContent).toBe('2.00x') // ART moves the other way
    expect(screen.queryByTestId('kpi-new-dso')).toBeNull() // unaffected: no red value
    expect(screen.queryByTestId('kpi-new-zones')).toBeNull()

    await screen.findByTestId('kpi-ontology-impact-graph') // the company-graph canvas (same as the Template step)
    expect(JSON.parse(store['afx_kpi_whatif_9']).edits.oar).toBe(2000) // shared with the Digital Twin view

    fireEvent.click(screen.getByTestId('reset-edits'))
    await waitFor(() => expect(screen.queryByTestId('kpi-new-oar')).toBeNull())
    expect(screen.queryByTestId('kpi-ontology-impact-graph')).toBeNull()
    expect(store['afx_kpi_whatif_9']).toBeUndefined()
  })

  it('ignores text that is not a number', async () => {
    render(<LiveKpis wf="9" />)
    edit(await screen.findByTestId('kpi-oar'), 'lots')
    expect(screen.queryByTestId('kpi-new-oar')).toBeNull()
  })
})
