/** Headline business-value model for the Company Profile.
 *  Mirrors AFX_Finance_BE/app/services/value_model.py, which copies the "Value drivers" card, benchmarks and
 *  per-agent VALUE_RULES of Finance_Process_Agentifier.html:  user drivers x industry benchmark x adoption ramp.
 *  The backend recomputes the headline on save; valueModel.test.js pins both to the same numbers. */

// The 15 drivers of the reference card, in its order (5 per row). No min/max: the only rule is filled and > 0.
export const DRIVERS = [
  { key: 'revenueM', label: 'Annual revenue (₹ Cr)', default: 500 },
  { key: 'financeFtes', label: 'Finance FTEs (total)', default: 40 },
  { key: 'fteCostK', label: 'Fully-loaded cost per FTE (₹K/yr)', default: 65 },
  { key: 'invoices', label: 'Vendor invoices per year', default: 60000 },
  { key: 'costPerInvoice', label: 'Cost per invoice processed (₹)', default: 8 },
  { key: 'errorRate', label: 'Invoice/transaction error rate (%)', default: 3 },
  { key: 'errorCost', label: 'Cost per error/exception (₹)', default: 45 },
  { key: 'apFtes', label: 'AP / P2P FTEs', default: 8 },
  { key: 'arFtes', label: 'AR / collections FTEs', default: 6 },
  { key: 'closeFtes', label: 'Close & reporting FTEs', default: 8 },
  { key: 'planFtes', label: 'FP&A / planning FTEs', default: 5 },
  { key: 'closeDays', label: 'Current close duration (working days)', default: 12 },
  { key: 'dso', label: 'Current DSO (days)', default: 52 },
  { key: 'badDebtPct', label: 'Bad debt (% of revenue)', default: 1 },
  { key: 'wacc', label: 'WACC (%)', default: 10 },
]

export const DEFAULT_ADOPTION = 60
export const ADOPTION_MIN = 10
export const ADOPTION_MAX = 100

export const defaultDrivers = () => Object.fromEntries(DRIVERS.map((f) => [f.key, f.default]))
// What a brand-new profile starts with: every driver at 0 until the user enters their own figures.
export const zeroDrivers = () => Object.fromEntries(DRIVERS.map((f) => [f.key, 0]))

// Benchmarks copied from the reference BENCH table.
const APBOTS_COST_CUT = 0.5
const ERR_CUT = 0.5
const RECON_AUTO = 0.7
const CLOSE_CUT = 0.6
const REPORT_AUTO = 0.6

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** The reference computeValue() with its default roster (no process captured): Invoice Capture & Matching,
 *  Reconciliation, Close Task Orchestrator and Report Compilation. */
export function computeHeadline(drivers, adoptionPct = DEFAULT_ADOPTION) {
  const d = {}
  for (const [k, v] of Object.entries({ ...defaultDrivers(), ...drivers })) d[k] = num(v)
  const a = num(adoptionPct) / 100
  const fteCost = d.fteCostK * 1000
  const total =
    d.invoices * d.costPerInvoice * APBOTS_COST_CUT * a +
    d.invoices * (d.errorRate / 100) * d.errorCost * ERR_CUT * a +
    RECON_AUTO * 0.35 * d.closeFtes * fteCost * a +
    d.closeFtes * fteCost * (d.closeDays / 21) * CLOSE_CUT * a * 0.5 +
    REPORT_AUTO * 0.25 * d.closeFtes * fteCost * a
  const financeCost = d.financeFtes * fteCost
  return {
    adoption_pct: num(adoptionPct),
    total_annual_value: total,
    fte_equivalent: fteCost ? total / fteCost : 0,
    close_days_current: d.closeDays,
    close_days_projected: Math.min(d.closeDays, Math.max(2, Math.round(d.closeDays * (1 - CLOSE_CUT * a)))),
    value_vs_finance_cost_pct: financeCost ? (100 * total) / financeCost : 0,
    three_year_value_flat: total * 3,
  }
}

