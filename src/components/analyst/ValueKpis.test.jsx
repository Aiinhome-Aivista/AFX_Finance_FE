import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ValueKpis from './ValueKpis'

const facts = { invoiced: 1000, window_days: 100, period_from: '2024-01-01', period_to: '2024-04-09', annual_revenue: 3650, total_ar: 500, annual_cogs: null, notes: [] }
const kpis = [{ key: 'dso', value: 60, status: 'available' }]
afterEach(cleanup)
beforeEach(() => { const m = new Map(); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) } })

describe('ValueKpis', () => {
  it('shows values calculated from the dataset and flags what is not available', () => {
    render(<ValueKpis wf="1" facts={facts} kpis={kpis} />)
    expect(screen.getByTestId('vk-revenue').textContent).toContain('3.65K')
    expect(screen.getByTestId('vk-revenue').textContent).toContain('Annualised')
    expect(screen.getByTestId('vk-nwc').textContent).toContain('Not available')
  })
  it('lists the detected fields and checks', () => {
    render(<ValueKpis wf="3" facts={{ ...facts, mapping: { amount: 'DMBTR' }, validation: ['100.0% of billing rows have a readable invoice date'] }} kpis={kpis} />)
    expect(screen.getByTestId('vk-mapping').textContent).toContain('DMBTR')
    expect(screen.getByTestId('vk-mapping').textContent).toContain('readable invoice date')
  })
  it('recalculates immediately when an assumption changes', () => {
    render(<ValueKpis wf="2" facts={facts} kpis={kpis} />)
    const before = screen.getByTestId('vk-cash').textContent
    fireEvent.change(screen.getByLabelText('Target DSO'), { target: { value: '30' } })
    expect(screen.getByTestId('vk-cash').textContent).not.toBe(before)
    fireEvent.change(screen.getByLabelText('Annual COGS override'), { target: { value: '3650' } })
    expect(screen.getByTestId('vk-nwc').textContent).toContain('Estimated')
  })
})
