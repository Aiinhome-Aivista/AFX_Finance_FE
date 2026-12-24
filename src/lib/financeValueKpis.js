/** Value / working-capital KPIs for the Live data KPIs page (separate from the Company Profile headline model, valueModel.js).
 *
 *  Facts come from the uploaded data (backend `value_facts` + the existing DSO KPI); assumptions come from the user.
 *  Every figure carries its basis: 'actual' (from the data), 'annualised' (data scaled to a year), 'estimated' (needs an
 *  assumption such as DIO / DPO) or 'override' (typed by the user). Missing inputs give null, never a made-up number.
 *
 *    Annual revenue   = invoiced x 365 / W                    (or the override)
 *    Cash release     = max(0, DSO - target DSO) x annual credit sales / 365      (ONE-TIME, not recurring)
 *    Financing avoided= cash release x WACC
 *    Bad debt         = annual revenue x bad-debt reduction %  (or ECL x ECL reduction %)
 *    Collection effort= direct amount, else FTEs x loaded cost / FTE x effort saved %
 *    Run rate         = bad debt + financing avoided + collection effort     (cash release is excluded: no double counting)
 *    NWC              = receivables + inventory - payables     (inventory / payables = annual COGS / 365 x DIO / DPO)
 */

export const DEFAULTS = {
  targetDso: 40, wacc: 10, badDebtPct: 0.5, eclReductionPct: 0,
  effortSaved: '', arFtes: '', costPerFte: '', effortPct: '',
  dio: 40, dpo: 35,
  annualRevenueOverride: '', currentDsoOverride: '', eclAmount: '', annualCogsOverride: '', inventoryOverride: '', payablesOverride: '',
}

/** '' / null / NaN / negative -> null ("not provided"); otherwise the number. */
export const num = (v) => {
  if (v === '' || v == null) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const pos = (v) => (v != null && v > 0 ? v : null)
const item = (value, basis, formula, note = '') => ({ value, basis, formula, note })

export function computeValue(facts, kpis, assumptions) {
  const a = { ...DEFAULTS, ...(assumptions || {}) }
  const f = facts || {}
  const kv = (key) => { const k = (kpis || []).find((x) => x.key === key); return k && k.status !== 'needs_data' && k.value != null ? Number(k.value) : null }
  const W = pos(f.window_days)
  const period = f.period_from && f.period_to ? `${f.period_from} to ${f.period_to} (${W} days)` : null

  const revOv = num(a.annualRevenueOverride)
  const revenue = revOv != null ? item(revOv, 'override', 'Manual annual revenue (Assumptions)')
    : f.annual_revenue != null && W ? item(f.annual_revenue, 'annualised', 'Annual revenue = net invoiced x 365 / W', `Invoiced ${f.invoiced} over ${period}`)
    : item(null, null, 'Annual revenue = net invoiced x 365 / W', 'Needs invoice dates in the data, or enter a manual annual revenue.')

  const dsoOv = num(a.currentDsoOverride)
  const dso = dsoOv != null ? item(dsoOv, 'override', 'Manual current DSO') : kv('dso') != null ? item(kv('dso'), 'actual', 'DSO KPI of this page') : item(null, null, 'DSO KPI', 'DSO is not available in the data.')
  const target = num(a.targetDso)
  const sales = revenue.value
  const cash = dso.value != null && target != null && sales != null
    ? item(Math.max(0, dso.value - target) * sales / 365, revenue.basis === 'override' || dso.basis === 'override' ? 'override' : 'annualised', 'max(0, DSO - target DSO) x annual credit sales / 365', 'One-time cash release, not annual savings.')
    : item(null, null, 'max(0, DSO - target DSO) x annual credit sales / 365', 'Needs DSO, a target DSO and annual revenue.')
  const wacc = num(a.wacc)
  const financing = cash.value != null && wacc != null ? item(cash.value * wacc / 100, 'estimated', 'Cash release x WACC') : item(null, null, 'Cash release x WACC', 'Needs the cash release and a WACC.')
  const ecl = pos(num(a.eclAmount)), eclPct = pos(num(a.eclReductionPct)), bdPct = num(a.badDebtPct)
  const badDebt = ecl != null && eclPct != null ? item(ecl * eclPct / 100, 'estimated', 'Expected credit loss x ECL reduction %')
    : sales != null && bdPct != null ? item(sales * bdPct / 100, 'estimated', 'Annual revenue x bad-debt reduction %')
    : item(null, null, 'Annual revenue x bad-debt reduction %', 'Needs annual revenue and a reduction %.')
  const direct = num(a.effortSaved), fte = num(a.arFtes), cost = num(a.costPerFte), eff = num(a.effortPct)
  const effort = direct != null ? item(direct, 'override', 'Direct annual collection-effort saving')
    : fte != null && cost != null && eff != null ? item(fte * cost * eff / 100, 'estimated', 'AR FTEs x loaded cost / FTE x effort saved %')
    : item(null, null, 'AR FTEs x loaded cost / FTE x effort saved %', 'Enter a direct amount or FTEs, cost per FTE and effort saved %.')

  const parts = [badDebt.value, financing.value, effort.value].filter((v) => v != null)
  const runRate = parts.length ? item(parts.reduce((s, v) => s + v, 0), 'estimated', 'Bad debt + financing avoided + collection effort', 'Recurring only; the one-time cash release is not included.') : item(null, null, 'Bad debt + financing avoided + collection effort', 'No recurring driver can be calculated yet.')

  const rec = f.total_ar != null ? item(f.total_ar, 'actual', 'Receivables (OAR from the data)') : item(null, null, 'Receivables (OAR)', 'Not available in the data.')
  const cogsOv = num(a.annualCogsOverride)
  const cogs = cogsOv != null ? item(cogsOv, 'override', 'Manual annual COGS') : f.annual_cogs != null ? item(f.annual_cogs, 'annualised', 'sum(quantity x unit cost) x 365 / W', f.cogs_source || '') : item(null, null, 'Annual COGS', 'Not in the data; enter annual COGS or the inventory and payables amounts.')
  const dio = num(a.dio), dpo = num(a.dpo)
  const invOv = num(a.inventoryOverride), payOv = num(a.payablesOverride)
  const inventory = invOv != null ? item(invOv, 'override', 'Manual inventory') : cogs.value != null && dio != null ? item(cogs.value / 365 * dio, 'estimated', 'Annual COGS / 365 x DIO') : item(null, null, 'Annual COGS / 365 x DIO', 'Needs COGS and DIO.')
  const payables = payOv != null ? item(payOv, 'override', 'Manual payables') : cogs.value != null && dpo != null ? item(cogs.value / 365 * dpo, 'estimated', 'Annual COGS / 365 x DPO') : item(null, null, 'Annual COGS / 365 x DPO', 'Needs COGS and DPO.')
  const nwc = [rec, inventory, payables].every((x) => x.value != null) ? item(rec.value + inventory.value - payables.value, 'estimated', 'Receivables + inventory - payables', 'Receivables are actual; inventory and payables are estimated or overridden.') : item(null, null, 'Receivables + inventory - payables', 'Needs receivables, inventory and payables.')

  return { period, notes: f.notes || [], revenue, dso, cash, financing, badDebt, effort, runRate, receivables: rec, cogs, inventory, payables, nwc }
}
