import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'

const kpisMock = vi.fn()
vi.mock('../../api', () => ({ analyst: { kpis: (...a) => kpisMock(...a) } }))
import LiveKpis from './LiveKpis'

const payload = (mode = 'dataset', note = 'Reporting date 2026-10-31 (from a KEY_DATE column in the data)') => ({
  as_of: '2026-12-24', kpis: [
    { key: 'oar', name: 'Outstanding Accounts Receivable (OAR)', group: 'Finance & Process', display: '53.02M', value: 53022896.89, status: 'available', formula: 'SUM(signed amount)', columns: [], rows_used: 1266, detail: [],
      snapshot: mode, snapshot_note: note, sources: ['open.csv', 'cleared.csv'], period: '2026-10-31', calc: [{ label: 'Open items counted', value: '1,266' }] },
    { key: 'aged_receivables', name: 'Aged Receivables Analysis', group: 'Finance & Process', display: '2.9% overdue by more than 30 days', value: 2.9, status: 'available', formula: 'x', columns: [], rows_used: 970,
      detail: [{ label: '1-30 days overdue', amount: 28268999.99, count: 424, share: 49.6, count_share: 43.7 }] },
    { key: 'dso', name: 'Average Days Sales Outstanding (DSO)', group: 'Finance & Process', display: 'Insufficient Data', value: null, status: 'needs_data', missing: ['Net credit sales for the reporting period'], detail: [] },
  ],
})
afterEach(() => { cleanup(); kpisMock.mockReset() })

describe('LiveKpis: reporting date, sources and calculation details', () => {
  it('shows the snapshot line, source files, calculation details, count shares and Insufficient Data', async () => {
    kpisMock.mockResolvedValue(payload())
    render(<LiveKpis wf="9" />)
    await waitFor(() => expect(screen.getByTestId('kpi-oar')).toBeTruthy())
    expect(screen.getByTestId('kpi-snapshot').textContent).toContain('2026-10-31')
    expect(screen.getByTestId('calc-oar').textContent).toContain('Open items counted')
    expect(screen.getByTestId('calc-oar').textContent).toContain('open.csv, cleared.csv')
    expect(screen.getByText(/43.7%/)).toBeTruthy() // count-based share next to the amount-based one
    expect(screen.getByText('Insufficient Data')).toBeTruthy()
    expect(screen.getByText(/Missing: Net credit sales/)).toBeTruthy()
  })

  it('asks the API for the chosen reporting date and warns that a later date is a simulation', async () => {
    kpisMock.mockResolvedValue(payload())
    render(<LiveKpis wf="9" />)
    await waitFor(() => expect(screen.getByTestId('kpi-oar')).toBeTruthy())
    expect(kpisMock).toHaveBeenLastCalledWith('9', false, undefined)
    kpisMock.mockResolvedValue(payload('future_simulation', 'Reporting date 2027-03-31 is after the data: SIMULATION'))
    fireEvent.change(screen.getByLabelText('Reporting date'), { target: { value: '2027-03-31' } })
    await waitFor(() => expect(kpisMock).toHaveBeenLastCalledWith('9', false, '2027-03-31'))
    await waitFor(() => expect(screen.getByTestId('kpi-snapshot').textContent).toContain('SIMULATION'))
    expect(screen.getByTestId('kpi-snapshot').className).toContain('amber')
  })
})
