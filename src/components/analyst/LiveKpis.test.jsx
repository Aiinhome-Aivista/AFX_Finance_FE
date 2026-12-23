import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'

vi.mock('../../api', () => ({
  analyst: {
    kpis: vi.fn(async () => ({
      as_of: '2026-06-30', vector_index: { chunks: 120 },
      kpis: [
        { key: 'oar', name: 'Outstanding Accounts Receivable (OAR)', group: 'Finance & Process', display: '10.00K', value: 10000, status: 'available', formula: 'Sum of DMBTR', columns: ['DMBTR'], rows_used: 3, detail: [] },
        { key: 'art', name: 'Accounts Receivable Turnover (ART)', group: 'Finance & Process', display: 'Not available', value: null, status: 'needs_data', missing: ["Rows with BLART = 'SD'"], detail: [] },
        { key: 'zones', name: 'Zone Distribution', group: 'Dealer Network', display: '2 zones', value: 2, status: 'available', detail: [{ label: 'West', count: 2, share: 50 }] },
      ],
    })),
  },
}))

import LiveKpis from './LiveKpis'

afterEach(cleanup)

describe('LiveKpis', () => {
  it('shows live values, the as-of date, and says what is missing instead of inventing a value', async () => {
    render(<LiveKpis wf="7" />)
    await waitFor(() => expect(screen.getByTestId('kpi-oar')).toBeTruthy())
    expect(screen.getByText('10.00K')).toBeTruthy()
    expect(screen.getByText(/as of 2026-06-30/)).toBeTruthy()
    expect(screen.getByText(/Missing: Rows with BLART = 'SD'/)).toBeTruthy()
    expect(screen.getByText('Dealer Network')).toBeTruthy()
    expect(screen.getByText(/50% · 2/)).toBeTruthy()
  })
})
