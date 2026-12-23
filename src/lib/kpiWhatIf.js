/** What-if model for the "Live data KPIs" page.
 *
 *  The user edits a headline KPI; every KPI that depends on it is recalculated from the same relationships (below), the
 *  original values are kept, and the result also describes the KPI knowledge graph: which nodes and links are affected and
 *  which new nodes / links the change introduces.
 *
 *  Relationships (daily sales are held constant, as in any receivables what-if):
 *    Payment terms  -> DSO            every invoice's terms move by the same number of days
 *    DSO            -> OAR            OAR = daily sales x DSO, so OAR scales with DSO (only when DSO > 0)
 *    OAR            -> ART            ART = sales / receivables, so it moves the other way
 *    OAR            -> Aged receivables and Credit concentration (the amounts scale; the shares do not)
 *    Dealer count   -> Region / zone / IPANNO counts (scaled in proportion)
 *    Credit concentration -> the largest customer's share; the others share what is left
 */

export const EDITABLE = ['oar', 'dso', 'payment_terms', 'credit_concentration', 'dealer_count']
const UNITS = { oar: 'amount', dso: 'days', payment_terms: 'days', credit_concentration: '%', dealer_count: 'dealers' }
export const unitOf = (key) => UNITS[key]

export function fmtNum(v) {
  const a = Math.abs(v)
  for (const [div, suf] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= div) return `${(v / div).toFixed(2)}${suf}`
  return Number.isInteger(v) || a >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2)
}

/** "250M", "1.5B", "12,500", "45" -> number, or null when it is not a number. */
export function parseInput(text) {
  const m = String(text ?? '').trim().replace(/,/g, '').match(/^(-?\d+(?:\.\d+)?)\s*([kmb])?$/i)
  if (!m) return null
  return parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1)
}

const DISPLAY = {
  oar: (v) => fmtNum(v),
  dso: (v) => `${v.toFixed(1)} days`,
  payment_terms: (v) => `${Math.round(v)} days most common`,
  art: (v) => `${v.toFixed(2)}x`,
  credit_concentration: (v) => `${v.toFixed(1)}% in the largest customer`,
  dealer_count: (v) => `${Math.round(v).toLocaleString()} dealers`,
}
export const editText = (key, value) => (key === 'oar' ? fmtNum(value) : String(Math.round(value * 10) / 10))
const close = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

/** Recalculates the KPIs for `edits` ({key: number}). Returns { derived, impacted, edited }:
 *  derived[key] = { value, display, edited, rows: { label: { display, amount, count, share } } } for every KPI that changed. */
export function applyWhatIf(kpis, edits = {}) {
  const k = Object.fromEntries((kpis || []).map((x) => [x.key, x]))
  const val = (key) => (k[key] && k[key].value != null && k[key].status !== 'needs_data' ? Number(k[key].value) : null)
  const live = Object.fromEntries(Object.entries(edits).filter(([key, v]) => EDITABLE.includes(key) && val(key) != null && Number.isFinite(v)))
  const derived = {}
  if (!Object.keys(live).length) return { derived, impacted: [], edited: [] }

  const o = { oar: val('oar'), dso: val('dso'), pt: val('payment_terms'), art: val('art'), conc: val('credit_concentration'), n: val('dealer_count') }
  const s = { ...o }
  if (live.payment_terms != null) { s.pt = live.payment_terms; if (o.dso != null) s.dso = Math.max(0, o.dso + (s.pt - o.pt)) }
  if (live.dso != null) s.dso = Math.max(0, live.dso)
  if (live.oar != null) s.oar = live.oar
  else if (o.oar != null && o.dso > 0 && s.dso !== o.dso) s.oar = o.oar * (s.dso / o.dso)
  if (o.art != null && o.oar > 0 && s.oar > 0 && !close(s.oar, o.oar)) s.art = o.art * (o.oar / s.oar)
  if (live.credit_concentration != null) s.conc = Math.min(Math.max(live.credit_concentration, 0), 100)
  if (live.dealer_count != null) s.n = Math.max(1, Math.round(live.dealer_count))

  const put = (key, value, extra = {}) => {
    derived[key] = { value, display: DISPLAY[key] ? DISPLAY[key](value) : String(value), edited: key in live, rows: {}, ...extra }
    return derived[key]
  }
  if (s.oar !== o.oar) put('oar', s.oar)
  if (s.dso !== o.dso) put('dso', s.dso)
  if (s.pt !== o.pt) put('payment_terms', s.pt)
  if (s.art != null && o.art != null && !close(s.art, o.art)) put('art', s.art)
  if (s.conc !== o.conc) put('credit_concentration', s.conc)
  if (s.n !== o.n) put('dealer_count', s.n)

  const f = o.oar > 0 && s.oar != null ? s.oar / o.oar : 1
  if (!close(f, 1)) {
    const scale = (key) => {
      const rows = {}
      for (const r of k[key]?.detail || []) if (r.amount != null) rows[r.label] = { amount: r.amount * f, share: r.share }
      if (Object.keys(rows).length) derived[key] = { ...(derived[key] || { value: val(key), display: k[key].display, edited: false }), rows }
    }
    scale('aged_receivables')
    scale('credit_concentration')
  }
  if (s.conc !== o.conc && k.credit_concentration?.detail?.length) {
    const rows = derived.credit_concentration?.rows || {}
    const total = (s.oar ?? o.oar) || 0
    k.credit_concentration.detail.forEach((r, i) => {
      const share = i === 0 ? s.conc : r.share * ((100 - s.conc) / Math.max(100 - o.conc, 1e-9))
      rows[r.label] = { share: Math.round(share * 10) / 10, amount: (total * share) / 100 }
    })
    derived.credit_concentration = { ...derived.credit_concentration, rows }
  }
  if (s.n !== o.n) {
    const r = s.n / o.n
    for (const key of ['dealer_regions', 'zones']) {
      const rows = {}
      for (const row of k[key]?.detail || []) rows[row.label] = { count: Math.round(row.count * r), share: row.share }
      if (Object.keys(rows).length) derived[key] = { value: val(key), display: k[key].display, edited: false, rows }
    }
    if (val('unique_ids') != null) {
      const u = Math.min(Math.round(val('unique_ids') * r), s.n)
      derived.unique_ids = { value: u, display: `${u} unique of ${s.n} dealers`, edited: false, rows: {} }
    }
  }
  return { derived, impacted: Object.keys(derived), edited: Object.keys(live), state: { orig: o, now: s } }
}

