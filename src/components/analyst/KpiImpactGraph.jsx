import React, { useEffect, useRef, useState } from 'react'

const W = 200
const H = 104
const RED = '#F43F5E'
const AMBER = '#F59E0B'
const BASE = { x: -10, y: -140, w: 1180, h: 640 } // the whole graph, with room for the new nodes above
const MIN = 0.5
const MAX = 3

// Word-wrap into at most `max` lines of ~`n` characters (long words are split; only overflow past `max` is cut).
function wrapText(text, n, max = 3) {
  const out = []
  let cur = ''
  for (let w of String(text || '').split(/\s+/).filter(Boolean)) {
    while (w.length > n) { if (cur) { out.push(cur); cur = '' } out.push(w.slice(0, n)); w = w.slice(n) }
    if (!cur) cur = w
    else if (cur.length + 1 + w.length <= n) cur += ` ${w}`
    else { out.push(cur); cur = w }
  }
  if (cur) out.push(cur)
  if (out.length > max) { out.length = max; out[max - 1] = `${out[max - 1].slice(0, n - 1)}…` }
  return out
}

// Spread the stored layout so every edge and its label stays visible between the nodes.
const SX = 1.3
const SY = 1.3
const sp = (n) => ({ ...n, x: n.x * SX, y: n.y * SY })

// Edge between two node boxes: side to side on a row, top/bottom on a column, bottom-to-top otherwise.
function route(a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < 5) {
    const s = dy > 0 ? 1 : -1
    const [x1, y1, x2, y2] = [a.x, a.y + (s * H) / 2, b.x, b.y - (s * H) / 2]
    return { d: `M${x1} ${y1} L${x2} ${y2}`, mx: x1, my: (y1 + y2) / 2 }
  }
  if (Math.abs(dy) < 5) {
    const s = dx > 0 ? 1 : -1
    const [x1, y1, x2, y2] = [a.x + (s * W) / 2, a.y, b.x - (s * W) / 2, b.y]
    return { d: `M${x1} ${y1} L${x2} ${y2}`, mx: (x1 + x2) / 2, my: y1 }
  }
  const s = dy > 0 ? 1 : -1
  const [x1, y1, x2, y2] = [a.x, a.y + (s * H) / 2, b.x, b.y - (s * H) / 2]
  const m = (y1 + y2) / 2
  return { d: `M${x1} ${y1} C${x1} ${m} ${x2} ${m} ${x2} ${y2}`, mx: (x1 + x2) / 2, my: m }
}

/** The KPI knowledge graph with the what-if applied: affected nodes glow and show original -> new (red), links that carry
 *  the change are red, new nodes / links carry a NEW badge (dashed links). Zoom with the buttons, ctrl + wheel or
 *  drag to pan. */
