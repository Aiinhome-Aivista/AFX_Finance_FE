import { useRef, useState } from 'react'

// Charts for the RAG chat. Payload: { chart_type: 'bar'|'pie'|'line', title, x_label, y_label, labels[], values[] }.
const PALETTE = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#6366f1']
const full = (v) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })
const compact = (v) => {
  const n = Number(v)
  const a = Math.abs(n)
  if (a >= 1e9) return `${+(n / 1e9).toFixed(2)}B`
  if (a >= 1e6) return `${+(n / 1e6).toFixed(2)}M`
  if (a >= 1e4) return `${+(n / 1e3).toFixed(1)}K`
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
const short = (s, n = 12) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s))

function niceScale(min, max, ticks = 4) {
  if (min === max) max = min + 1
  const span = max - min
  const step0 = span / ticks
  const p = 10 ** Math.floor(Math.log10(step0))
  const f = step0 / p
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const out = []
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10))
  return { lo, hi, ticks: out }
}

function Tooltip({ tip }) {
  if (!tip) return null
  return (
    <div
      role="tooltip"
      style={{ left: tip.x, top: tip.y - 10 }}
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs shadow-lg"
    >
      <p className="font-semibold text-ink">{tip.title}</p>
      {tip.lines.map((l) => <p key={l} className="text-muted">{l}</p>)}
    </div>
  )
}

const W = 520
const H = 230
const M = { t: 16, r: 14, b: 54, l: 52 }

function Axes({ sc, y }) {
  return sc.ticks.map((t) => (
    <g key={t}>
      <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
      <text x={M.l - 6} y={y(t) + 3.5} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.6">{compact(t)}</text>
    </g>
  ))
}