const SUFFIXES = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M']]
const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** Compact number: 1,234 below 10K... K/M/B/T above, so a card never has to show 14 digits. `decimals` applies to
 *  values under 1,000 only (FTE counts keep one decimal). */
export function fmCompact(n, decimals = 0) {
  const v = num(n)
  const abs = Math.abs(v)
  for (const [size, suffix] of SUFFIXES) {
    if (abs >= size) return `${(v / size).toFixed(2)}${suffix}`
  }
  if (abs >= 1e3) {
    const k = Math.round(v / 1e3)
    return Math.abs(k) >= 1000 ? `${(v / 1e6).toFixed(2)}M` : `${k}K`
  }
  return decimals ? v.toFixed(decimals) : grouped.format(v)
}

// Benchmark sources, verbatim from the reference BENCH table.
const SRC = {
  apBots: 'asset-manager finance-ops innovation deck: 3× cycle time, >50% cost cut; OCR 95%+ accuracy',
  errCut: '3-way-match discipline + 100%-population screening vs 25-sample audits',
  reconAuto: 'RPA/AI heatmap: general accounting highly automatable; % journals first-time error-free KPI',
  closeCut: 'ontology: close 18 days → 1 week typical (≈60%); world-class ≈2 days',
  reportAuto: 'reporting-factory modernization pattern (flash & PVGM automation)',
}

/** The reference "Value by agent" table for its default roster, one row per value line, biggest first. The rows add
 *  up to computeHeadline().total_annual_value (same formulas, same benchmarks). */
export function valueByAgent(drivers, adoptionPct = DEFAULT_ADOPTION) {
  const d = {}
  for (const [k, v] of Object.entries({ ...defaultDrivers(), ...drivers })) d[k] = num(v)
  const a = num(adoptionPct) / 100
  const fteCost = d.fteCostK * 1000
  const newDays = Math.min(d.closeDays, Math.max(2, Math.round(d.closeDays * (1 - CLOSE_CUT * a))))
  const rows = [
    { agent: 'Invoice Capture & Matching Agent', line: 'Invoice-processing cost reduction',
      formula: 'invoices × cost/invoice × 50% (AP-bots benchmark) × adoption',
      value: d.invoices * d.costPerInvoice * APBOTS_COST_CUT * a, source: SRC.apBots },
    { agent: 'Invoice Capture & Matching Agent', line: 'Exception/error cost avoided',
      formula: 'invoices × error% × cost/error × 50% error-cut × adoption',
      value: d.invoices * (d.errorRate / 100) * d.errorCost * ERR_CUT * a, source: SRC.errCut },
    { agent: 'Reconciliation Agent', line: 'Reconciliation labour',
      formula: '70% recon-automation share × 35% of close-team cost × adoption',
      value: RECON_AUTO * 0.35 * d.closeFtes * fteCost * a, source: SRC.reconAuto },
    { agent: 'Close Task Orchestrator', line: `Close compression ${d.closeDays}d → ${newDays}d (capacity value)`,
      formula: 'close-team cost × close-days share of month × cycle-cut × adoption',
      value: d.closeFtes * fteCost * (d.closeDays / 21) * CLOSE_CUT * a * 0.5, source: SRC.closeCut },
    { agent: 'Report Compilation Agent', line: 'Report/pack compilation',
      formula: '60% report-automation share × 25% of close/reporting cost × adoption',
      value: REPORT_AUTO * 0.25 * d.closeFtes * fteCost * a, source: SRC.reportAuto },
  ].sort((x, y) => y.value - x.value)
  return { rows, total: rows.reduce((sum, r) => sum + r.value, 0) }
}

/** $ formatting like the reference sheet's fm(), extended with B and T. */
export function fmMoney(n) {
  const v = num(n)
  return `${v < 0 ? '-' : ''}$${fmCompact(Math.abs(v))}`
}