// ---------------------------------------------------------------- the KPI knowledge graph
const POS = {
  payment_terms: [90, 70], dso: [300, 70], oar: [510, 70], art: [720, 70],
  aged_receivables: [300, 190], credit_concentration: [510, 190],
  dealer_count: [90, 310], dealer_regions: [300, 310], zones: [510, 310], unique_ids: [720, 310],
}
const LINKS = [
  ['payment_terms', 'dso', 'shifts'], ['dso', 'oar', 'drives'], ['oar', 'art', 'inverse of'],
  ['oar', 'aged_receivables', 'scales'], ['oar', 'credit_concentration', 'scales'],
  ['dealer_count', 'dealer_regions', 'spreads over'], ['dealer_count', 'zones', 'spreads over'], ['dealer_count', 'unique_ids', 'bounds'],
]

/** Nodes and links the change adds to the graph (risk / opportunity nodes, new causal links). Each is flagged `isNew`. */
function newElements(st, kpis) {
  const { orig: o, now: s } = st
  const nodes = [], links = []
  const add = (id, name, detail, tone, at, from, label) => {
    nodes.push({ id, name, detail, tone, isNew: true, x: at[0], y: at[1] })
    links.push({ from, to: id, label, isNew: true })
  }
  if (o.oar > 0 && s.oar != null) {
    const d = (s.oar - o.oar) / o.oar
    if (d >= 0.1) add('new:cash-tied', 'Cash tied up in receivables', `+${fmtNum(s.oar - o.oar)} (${Math.round(d * 100)}%) more cash locked in`, 'red', [510, -50], 'oar', 'increases')
    else if (d <= -0.1) add('new:cash-released', 'Cash released', `${fmtNum(o.oar - s.oar)} (${Math.round(-d * 100)}%) freed up`, 'amber', [510, -50], 'oar', 'releases')
  }
  if (o.dso != null && s.dso - o.dso >= 5) add('new:collection-delay', 'Collection delay risk', `DSO +${(s.dso - o.dso).toFixed(1)} days`, 'red', [300, -50], 'dso', 'raises')
  if (s.conc != null && s.conc >= 25 && s.conc > o.conc) add('new:concentration-risk', 'Concentration risk', `${s.conc.toFixed(1)}% sits with one customer`, 'red', [720, 190], 'credit_concentration', 'triggers')
  if (o.pt != null && Math.abs(s.pt - o.pt) >= 5 && o.oar != null && Math.abs(s.oar - o.oar) > 0)
    links.push({ from: 'payment_terms', to: 'oar', label: s.pt > o.pt ? 'extends exposure' : 'shortens exposure', isNew: true })
  if (o.n > 0 && s.n != null && Math.abs(s.n - o.n) / o.n >= 0.1) {
    const up = s.n > o.n
    add('new:network', up ? 'Network expansion' : 'Coverage gap', `${Math.abs(s.n - o.n).toLocaleString()} ${up ? 'more' : 'fewer'} dealers`, up ? 'amber' : 'red', [90, 190], 'dealer_count', up ? 'adds' : 'removes')
  }
  return { nodes, links }
}

/** The graph for the current edits: every KPI node (with its original value and, when affected, the new one in red),
 *  the links that carry the change, and the new nodes / links. */
export function impactGraph(kpis, edits) {
  const res = applyWhatIf(kpis, edits)
  const byKey = Object.fromEntries((kpis || []).map((x) => [x.key, x]))
  const hit = new Set(res.impacted)
  const nodes = Object.keys(POS).filter((key) => byKey[key]).map((key) => ({
    id: key, name: byKey[key].name, x: POS[key][0], y: POS[key][1], original: byKey[key].display,
    updated: hit.has(key) ? res.derived[key].display : null, affected: hit.has(key), edited: res.edited.includes(key),
  }))
  const links = LINKS.filter(([a, b]) => byKey[a] && byKey[b]).map(([from, to, label]) => ({ from, to, label, affected: hit.has(to) && hit.has(from) }))
  const extra = res.state ? newElements(res.state, kpis) : { nodes: [], links: [] }
  return { ...res, graph: { nodes: [...nodes, ...extra.nodes], links: [...links, ...extra.links] } }
}

// ---------------------------------------------------------------- shared with the Digital Twin view
const KEY = (wf) => `afx_kpi_whatif_${wf}`
export const WHATIF_EVENT = 'afx_kpi_whatif'

export function saveWhatIf(wf, edits, graph) {
  try {
    if (!Object.keys(edits).length) sessionStorage.removeItem(KEY(wf))
    else sessionStorage.setItem(KEY(wf), JSON.stringify({ edits, graph, at: Date.now() }))
  } catch { /* storage unavailable: the page still works, the twin view just will not see it */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(WHATIF_EVENT, { detail: { wf } }))
}

export function loadWhatIf(wf) {
  try {
    return JSON.parse(sessionStorage.getItem(KEY(wf)) || 'null')
  } catch {
    return null
  }
}