function Cartesian({ chart, kind, setTip }) {
  const { labels, values, x_label: xl, y_label: yl } = chart
  const sc = niceScale(Math.min(0, ...values), Math.max(0, ...values))
  const iw = W - M.l - M.r
  const ih = H - M.t - M.b
  const y = (v) => M.t + ih - ((v - sc.lo) / (sc.hi - sc.lo)) * ih
  const slot = iw / labels.length
  const cx = (i) => (kind === 'line' ? M.l + (labels.length === 1 ? iw / 2 : (i / (labels.length - 1)) * iw) : M.l + slot * i + slot / 2)
  const every = Math.max(1, Math.ceil(labels.length / 12))
  const show = (e, i) => {
    const box = e.currentTarget.ownerSVGElement.parentElement.getBoundingClientRect()
    const r = e.currentTarget.getBoundingClientRect()
    setTip({ x: r.left + r.width / 2 - box.left, y: r.top - box.top, title: labels[i], lines: [`${yl}: ${full(values[i])}`] })
  }
  const path = values.map((v, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full select-none text-ink" role="img" aria-label={chart.title}>
      <Axes sc={sc} y={y} />
      <line x1={M.l} x2={W - M.r} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.35" />
      {kind === 'bar' && values.map((v, i) => {
        const bw = Math.min(slot * 0.62, 44)
        const top = Math.min(y(v), y(0))
        return (
          <rect key={i} data-testid="chart-mark" x={cx(i) - bw / 2} y={top} width={bw} height={Math.max(Math.abs(y(v) - y(0)), 1.5)} rx="3"
            fill={PALETTE[0]} className="cursor-pointer hover:brightness-110" onMouseEnter={(e) => show(e, i)} onMouseLeave={() => setTip(null)} />
        )
      })}
      {kind === 'line' && (
        <>
          <path d={`${path} L${cx(values.length - 1)},${y(0)} L${cx(0)},${y(0)} Z`} fill={PALETTE[1]} opacity="0.12" />
          <path d={path} fill="none" stroke={PALETTE[1]} strokeWidth="2.4" strokeLinejoin="round" />
          {values.map((v, i) => (
            <circle key={i} data-testid="chart-mark" cx={cx(i)} cy={y(v)} r="4.5" fill={PALETTE[1]} stroke="#fff" strokeWidth="1.5"
              className="cursor-pointer" onMouseEnter={(e) => show(e, i)} onMouseLeave={() => setTip(null)} />
          ))}
        </>
      )}
      {labels.map((l, i) => (i % every === 0 ? (
        <text key={i} transform={`translate(${cx(i)}, ${H - M.b + 14}) rotate(-25)`} textAnchor="end" fontSize="10" fill="currentColor" opacity="0.75">{short(l)}</text>
      ) : null))}
      <text x={M.l + iw / 2} y={H - 4} textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.55">{xl}</text>
      <text x={M.l} y={10} fontSize="10" fill="currentColor" opacity="0.55">{yl}</text>
    </svg>
  )
}

function Pie({ chart, setTip }) {
  const { labels, values, y_label: yl } = chart
  const total = values.reduce((s, v) => s + Math.max(v, 0), 0) || 1
  const cx = 100
  const cy = 100
  const R = 84
  const r = 48
  let a0 = -Math.PI / 2
  const arcs = values.map((v, i) => {
    const frac = Math.max(v, 0) / total
    const a1 = a0 + frac * Math.PI * 2 - (frac >= 0.999 ? 0.0001 : 0)
    const pt = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]
    const [x0, y0] = pt(R, a0)
    const [x1, y1] = pt(R, a1)
    const [x2, y2] = pt(r, a1)
    const [x3, y3] = pt(r, a0)
    const large = a1 - a0 > Math.PI ? 1 : 0
    a0 += frac * Math.PI * 2
    return { i, pct: (frac * 100).toFixed(1), color: PALETTE[i % PALETTE.length], d: `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${large} 0 ${x3},${y3} Z` }
  })
  const show = (e, a) => {
    const box = e.currentTarget.ownerSVGElement.parentElement.parentElement.getBoundingClientRect()
    const rc = e.currentTarget.getBoundingClientRect()
    setTip({ x: rc.left + rc.width / 2 - box.left, y: rc.top - box.top, title: labels[a.i], lines: [`${yl}: ${full(values[a.i])}`, `Share: ${a.pct}%`] })
  }
  return (
    <div className="flex h-full w-full items-center justify-center gap-4">
      <svg viewBox="0 0 200 200" className="h-full max-h-52 w-auto shrink-0 select-none" role="img" aria-label={chart.title}>
        {arcs.map((a) => (
          <path key={a.i} data-testid="chart-mark" d={a.d} fill={a.color} stroke="#fff" strokeWidth="1" className="cursor-pointer hover:brightness-110"
            onMouseEnter={(e) => show(e, a)} onMouseLeave={() => setTip(null)} />
        ))}
        <text x={cx} y={cy - 2} textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.6">Total</text>
        <text x={cx} y={cy + 13} textAnchor="middle" fontSize="13" fontWeight="bold" fill="currentColor">{compact(total)}</text>
      </svg>
      <ul className="max-h-48 space-y-1 overflow-auto text-xs">
        {arcs.map((a) => (
          <li key={a.i} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
            <span className="text-ink">{labels[a.i]}</span>
            <span className="text-muted">{a.pct}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function ChatChart({ chart }) {
  const [tip, setTip] = useState(null)
  const ref = useRef(null)
  if (!chart || !Array.isArray(chart.labels) || !Array.isArray(chart.values) || chart.labels.length < 2) return null
  const kind = ['bar', 'pie', 'line'].includes(chart.chart_type) ? chart.chart_type : 'bar'
  return (
    <div className="max-w-md rounded-xl border border-line bg-surface p-2 shadow-2xs" data-testid="chat-chart" data-chart-type={kind}>
      <p className="px-1 text-[11px] font-semibold text-muted">{chart.title}</p>
      <div ref={ref} className="relative h-48 w-full">
        <Tooltip tip={tip} />
        {kind === 'pie' ? <Pie chart={chart} setTip={setTip} /> : <Cartesian chart={chart} kind={kind} setTip={setTip} />}
      </div>
    </div>
  )
}
