import { describe, expect, it } from 'vitest'
import { DRIVERS, computeHeadline, defaultDrivers, fmCompact, fmMoney, valueByAgent } from './valueModel'

describe('valueModel', () => {
  it('matches the backend at default drivers (same pinned numbers as test_company_financials.py)', () => {
    const h = computeHeadline(defaultDrivers(), 60)
    expect(Math.round(h.total_annual_value)).toBe(345026)
    expect(h.fte_equivalent.toFixed(2)).toBe('5.31')
    expect([h.close_days_current, h.close_days_projected]).toEqual([12, 8])
    expect(h.value_vs_finance_cost_pct.toFixed(1)).toBe('13.3')
    expect(Math.round(h.three_year_value_flat)).toBe(1035077)
    expect(Object.keys(h).sort()).toEqual(['adoption_pct', 'close_days_current', 'close_days_projected',
      'fte_equivalent', 'three_year_value_flat', 'total_annual_value', 'value_vs_finance_cost_pct'])
  })

  it('reproduces the reference example at 47% adoption', () => {
    const h = computeHeadline(defaultDrivers(), 47)
    expect(fmMoney(h.total_annual_value)).toBe('$270K')
    expect(h.fte_equivalent.toFixed(1)).toBe('4.2')
    expect(h.close_days_projected).toBe(9)
    expect(Math.round(h.value_vs_finance_cost_pct)).toBe(10)
    expect(fmMoney(h.three_year_value_flat)).toBe('$811K')
  })

  it('has the 15 reference drivers in order with the reference defaults', () => {
    expect(DRIVERS.map((f) => f.key)).toEqual(['revenueM', 'financeFtes', 'fteCostK', 'invoices', 'costPerInvoice',
      'errorRate', 'errorCost', 'apFtes', 'arFtes', 'closeFtes', 'planFtes', 'closeDays', 'dso', 'badDebtPct', 'wacc'])
    expect(DRIVERS.map((f) => f.default)).toEqual([500, 40, 65, 60000, 8, 3, 45, 8, 6, 8, 5, 12, 52, 1, 10])
  })

  it('every driver moves the headline', () => {
    const d = defaultDrivers()
    const base = computeHeadline(d, 60).total_annual_value
    for (const k of ['closeFtes', 'errorRate', 'errorCost', 'invoices', 'costPerInvoice', 'closeDays', 'fteCostK'])
      expect(computeHeadline({ ...d, [k]: 0 }, 60).total_annual_value).not.toBe(base)
  })

  it('responds to drivers and adoption', () => {
    const d = defaultDrivers()
    expect(computeHeadline(d, 100).total_annual_value).toBeCloseTo(computeHeadline(d, 50).total_annual_value * 2, 4)
    expect(computeHeadline({ ...d, invoices: 0 }, 60).total_annual_value).toBeLessThan(
      computeHeadline(d, 60).total_annual_value)
  })

  it('never divides by zero', () => {
    const h = computeHeadline({ ...defaultDrivers(), financeFtes: 0, fteCostK: 0 }, 60)
    expect(h.value_vs_finance_cost_pct).toBe(0)
    expect(h.fte_equivalent).toBe(0)
  })

  it('formats money like the reference sheet', () => {
    expect(fmMoney(790003)).toBe('$790K')
    expect(fmMoney(3287671)).toBe('$3.29M')
    expect(fmMoney(250)).toBe('$250')
  })
})

describe('compact formatting for large figures', () => {
  it('uses K/M/B/T suffixes and commas, never a 14-digit string', () => {
    expect(fmMoney(4325097170000)).toBe('$4.33T')
    expect(fmMoney(4325097170)).toBe('$4.33B')
    expect(fmMoney(999999)).toBe('$1.00M')
    expect(fmMoney(0)).toBe('$0')
    expect(fmMoney(-1500)).toBe('-$2K')
    expect(fmCompact(0.04, 1)).toBe('0.0')
    expect(fmCompact(5.31, 1)).toBe('5.3')
    expect(fmCompact(1234567, 1)).toBe('1.23M')
    expect(fmCompact(420)).toBe('420')
  })
})

describe('Value by agent', () => {
  it('has the 5 reference rows, biggest first, and adds up to the headline total at any input', () => {
    for (const [drivers, adoption] of [[defaultDrivers(), 60], [{ ...defaultDrivers(), invoices: 123456, closeFtes: 11.5, closeDays: 20 }, 47], [{}, 100]]) {
      const { rows, total } = valueByAgent(drivers, adoption)
      expect(rows.length).toBe(5)
      expect(rows.map((r) => r.value)).toEqual([...rows.map((r) => r.value)].sort((a, b) => b - a))
      expect(total).toBeCloseTo(computeHeadline(drivers, adoption).total_annual_value, 4)
    }
  })
  it('pins the default-roster rows at defaults and 60% adoption', () => {
    const { rows } = valueByAgent(defaultDrivers(), 60)
    const by = Object.fromEntries(rows.map((r) => [r.line, Math.round(r.value)]))
    expect(by['Invoice-processing cost reduction']).toBe(144000)
    expect(by['Exception/error cost avoided']).toBe(24300)
    expect(by['Reconciliation labour']).toBe(76440)
    expect(by['Close compression 12d → 8d (capacity value)']).toBe(53486)
    expect(by['Report/pack compilation']).toBe(46800)
  })
  it('is all zeros for zero drivers without NaN', () => {
    const z = Object.fromEntries(DRIVERS.map((d) => [d.key, 0]))
    expect(valueByAgent(z, 60).total).toBe(0)
  })
})