export default function KpiImpactGraph({ graph, compact = false }) {
  const [z, setZ] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [focus, setFocus] = useState(null)
  const drag = useRef(null)
  const wrap = useRef(null)

  const zoomBy = (f) => setZ((v) => Math.min(MAX, Math.max(MIN, Math.round(v * f * 100) / 100)))
  const fit = () => { setZ(1); setPan({ x: 0, y: 0 }) }

  useEffect(() => {
    const el = wrap.current
    if (!el) return undefined
    const onWheel = (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12) }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [graph])

  if (!graph?.nodes?.length) return null
  const nodes = graph.nodes.map(sp)
  const at = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const vw = BASE.w / z
  const vh = BASE.h / z
  const vb = [BASE.x + (BASE.w - vw) / 2 - pan.x, BASE.y + (BASE.h - vh) / 2 - pan.y, vw, vh].join(' ')
  const near = new Set()
  if (focus) { near.add(focus); graph.links.forEach((l) => { if (l.from === focus || l.to === focus) { near.add(l.from); near.add(l.to) } }) }

  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, p: pan }; e.currentTarget.setPointerCapture?.(e.pointerId) }
  const onMove = (e) => {
    if (!drag.current) return
    const k = BASE.w / z / (wrap.current?.clientWidth || BASE.w)
    setPan({ x: drag.current.p.x + (e.clientX - drag.current.x) * k, y: drag.current.p.y + (e.clientY - drag.current.y) * k })
  }
  const onUp = () => { drag.current = null }

  const btn = 'flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-semibold text-ink hover:bg-surface2 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400'

  return (
    <div ref={wrap} className="relative overflow-hidden rounded-2xl border border-line bg-surface" data-testid="kpi-impact-graph">

      <div className="absolute right-3 top-3 z-10 flex items-center gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-sm" role="toolbar" aria-label="Graph zoom">
        <button type="button" className={btn} onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out" disabled={z <= MIN}>−</button>
        <span className="w-12 select-none text-center text-[11px] tabular-nums text-muted" data-testid="kpi-zoom-level">{Math.round(z * 100)}%</span>
        <button type="button" className={btn} onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in" disabled={z >= MAX}>+</button>
        <span className="mx-1 h-5 w-px bg-line" />
        <button type="button" className={btn} onClick={fit} aria-label="Reset zoom" title="Fit to view">Fit</button>
      </div>

      <svg viewBox={vb} className={`block w-full touch-none ${compact ? 'h-[360px]' : 'h-[460px]'} ${drag.current ? 'cursor-grabbing' : 'cursor-grab'}`}
        role="img" aria-label="KPI impact graph" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={() => setFocus(null)}>
        <defs>
          <marker id="kpi-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="currentColor" /></marker>
                  </defs>

        {[...graph.links].sort((p, q) => (p.isNew || p.affected ? 1 : 0) - (q.isNew || q.affected ? 1 : 0)).map((l, i) => {
          const a = at[l.from]
          const b = at[l.to]
          if (!a || !b) return null
          const hot = l.isNew || l.affected
          const color = hot ? RED : '#64748B'
          const dim = focus && !(l.from === focus || l.to === focus)
          const r = route(a, b)
          return (
            <g key={i} style={{ color }} opacity={dim ? 0.15 : 1} data-link={`${l.from}>${l.to}`} data-new={l.isNew ? '1' : undefined} data-affected={l.affected ? '1' : undefined}>
              <path d={r.d} fill="none" stroke={color} strokeWidth={hot ? 2.4 : 1.3} strokeLinecap="round" strokeDasharray={l.isNew ? '7 5' : undefined}
                markerEnd="url(#kpi-arrow)" opacity={hot ? 1 : 0.6} />
              <g transform={`translate(${r.mx},${r.my})`}>
                <rect x={-(l.label.length * 2.8 + 6)} y={-9} width={l.label.length * 5.6 + 12} height={16} rx={8} className="fill-surface" opacity=".9" />
                <text y={3} textAnchor="middle" fontSize="9.5" fill={color}>{l.label}</text>
              </g>
            </g>
          )
        })}

        {nodes.map((n) => {
          const tone = n.isNew ? (n.tone === 'amber' ? AMBER : RED) : n.affected ? RED : null
          const dim = focus && !near.has(n.id)
          return (
            <g key={n.id} transform={`translate(${n.x - W / 2},${n.y - H / 2})`} data-node={n.id} data-affected={n.affected ? '1' : undefined} data-new={n.isNew ? '1' : undefined}
              opacity={dim ? 0.3 : 1} className="cursor-pointer transition-opacity" tabIndex={0} role="button"
              onClick={(e) => { e.stopPropagation(); setFocus(focus === n.id ? null : n.id) }} onKeyDown={(e) => { if (e.key === 'Enter') setFocus(focus === n.id ? null : n.id) }}>
              <title>{`${n.name}${n.original ? ` · ${n.original}` : ''}${n.updated ? ` → ${n.updated}` : ''}${n.detail ? ` · ${n.detail}` : ''}`}</title>
              <rect width={W} height={H} rx={14} className="fill-surface2" stroke={tone || '#94A3B8'} strokeWidth={tone ? 1.8 : 1} />
              <rect x={0} y={14} width={4} height={H - 28} rx={2} fill={tone || '#64748B'} />
              {(() => {
                const name = wrapText(n.name, 25, 2)
                const rows = n.isNew
                  ? wrapText(n.detail, 29, 3).map((t) => ({ t, fill: tone, size: 10.5, w: 400 }))
                  : [
                      ...wrapText(n.original, 23, 2).map((t) => ({ t, fill: n.updated ? '#94A3B8' : undefined, strike: !!n.updated, size: 13, w: 600 })),
                      ...(n.updated ? wrapText(n.updated, 23, 2).map((t) => ({ t, fill: RED, size: 13, w: 700 })) : []),
                    ]
                return (
                  <>
                    {name.map((t, i) => <text key={`n${i}`} x={18} y={22 + i * 14} fontSize="11.5" fontWeight="700" className="fill-ink">{t}</text>)}
                    {rows.map((r, i) => (
                      <text key={`v${i}`} x={18} y={22 + name.length * 14 + 6 + i * 16} fontSize={r.size} fontWeight={r.w} fill={r.fill} className={r.fill ? undefined : 'fill-ink'} textDecoration={r.strike ? 'line-through' : undefined}>{r.t}</text>
                    ))}
                  </>
                )
              })()}
              {n.isNew && (
                <g transform={`translate(${W - 42},-9)`}>
                  <rect width={38} height={17} rx={8.5} fill={tone} />
                  <text x={19} y={12} textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff" letterSpacing=".5">NEW</text>
                </g>
              )}
            </g>
          )
        })}
      </svg>
      <p className="px-4 pb-3 text-[10px] text-muted">
        Red = affected by your edit (original, then new value) · NEW = added by the change · dashed = new link · click a node to focus · drag to pan · Ctrl + scroll to zoom
      </p>
    </div>
  )
}
