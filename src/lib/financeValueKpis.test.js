import { describe, expect, it } from 'vitest'
import { computeValue, num } from './financeValueKpis'

const facts = { invoiced: 1000, window_days: 100, period_from: '2024-01-01', period_to: '2024-04-09', annual_revenue: 3650, total_ar: 500, annual_cogs: null, notes: [] }
const kpis = [{ key: 'dso', value: 60, status: 'available' }]

describe('computeValue', () => {
  it('annual revenue comes from the data; a manual override wins', () => {
    expect(computeValue(facts, kpis, {}).revenue).toMatchObject({ value: 3650, basis: 'annualised' })
    expect(computeValue(facts, kpis, { annualRevenueOverride: '7300' }).revenue).toMatchObject({ value: 7300, basis: 'override' })
  })
  it('cash release = max(0, DSO - target) x sales / 365, and financing is that x WACC', () => {
    const r = computeValue(facts, kpis, { targetDso: 40, wacc: 10 })
    expect(r.cash.value).toBeCloseTo(20 * 3650 / 365)
    expect(r.financing.value).toBeCloseTo(r.cash.value * 0.1)
    expect(computeValue(facts, kpis, { targetDso: 90 }).cash.value).toBe(0)
  })
  it('bad debt: revenue x % by default, ECL x % when given', () => {
    expect(computeValue(facts, kpis, { badDebtPct: 0.5 }).badDebt.value).toBeCloseTo(3650 * 0.005)
    expect(computeValue(facts, kpis, { eclAmount: 1000, eclReductionPct: 10 }).badDebt.value).toBeCloseTo(100)
  })
  it('collection effort: direct amount, else FTEs x cost x %', () => {
    expect(computeValue(facts, kpis, { effortSaved: 500 }).effort.value).toBe(500)
    expect(computeValue(facts, kpis, { arFtes: 4, costPerFte: 1000, effortPct: 25 }).effort.value).toBe(1000)
    expect(computeValue(facts, kpis, {}).effort.value).toBeNull()
  })
  it('run rate is recurring only: cash release is never added', () => {
    const r = computeValue(facts, kpis, { effortSaved: 100 })
    expect(r.runRate.value).toBeCloseTo(r.badDebt.value + r.financing.value + 100)
  })
  it('missing data gives null, not a guess; zero DSO gives no release', () => {
    const none = computeValue({}, [], {})
    expect([none.revenue, none.cash, none.financing, none.badDebt, none.runRate, none.nwc].every((x) => x.value === null)).toBe(true)
    expect(computeValue(facts, [{ key: 'dso', value: 0, status: 'available' }], {}).cash.value).toBe(0)
  })
  it('NWC needs COGS (or overrides); then receivables + inventory - payables', () => {
    expect(computeValue(facts, kpis, {}).nwc.value).toBeNull()
    const r = computeValue(facts, kpis, { annualCogsOverride: 3650, dio: 40, dpo: 35 })
    expect(r.inventory.value).toBeCloseTo(400); expect(r.payables.value).toBeCloseTo(350)
    expect(r.nwc.value).toBeCloseTo(550)
    expect(r.receivables.basis).toBe('actual'); expect(r.inventory.basis).toBe('estimated')
    expect(computeValue(facts, kpis, { inventoryOverride: 10, payablesOverride: 4 }).nwc.value).toBe(506)
  })
  it('rejects blank, negative and non-numeric input', () => {
    expect([num(''), num(null), num('abc'), num(-5)]).toEqual([null, null, null, null])
    expect(num('0')).toBe(0)
  })
})
