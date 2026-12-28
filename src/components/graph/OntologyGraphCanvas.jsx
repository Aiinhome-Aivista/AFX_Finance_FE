import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react'
import { computeDynamicLayout, computeLayout, DOMMETA, FLOWS, applyClusterOffsets } from '../../lib/ontologyData'
import { useTheme } from '../../context/ThemeContext'
import { Layers, Maximize2, Minimize2, RotateCcw, Search, X, ZoomIn, ZoomOut } from 'lucide-react'

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

/**
 * High-performance HiDPI HTML5 Canvas visualizer for the Finance Ontology Graph.
 * Renders:
 *  - Central conformed master-data spine ring
 *  - 8 celestial radial sub-domain clusters with colored halos
 *  - Quadratic Bezier curved arrows with typed relationship labels
 *  - Smooth pointer drag-pan, mousewheel zoom-to-cursor, and camera animations
 *  - Full Screen mode with native Fullscreen API + in-app overlay fallback
 *  - Floating node inspection overlay in full-screen mode
 *  - Native Light & Dark mode support
 */
const OntologyGraphCanvas = forwardRef(function OntologyGraphCanvas(
  {
    selectedNodeId,
    selectedNode, // backward-compat alias
    onSelectNode,
    activeDomain = 'all',
    activeDomains = null,
    showNeighbours = true,
    activeFlowIdx = -1,
    activeFlow = -1, // backward-compat alias
    searchQuery = '',
    className = '',
    nodes: propNodes,
    edges: propEdges,
    flows: propFlows,
    domainMeta: propDomainMeta,
    hideDomainLabels = false,
    domainLabelPosition = 'default', // 'default' | 'outside'
    onDomainClick = null,
    onBackgroundClick = null,
    onSelectFlow = null, // (flowIndex) => void ; enables the "Cycles" section of the search box
  },
  ref
) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  const selId = selectedNodeId !== undefined ? selectedNodeId : selectedNode
  const currentFlow = activeFlowIdx >= 0 ? activeFlowIdx : activeFlow

  const containerRef = useRef(null)
  const canvasElRef = useRef(null)
  // Live camera stored purely in a ref; panning/zooming never triggers React re-renders.
  const viewRef = useRef({ scale: 1, tx: 0, ty: 0 })
  const canvasSizeRef = useRef({ w: 0, h: 0, dpr: 1 })
  const drawScheduledRef = useRef(false)
  const drawRafRef = useRef(null)
  const isPanningRef = useRef(false)
  const draggingKeyRef = useRef(null)
  const hoveredClusterRef = useRef(null)
  const downTargetRef = useRef(null)
  const panStartRef = useRef({ x: 0, y: 0, moved: false })
  const animFrameRef = useRef(null)
  const renderStateRef = useRef(null)

  const [isFullscreen, setIsFullscreen] = useState(false)

  // Layout computations (dynamic when propNodes provided, otherwise canonical layout)
  const baseLayout = useMemo(() => {
    if (propNodes && propNodes.length > 0) {
      // Filter out any telemetry / uploaded file nodes so raw files never appear as graph entities
      const cleanNodes = propNodes.filter((n) => {
        const name = String(n.name || n.n || n.id || '')
        const key = String(n.key || n.id || '')
        const kind = String(n.kind || '')
        return !(
          kind === 'datasource' ||
          key.startsWith('data-file-') ||
          name.startsWith('Telemetry:') ||
          name.startsWith('Data:') ||
          /\.(pdf|xlsx|xls|csv|json|txt|docx)$/i.test(name)
        )
      })
      const validKeys = new Set()
      cleanNodes.forEach((n) => {
        if (n.id) validKeys.add(String(n.id))
        if (n.key) validKeys.add(String(n.key))
        if (n.name) validKeys.add(String(n.name))
        if (n.n) validKeys.add(String(n.n))
      })
      const cleanEdges = (propEdges || []).filter((e) => {
        const src = String(e.source?.id || e.source || e.srcId || e.from || '')
        const tgt = String(e.target?.id || e.target || e.tgtId || e.to || '')
        return validKeys.has(src) && validKeys.has(tgt)
      })
      return computeDynamicLayout(cleanNodes, cleanEdges, activeDomain, propDomainMeta)
    }
    return computeLayout()
  }, [propNodes, propEdges, activeDomain, propDomainMeta])

  // Clusters can be dragged: offsets are kept per cluster key and laid over the computed layout
  const [offsets, setOffsets] = useState({})
  useEffect(() => { setOffsets((o) => (Object.keys(o).length ? {} : o)) }, [baseLayout])
  const layout = useMemo(() => applyClusterOffsets(baseLayout, offsets), [baseLayout, offsets])
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const { W, H, CX, CY, nodes, byId, edges, domMetas, spineMeta, adj } = layout

  // Visible set of nodes based on active domain(s)
  const visibleSet = useMemo(() => {
    if (Array.isArray(activeDomains) && activeDomains.length > 0) {
      const s = new Set()
      const dSet = new Set(activeDomains.map((k) => String(k).toLowerCase()))
      nodes.forEach((n) => {
        const gKey = String(n.group_key || n.d || '').toLowerCase()
        const isClientNode =
          n.role === 'client' ||
          n.origin === 'user' ||
          gKey.startsWith('client') ||
          n.origin === 'custom' ||
          n.is_discrepancy ||
          n.gap_status === 'missing' ||
          n.gap_status === 'new'
        if (dSet.has(gKey) || dSet.has(String(n.d || '').toLowerCase()) || isClientNode) {
          s.add(n.id)
        }
      })
      if (s.size > 0) return s
    }
    if (activeDomain === 'all' || !activeDomain) return null
    const s = new Set()
    nodes.forEach((n) => {
      const gKey = String(n.group_key || n.d || '').toLowerCase()
      const isClientNode = n.role === 'client' || n.origin === 'user' || gKey.startsWith('client') || n.origin === 'custom'
      if (gKey === activeDomain || gKey === 'spine' || n.d === activeDomain || n.d === 'spine' || isClientNode) {
        s.add(n.id)
      }
    })
    // If filter didn't match any node in this graph, don't dim everything — keep all nodes visible!
    if (s.size === 0) return null
    return s
  }, [activeDomain, activeDomains, baseLayout]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cross-domain neighbours set
  const neighbourSet = useMemo(() => {
    if (!visibleSet || !showNeighbours) return new Set()
    const nb = new Set()
    nodes.forEach((n) => {
      if (visibleSet.has(n.id)) {
        adj[n.id]?.forEach((nbrId) => {
          if (!visibleSet.has(nbrId)) nb.add(nbrId)
        })
      }
    })
    return nb
  }, [visibleSet, showNeighbours, baseLayout]) // eslint-disable-line react-hooks/exhaustive-deps

  // Active flow node IDs
  const flowNodeIds = useMemo(() => {
    const list = propFlows || FLOWS
    if (currentFlow < 0 || !list[currentFlow]) return null
    return new Set(list[currentFlow].ids || list[currentFlow].steps || [])
  }, [currentFlow, propFlows])

  // Search matches set
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return null
    const matches = new Set()
    nodes.forEach((n) => {
      const hit =
        n.n.toLowerCase().includes(q) ||
        (n.a && n.a.some((attr) => attr.toLowerCase().includes(q))) ||
        (n.def && n.def.toLowerCase().includes(q))
      if (hit) matches.add(n.id)
    })
    return matches
  }, [searchQuery, nodes])

  // ---- Search bar + group-by-cluster highlight -------------------------------------------------
  const [localQ, setLocalQ] = useState('')
  const [pickedId, setPickedId] = useState(null)
  const [focusGroup, setFocusGroup] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchBoxRef = useRef(null)
  const qLow = localQ.trim().toLowerCase()

  const clusterOf = useCallback((n) => n.group_name || domMetas[n.d]?.n || n.d, [domMetas])
  const clusters = useMemo(() => {
    const m = new Map()
    nodes.forEach((n) => {
      if (!m.has(n.d)) m.set(n.d, { key: n.d, name: clusterOf(n), color: domMetas[n.d]?.c || n.color, nodes: [] })
      m.get(n.d).nodes.push(n)
    })
    return [...m.values()]
  }, [nodes, domMetas, clusterOf])

  const nodeHits = useMemo(() => {
    if (!qLow) return []
    return nodes.filter((n) => `${n.n} ${n.l1 || ''} ${n.l2 || ''}`.toLowerCase().includes(qLow) || clusterOf(n).toLowerCase().includes(qLow))
  }, [nodes, qLow, clusterOf])

  const flowHits = useMemo(() => {
    const list = propFlows || []
    if (!onSelectFlow || !qLow) return []
    return list.map((f, i) => ({ i, t: f.t || f.title || f.key || '' })).filter((f) => f.t.toLowerCase().includes(qLow))
  }, [propFlows, onSelectFlow, qLow])

  // Highlight state: core (matches / group) at full strength, their direct neighbours softened, the rest dimmed
  const hl = useMemo(() => {
    let core = null
    if (focusGroup) core = new Set(nodes.filter((n) => n.d === focusGroup).map((n) => n.id))
    else if (pickedId && byId[pickedId]) core = new Set([pickedId])
    else if (qLow) core = new Set(nodeHits.map((n) => n.id))
    if (!core) return null
    const near = new Set()
    core.forEach((id) => adj[id]?.forEach((nb) => { if (!core.has(nb)) near.add(nb) }))
    return { core, near }
  }, [focusGroup, pickedId, qLow, nodeHits, nodes, byId, adj])

  // Colors tuned to Matte Titanium Grey (Dark) and Crisp Slate Paper (Light)
  const themeColors = useMemo(() => ({
    bg: isDark ? '#262C34' : '#EEF2F7',
    card: isDark ? '#363E4A' : '#FFFFFF',
    text: isDark ? '#FFFFFF' : '#0F172A',
    muted: isDark ? '#ADBCC7' : '#475569',
    border: isDark ? '#556070' : '#CBD5E1',
    accent: isDark ? '#10B981' : '#059669',
    edge: isDark ? '#8E9DB0' : '#64748B',
  }), [isDark])

  // Keep latest render state accessible from the rAF draw loop without recreating callbacks
  renderStateRef.current = {
    layout,
    baseLayout,
    visibleSet,
    neighbourSet,
    flowNodeIds,
    searchMatches,
    hl,
    selId,
    activeDomain,
    activeDomains,
    showNeighbours,
    hideDomainLabels,
    domainLabelPosition,
    isDark,
    themeColors,
    propNodes,
  }

  const drawGraph = useCallback(() => {
    const canvas = canvasElRef.current
    const rs = renderStateRef.current
    if (!canvas || !rs) return
    const ctx = canvas.getContext?.('2d')
    if (!ctx) return

    const { w, h, dpr } = canvasSizeRef.current
    if (w <= 0 || h <= 0) return

    const { scale, tx, ty } = viewRef.current
    const {
      layout: curLayout,
      baseLayout: curBase,
      visibleSet: curVis,
      neighbourSet: curNbr,
      flowNodeIds: curFlowIds,
      searchMatches: curSearch,
      hl: curHl,
      selId: curSelId,
      activeDomain: curActiveDomain,
      activeDomains: curActiveDomains,
      showNeighbours: curShowNbr,
      hideDomainLabels: curHideLabels,
      domainLabelPosition: curLabelPos,
      isDark: curDark,
      themeColors: tc,
      propNodes: curPropNodes,
    } = rs

    const { CX: curCX, CY: curCY, nodes: curNodes, edges: curEdges, domMetas: curDomMetas, spineMeta: curSpineMeta } = curLayout
    const spineKey = curBase.nodes.find((n) => String(n.d).toLowerCase().includes('spine'))?.d || 'spine'
    const isDraggable = Boolean(curPropNodes && curPropNodes.length > 0)
    const hoveredCluster = hoveredClusterRef.current

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.save()
    ctx.translate(tx, ty)
    ctx.scale(scale, scale)

    // World-space viewport bounds for culling off-screen edges and nodes when zoomed in
    const margin = 120
    const viewMinX = -tx / scale - margin
    const viewMaxX = (w - tx) / scale + margin
    const viewMinY = -ty / scale - margin
    const viewMaxY = (h - ty) / scale + margin

    // Layer 1: Central Master-Data Spine Halo & Label
    if (!curPropNodes || curSpineMeta?.hasNodes) {
      const scx = curSpineMeta.cx ?? curCX
      const scy = curSpineMeta.cy ?? curCY
      const sr = curSpineMeta.r || 255
      ctx.save()
      ctx.beginPath()
      ctx.arc(scx, scy, sr, 0, Math.PI * 2)
      ctx.fillStyle = curSpineMeta.c
      ctx.globalAlpha = isDraggable && hoveredCluster === spineKey ? 0.25 : curDark ? 0.12 : 0.11
      ctx.fill()
      if (!curDark) {
        ctx.strokeStyle = curSpineMeta.c
        ctx.globalAlpha = isDraggable && hoveredCluster === spineKey ? 0.5 : 0.3
        ctx.lineWidth = Math.max(2, Math.min(8, 1.2 / scale))
        ctx.stroke()
      }
      if (!curHideLabels) {
        ctx.globalAlpha = curDark ? 0.85 : 0.92
        ctx.font = "700 15px 'Barlow', 'Inter', sans-serif"
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
        if (!curDark) {
          ctx.lineJoin = 'round'
          ctx.lineWidth = 4
          ctx.strokeStyle = 'rgba(255,255,255,0.92)'
          ctx.strokeText('Finance master-data spine', scx, scy + 8)
        }
        ctx.fillStyle = curSpineMeta.c
        ctx.fillText('Finance master-data spine', scx, scy + 8)
      }
      ctx.restore()
    }

    // Layer 2: Satellite Sub-Domain Halos & Labels
    const hasActiveDomainsArr = Array.isArray(curActiveDomains) && curActiveDomains.length > 0
    const activeDomainsLower = hasActiveDomainsArr ? curActiveDomains.map((k) => String(k).toLowerCase()) : null
    const isOutside = curLabelPos === 'outside'

    for (const [d, m] of Object.entries(curDomMetas)) {
      if (!m) continue
      const isTargetDomain = hasActiveDomainsArr ? activeDomainsLower.includes(d.toLowerCase()) : curActiveDomain === d
      if (!curShowNbr && !isTargetDomain && curActiveDomain !== 'all' && !hasActiveDomainsArr) continue

      const haloR = m.r + 72
      ctx.save()
      ctx.beginPath()
      ctx.arc(m.cx, m.cy, haloR, 0, Math.PI * 2)
      ctx.fillStyle = m.c
      ctx.globalAlpha = hoveredCluster === d ? 0.25 : isTargetDomain ? (curDark ? 0.18 : 0.2) : curDark ? 0.08 : 0.12
      ctx.fill()
      if (!curDark) {
        ctx.strokeStyle = m.c
        ctx.globalAlpha = hoveredCluster === d ? 0.55 : isTargetDomain ? 0.48 : 0.32
        ctx.lineWidth = Math.max(2, Math.min(8, 1.2 / scale))
        ctx.stroke()
      }

      if (!curHideLabels) {
        let labelX = m.cx
        let labelY = m.cy + m.r + 100
        let textAlign = 'center'
        let textBaseline = 'alphabetic'

        if (isOutside) {
          const angle = Math.atan2(m.cy - curCY, m.cx - curCX)
          const labelDist = haloR + 24
          labelX = m.cx + Math.cos(angle) * labelDist
          labelY = m.cy + Math.sin(angle) * labelDist
          const cosA = Math.cos(angle)
          const sinA = Math.sin(angle)
          textAlign = cosA > 0.3 ? 'left' : cosA < -0.3 ? 'right' : 'center'
          textBaseline = sinA < -0.55 ? 'alphabetic' : sinA > 0.55 ? 'hanging' : 'middle'
        }

        ctx.globalAlpha = hoveredCluster === d || isTargetDomain || !curDark ? 1 : 0.85
        ctx.font = `${isTargetDomain || !curDark ? 700 : 600} ${isOutside ? 14 : 15}px 'Barlow', 'Inter', sans-serif`
        ctx.textAlign = textAlign
        ctx.textBaseline = textBaseline
        ctx.lineJoin = 'round'
        ctx.lineWidth = curDark ? 3 : 4
        ctx.strokeStyle = curDark ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.96)'
        ctx.strokeText(m.n, labelX, labelY)
        ctx.fillStyle = m.c
        ctx.fillText(m.n, labelX, labelY)
      }
      ctx.restore()
    }

    // Layer 3: Curved Quadratic Bezier Edges & Arrowheads
    const edgeLabels = []
    ctx.lineCap = 'butt'
    ctx.lineJoin = 'miter'

    for (let i = 0; i < curEdges.length; i++) {
      const e = curEdges[i]
      if (!curShowNbr && curVis && (!curVis.has(e.srcId) || !curVis.has(e.tgtId))) continue

      // Viewport culling using control-point bounding box
      const exMin = Math.min(e.sx, e.mx, e.tx)
      const exMax = Math.max(e.sx, e.mx, e.tx)
      const eyMin = Math.min(e.sy, e.my, e.ty)
      const eyMax = Math.max(e.sy, e.my, e.ty)
      if (exMax < viewMinX || exMin > viewMaxX || eyMax < viewMinY || eyMin > viewMaxY) continue

      const aOk = !curVis || curVis.has(e.srcId) || curNbr.has(e.srcId)
      const bOk = !curVis || curVis.has(e.tgtId) || curNbr.has(e.tgtId)
      const isShown = aOk && bOk

      let isDim = false
      if (curVis) {
        const strong = curVis.has(e.srcId) || curVis.has(e.tgtId)
        if (!isShown || !strong) isDim = true
      }

      let isFlowHighlighted = false
      if (curFlowIds) {
        if (curFlowIds.has(e.srcId) && curFlowIds.has(e.tgtId)) isFlowHighlighted = true
        else isDim = true
      }

      let isSearchHit = false
      if (curHl) {
        isSearchHit = curHl.core.has(e.srcId) || curHl.core.has(e.tgtId)
        isDim = !isSearchHit
      }

      const isTouchesSelected = Boolean(curSelId && (e.srcId === curSelId || e.tgtId === curSelId))
      const isHighlighted = isFlowHighlighted || isSearchHit || (isTouchesSelected && !isDim)
      const edgeColor = isHighlighted ? tc.accent : tc.edge

      ctx.globalAlpha = isDim ? (curDark ? 0.05 : 0.08) : isHighlighted ? 1 : curDark ? 0.5 : 0.62
      ctx.strokeStyle = edgeColor
      ctx.lineWidth = isHighlighted
        ? (curDark ? 2.4 : 2.6)
        : curDark
          ? 1.15
          : Math.max(1.3, Math.min(2.4, 0.35 / scale))
      ctx.setLineDash(isFlowHighlighted ? [6, 4] : [])

      ctx.beginPath()
      ctx.moveTo(e.sx, e.sy)
      ctx.quadraticCurveTo(e.mx, e.my, e.tx, e.ty)
      ctx.stroke()

      // Filled arrowhead triangle at target end oriented along curve tangent
      if (!isDim || scale >= 0.22) {
        const ang = Math.atan2(e.ty - e.my, e.tx - e.mx)
        const arrowLen = isHighlighted ? 9 : 7.5
        const arrowHalfW = isHighlighted ? 4.2 : 3.5
        ctx.setLineDash([])
        ctx.fillStyle = edgeColor
        ctx.beginPath()
        ctx.moveTo(e.tx, e.ty)
        ctx.lineTo(
          e.tx - arrowLen * Math.cos(ang) + arrowHalfW * Math.sin(ang),
          e.ty - arrowLen * Math.sin(ang) - arrowHalfW * Math.cos(ang)
        )
        ctx.lineTo(
          e.tx - arrowLen * Math.cos(ang) - arrowHalfW * Math.sin(ang),
          e.ty - arrowLen * Math.sin(ang) + arrowHalfW * Math.cos(ang)
        )
        ctx.closePath()
        ctx.fill()
      }

      if ((isTouchesSelected || isFlowHighlighted || (isSearchHit && curHl.core.size <= 3)) && !isDim && e.label) {
        edgeLabels.push(e)
      }
    }
    ctx.setLineDash([])

    // Draw highlighted edge labels above lines
    if (edgeLabels.length > 0) {
      ctx.globalAlpha = 1
      ctx.font = "500 10px 'Inter', sans-serif"
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3.5
      ctx.strokeStyle = tc.card
      ctx.fillStyle = tc.accent
      for (let i = 0; i < edgeLabels.length; i++) {
        const e = edgeLabels[i]
        ctx.strokeText(e.label, e.mx, e.my - 4)
        ctx.fillText(e.label, e.mx, e.my - 4)
      }
    }

    // Layer 4: Node Cards
    ctx.shadowBlur = 0
    ctx.shadowColor = 'transparent'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'

    for (let i = 0; i < curNodes.length; i++) {
      const n = curNodes[i]
      if (!curShowNbr && curVis && !curVis.has(n.id)) continue

      const x0 = n.x - n.w / 2
      const y0 = n.y - n.h / 2
      if (x0 + n.w < viewMinX || x0 > viewMaxX || y0 + n.h < viewMinY || y0 > viewMaxY) continue

      const meta = curDomMetas[n.d] || DOMMETA[n.d] || DOMMETA.spine
      const isDiscrepancy =
        n.gap_status === 'missing' ||
        n.gap_status === 'new' ||
        n.is_discrepancy ||
        n.gap_color === '#ef4444' ||
        n.color === '#ef4444'
      const nodeColor = isDiscrepancy ? '#ef4444' : (n.color || meta?.c || '#3B82F6')
      const isSelected = curSelId === n.id
      const isFound = Boolean(curSearch?.has(n.id))

      let isDim = false
      let isNeighbour = false

      if (curVis) {
        if (curVis.has(n.id)) {
          // regular visible
        } else if (curNbr.has(n.id)) {
          isNeighbour = true
        } else {
          isDim = true
        }
      }

      if (curFlowIds && !curFlowIds.has(n.id)) {
        if (curVis && !curVis.has(n.id) && !curNbr.has(n.id)) isDim = true
        else isNeighbour = true
      }

      let opacity = isDim ? 0.1 : isNeighbour ? 0.38 : 1
      const isHit = Boolean(curHl?.core.has(n.id))
      if (curHl) opacity = isHit ? 1 : curHl.near.has(n.id) ? 0.5 : 0.1
      const strokeWidth = isDiscrepancy ? 2.8 : isSelected ? 3.2 : isHit ? 3 : isFound ? 2.6 : 1.6

      ctx.globalAlpha = opacity

      // Card rect with shadow ONLY on selected / discrepancy nodes
      roundedRectPath(ctx, x0, y0, n.w, n.h, 9)
      if (isDiscrepancy) {
        ctx.shadowColor = 'rgba(239, 68, 68, 0.55)'
        ctx.shadowBlur = 10
      } else if (isSelected) {
        ctx.shadowColor = `${nodeColor}88`
        ctx.shadowBlur = 10
      }
      ctx.fillStyle = isDiscrepancy ? (curDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2') : tc.card
      ctx.fill()
      if (isDiscrepancy || isSelected) {
        ctx.shadowBlur = 0
        ctx.shadowColor = 'transparent'
      }

      ctx.strokeStyle = isSelected ? tc.accent : nodeColor
      ctx.lineWidth = curDark
        ? strokeWidth
        : Math.max(strokeWidth + 0.4, Math.min(4.2, 0.55 / scale))
      ctx.setLineDash(isFound && !isHit ? [5, 3] : n.gap_status === 'missing' ? [6, 3] : [])
      ctx.stroke()
      ctx.setLineDash([])

      // Colored indicator dot
      ctx.beginPath()
      ctx.arc(x0 + 11, y0 + 10, isDiscrepancy ? 4.4 : curDark ? 3.4 : 4, 0, Math.PI * 2)
      ctx.fillStyle = nodeColor
      ctx.fill()

      // Discrepancy badge
      if (isDiscrepancy) {
        const bx = n.x + n.w / 2 - 42
        const by = y0 - 8
        roundedRectPath(ctx, bx, by, 42, 14, 3)
        ctx.fillStyle = '#ef4444'
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.font = "700 8px 'Inter', system-ui, sans-serif"
        ctx.fillText(n.gap_status === 'missing' ? 'MISSING' : 'NEW', bx + 21, by + 10)
      }

      // Label (1 or 2 lines)
      ctx.fillStyle = tc.text
      ctx.font = "600 12px 'Inter', system-ui, sans-serif"
      if (n.l2) {
        ctx.fillText(n.l1, n.x, n.y - 3)
        ctx.fillText(n.l2, n.x, n.y + 11)
      } else {
        ctx.fillText(n.l1, n.x, n.y + 4)
      }
    }

    ctx.globalAlpha = 1
    ctx.setLineDash([])
    ctx.shadowBlur = 0
    ctx.restore()
  }, [])

  const scheduleDraw = useCallback(() => {
    if (drawScheduledRef.current) return
    drawScheduledRef.current = true
    drawRafRef.current = requestAnimationFrame(() => {
      drawScheduledRef.current = false
      drawGraph()
    })
  }, [drawGraph])

  const syncCanvasSize = useCallback(() => {
    const el = containerRef.current
    const canvas = canvasElRef.current
    if (!el || !canvas) return
    const w = el.clientWidth || 0
    const h = el.clientHeight || 0
    if (w <= 0 || h <= 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const targetW = Math.round(w * dpr)
    const targetH = Math.round(h * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH || canvasSizeRef.current.dpr !== dpr) {
      canvas.width = targetW
      canvas.height = targetH
      canvasSizeRef.current = { w, h, dpr }
    }
    scheduleDraw()
  }, [scheduleDraw])

  const setLive = useCallback((v) => {
    viewRef.current = typeof v === 'function' ? v(viewRef.current) : v
    scheduleDraw()
  }, [scheduleDraw])

  const setTransform = setLive

  // Redraw whenever visual state/data changes
  useEffect(() => {
    scheduleDraw()
  }, [
    layout,
    visibleSet,
    neighbourSet,
    flowNodeIds,
    searchMatches,
    hl,
    selId,
    activeDomain,
    activeDomains,
    showNeighbours,
    hideDomainLabels,
    domainLabelPosition,
    isDark,
    themeColors,
    propNodes,
    scheduleDraw,
  ])

  // Center & Fit graph to container (auto-frames visible elements perfectly)
  const fit = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    syncCanvasSize()
    const { W: curW, H: curH, nodes: curNodes, domMetas: curDomMetas, spineMeta: curSpineMeta } = layoutRef.current
    const w = el.clientWidth || window.innerWidth || 950
    const h = el.clientHeight || window.innerHeight || 650

    const visNodes = curNodes.filter((n) => (!visibleSet ? true : visibleSet.has(n.id)))

    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity

    if (visNodes.length > 0) {
      visNodes.forEach((n) => {
        const nw = n.w || 140
        const nh = n.h || 40
        if (n.x - nw / 2 < minX) minX = n.x - nw / 2
        if (n.x + nw / 2 > maxX) maxX = n.x + nw / 2
        if (n.y - nh / 2 < minY) minY = n.y - nh / 2
        if (n.y + nh / 2 > maxY) maxY = n.y + nh / 2
      })
    }

    const targetMeta = curDomMetas[activeDomain] || (activeDomain === 'spine' ? curSpineMeta : null)
    if (activeDomain && activeDomain !== 'all') {
      if (targetMeta) {
        const tr = (targetMeta.r || 185) + 72
        minX = Math.min(minX, targetMeta.cx - tr)
        maxX = Math.max(maxX, targetMeta.cx + tr)
        minY = Math.min(minY, targetMeta.cy - tr)
        maxY = Math.max(maxY, targetMeta.cy + tr)
      }
      if (curSpineMeta && (visibleSet?.has('spine') || visNodes.some((n) => n.d === 'spine' || n.group_key === 'spine'))) {
        const sr = curSpineMeta.r || 255
        minX = Math.min(minX, curSpineMeta.cx - sr)
        maxX = Math.max(maxX, curSpineMeta.cx + sr)
        minY = Math.min(minY, curSpineMeta.cy - sr)
        maxY = Math.max(maxY, curSpineMeta.cy + sr)
      }
    } else {
      const isOutside = domainLabelPosition === 'outside'
      minX = Math.min(minX, isOutside ? -30 : 80)
      maxX = Math.max(maxX, isOutside ? curW + 30 : curW - 80)
      minY = Math.min(minY, isOutside ? -45 : 80)
      maxY = Math.max(maxY, isOutside ? curH + 45 : curH - 80)
      Object.values(curDomMetas || {}).forEach((m) => {
        if (!m || m.cx == null) return
        const hr = (m.r || 185) + 72
        minX = Math.min(minX, m.cx - hr); maxX = Math.max(maxX, m.cx + hr)
        minY = Math.min(minY, m.cy - hr); maxY = Math.max(maxY, m.cy + hr)
      })
      if (curSpineMeta?.hasNodes) {
        const sr = curSpineMeta.r || 255
        minX = Math.min(minX, curSpineMeta.cx - sr); maxX = Math.max(maxX, curSpineMeta.cx + sr)
        minY = Math.min(minY, curSpineMeta.cy - sr); maxY = Math.max(maxY, curSpineMeta.cy + sr)
      }
    }

    if (!isFinite(minX) || !isFinite(maxX) || !isFinite(minY) || !isFinite(maxY)) {
      minX = 0
      maxX = curW
      minY = 0
      maxY = curH
    }

    const contentW = Math.max(100, maxX - minX)
    const contentH = Math.max(100, maxY - minY)
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2

    const padding = 40
    const availW = Math.max(200, w - padding * 2)
    const availH = Math.max(200, h - padding * 2)

    const scale = Math.max(0.08, Math.min(1.05, Math.min(availW / contentW, availH / contentH)))
    const tx = w / 2 - midX * scale
    const ty = h / 2 - midY * scale

    setTransform({ scale, tx, ty })
  }, [baseLayout, visibleSet, activeDomain, domainLabelPosition, syncCanvasSize, setTransform]) // eslint-disable-line react-hooks/exhaustive-deps

  // Smoothly animate the camera to a target transform
  const animateTo = useCallback((target) => {
    const start = { ...viewRef.current }
    const t0 = performance.now()
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 450)
      const e = 1 - Math.pow(1 - k, 3)
      setLive({
        scale: start.scale + (target.scale - start.scale) * e,
        tx: start.tx + (target.tx - start.tx) * e,
        ty: start.ty + (target.ty - start.ty) * e,
      })
      if (k < 1) animFrameRef.current = requestAnimationFrame(step)
    }
    animFrameRef.current = requestAnimationFrame(step)
  }, [setLive])

  // Zoom so that a set of nodes fills the viewport
  const fitNodes = useCallback((list) => {
    const el = containerRef.current
    if (!el || !list.length) return
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    list.forEach((n) => {
      x0 = Math.min(x0, n.x - n.w / 2); x1 = Math.max(x1, n.x + n.w / 2)
      y0 = Math.min(y0, n.y - n.h / 2); y1 = Math.max(y1, n.y + n.h / 2)
    })
    const w = el.clientWidth || 900
    const h = el.clientHeight || 600
    const pad = 70
    const scale = Math.max(0.1, Math.min(1.25, (w - pad * 2) / Math.max(120, x1 - x0), (h - pad * 2) / Math.max(120, y1 - y0)))
    animateTo({ scale, tx: w / 2 - ((x0 + x1) / 2) * scale, ty: h / 2 - ((y0 + y1) / 2) * scale })
  }, [animateTo])

  // Reset: put dragged clusters back, then fit once the restored layout has rendered
  const [pendingFit, setPendingFit] = useState(false)
  const resetView = useCallback(() => { setOffsets({}); setPendingFit(true) }, [])
  useEffect(() => { if (pendingFit) { fit(); setPendingFit(false) } }, [pendingFit, fit, layout])

  const clearSearch = useCallback(() => {
    setLocalQ(''); setPickedId(null); setFocusGroup(null); setSearchOpen(false)
    fit()
  }, [fit])

  const pickNode = (n) => {
    setPickedId(n.id); setFocusGroup(null); setLocalQ(n.n); setSearchOpen(false)
    onSelectNode?.(n.id)
    focusNode(n.id)
  }
  const pickGroup = (c) => {
    setFocusGroup(c.key); setPickedId(null); setLocalQ(c.name); setSearchOpen(false)
    fitNodes(c.nodes)
  }
  const onSearchKey = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape') { clearSearch(); e.currentTarget.blur() }
    else if (e.key === 'Enter') {
      if (nodeHits.length === 1) pickNode(nodeHits[0])
      else if (nodeHits.length > 1) { setSearchOpen(false); fitNodes(nodeHits) }
    }
  }

  // close the dropdown on outside click
  useEffect(() => {
    const close = (e) => { if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) setSearchOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  // Zoom function centered at arbitrary point
  const zoomAt = useCallback((factor, cx, cy) => {
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = cx !== undefined ? cx : rect.width / 2
    const py = cy !== undefined ? cy : rect.height / 2

    setLive((prev) => {
      const newScale = Math.max(0.08, Math.min(3.8, prev.scale * factor))
      const newTx = px - (px - prev.tx) * (newScale / prev.scale)
      const newTy = py - (py - prev.ty) * (newScale / prev.scale)
      return { scale: newScale, tx: newTx, ty: newTy }
    })
  }, [setLive])

  // Smooth focus on a specific node
  const focusNode = useCallback((nodeId) => {
    const n = byId[nodeId]
    const el = containerRef.current
    if (!n || !el) return

    const rect = el.getBoundingClientRect()
    const targetScale = 1.05
    const targetTx = rect.width / 2 - n.x * targetScale
    const targetTy = rect.height / 2 - n.y * targetScale

    const startTx = viewRef.current.tx
    const startTy = viewRef.current.ty
    const startScale = viewRef.current.scale
    const startTime = performance.now()
    const duration = 400

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)

    const step = (now) => {
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / duration)
      const ease = 1 - Math.pow(1 - progress, 3)

      setLive({
        scale: startScale + (targetScale - startScale) * ease,
        tx: startTx + (targetTx - startTx) * ease,
        ty: startTy + (targetTy - startTy) * ease,
      })

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step)
      }
    }

    animFrameRef.current = requestAnimationFrame(step)
  }, [byId, setLive])

  // Full Screen toggle handler (Native API with In-App Fallback)
  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current
    if (!el) return

    if (!document.fullscreenElement && !isFullscreen) {
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {
          setIsFullscreen(true)
        })
      } else {
        setIsFullscreen(true)
      }
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => { })
      }
      setIsFullscreen(false)
    }
  }, [isFullscreen])

  // Sync with native fullscreen changes
  useEffect(() => {
    const handleFsChange = () => {
      const active = !!document.fullscreenElement
      setIsFullscreen(active)
      setTimeout(() => { syncCanvasSize(); fit() }, 80)
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [fit, syncCanvasSize])

  // Re-fit graph whenever fullscreen state changes
  useEffect(() => {
    const t = setTimeout(() => { syncCanvasSize(); fit() }, 90)
    return () => clearTimeout(t)
  }, [isFullscreen, fit, syncCanvasSize])

  // ESC key handler for in-app fullscreen mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullscreen) {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => { })
        }
        setIsFullscreen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isFullscreen])

  // Expose methods via ref for parent components
  useImperativeHandle(ref, () => ({
    zoomIn: () => zoomAt(1.25),
    zoomOut: () => zoomAt(0.8),
    fit,
    resetLayout: resetView,
    focusNode,
    toggleFullscreen,
    isFullscreen: () => isFullscreen,
  }), [zoomAt, fit, resetView, focusNode, toggleFullscreen, isFullscreen])

  // Initial sync + fit, then again once the container has its real size, and on every resize
  useEffect(() => {
    syncCanvasSize()
    fit()
    const settle = setTimeout(() => { syncCanvasSize(); fit() }, 150)
    window.addEventListener('resize', fit)
    let ro
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => {
        syncCanvasSize()
        fit()
      })
      ro.observe(containerRef.current)
    }
    return () => {
      clearTimeout(settle)
      ro?.disconnect()
      window.removeEventListener('resize', fit)
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
      if (drawRafRef.current) cancelAnimationFrame(drawRafRef.current)
      drawScheduledRef.current = false
    }
  }, [fit, syncCanvasSize])

  // Coordinate conversion & hit-testing helpers
  const screenToWorld = (clientX, clientY) => {
    const canvas = canvasElRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const { scale, tx, ty } = viewRef.current
    return {
      x: (clientX - rect.left - tx) / scale,
      y: (clientY - rect.top - ty) / scale,
    }
  }

  const hitTestNode = (wx, wy) => {
    const rs = renderStateRef.current
    if (!rs) return null
    const { layout: curLayout, visibleSet: curVis, neighbourSet: curNbr, flowNodeIds: curFlowIds, hl: curHl, showNeighbours: curShowNbr } = rs
    const curNodes = curLayout.nodes
    for (let i = curNodes.length - 1; i >= 0; i--) {
      const n = curNodes[i]
      if (!curShowNbr && curVis && !curVis.has(n.id)) continue
      let isDim = false
      if (curVis && !curVis.has(n.id) && !curNbr.has(n.id)) isDim = true
      if (curFlowIds && !curFlowIds.has(n.id) && curVis && !curVis.has(n.id) && !curNbr.has(n.id)) isDim = true
      if (isDim && !curHl) continue
      if (Math.abs(wx - n.x) <= n.w / 2 && Math.abs(wy - n.y) <= n.h / 2) return n
    }
    return null
  }

  const hitTestCluster = (wx, wy) => {
    const rs = renderStateRef.current
    if (!rs) return null
    const isDraggable = Boolean(rs.propNodes && rs.propNodes.length > 0)
    if (!isDraggable && !onDomainClick) return null

    const { domMetas: curDomMetas, spineMeta: curSpineMeta, CX: curCX, CY: curCY } = rs.layout
    const hasActiveDomainsArr = Array.isArray(rs.activeDomains) && rs.activeDomains.length > 0
    const activeDomainsLower = hasActiveDomainsArr ? rs.activeDomains.map((k) => String(k).toLowerCase()) : null

    const entries = Object.entries(curDomMetas)
    for (let i = entries.length - 1; i >= 0; i--) {
      const [d, m] = entries[i]
      if (!m) continue
      const isTargetDomain = hasActiveDomainsArr ? activeDomainsLower.includes(d.toLowerCase()) : rs.activeDomain === d
      if (!rs.showNeighbours && !isTargetDomain && rs.activeDomain !== 'all' && !hasActiveDomainsArr) continue
      if (Math.hypot(wx - m.cx, wy - m.cy) <= m.r + 72) return { key: d, meta: m }
    }

    if (isDraggable && (!rs.propNodes || curSpineMeta?.hasNodes)) {
      const scx = curSpineMeta.cx ?? curCX
      const scy = curSpineMeta.cy ?? curCY
      const sr = curSpineMeta.r || 255
      if (Math.hypot(wx - scx, wy - scy) <= sr) {
        const sKey = rs.baseLayout.nodes.find((n) => String(n.d).toLowerCase().includes('spine'))?.d || 'spine'
        return { key: sKey, meta: curSpineMeta }
      }
    }
    return null
  }

  const handleDomainClick = (dKey, dMeta, e) => {
    const container = containerRef.current
    const rect = container?.getBoundingClientRect() || { left: 0, top: 0 }
    onDomainClick?.(dKey, dMeta, {
      clientX: e.clientX,
      clientY: e.clientY,
      containerX: e.clientX - rect.left,
      containerY: e.clientY - rect.top,
    })
  }

  const setCursor = (cursor) => {
    if (canvasElRef.current && canvasElRef.current.style.cursor !== cursor) {
      canvasElRef.current.style.cursor = cursor
    }
  }

  // Drag a whole cluster (halo or title): every card inside moves with it and its edges follow
  const offsetsRef = useRef(offsets)
  offsetsRef.current = offsets

  const startClusterDrag = (key, meta, e) => {
    if (!propNodes || propNodes.length === 0) return
    draggingKeyRef.current = key
    setCursor('grabbing')
    const start = { x: e.clientX, y: e.clientY, base: offsetsRef.current[key] || { x: 0, y: 0 }, moved: false }
    const move = (ev) => {
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return
      start.moved = true
      const k = viewRef.current.scale || 1
      setOffsets((o) => ({ ...o, [key]: { x: start.base.x + (ev.clientX - start.x) / k, y: start.base.y + (ev.clientY - start.y) / k } }))
    }
    const up = (ev) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      draggingKeyRef.current = null
      setCursor('grab')
      if (!start.moved && onDomainClick) {
        handleDomainClick(key, meta, ev)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  // Canvas pointer handlers (no React state updates during pan/hover)
  const onPointerDown = (e) => {
    if (e.button !== 0) return
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY)
    const hitNode = hitTestNode(wx, wy)
    if (hitNode) {
      downTargetRef.current = { type: 'node', id: hitNode.id }
      isPanningRef.current = true
      panStartRef.current = { x: e.clientX, y: e.clientY, moved: false }
      setCursor('grabbing')
      return
    }

    const hitCluster = hitTestCluster(wx, wy)
    if (hitCluster) {
      if (propNodes && propNodes.length > 0) {
        downTargetRef.current = null
        startClusterDrag(hitCluster.key, hitCluster.meta, e)
        return
      }
      downTargetRef.current = { type: 'cluster', key: hitCluster.key, meta: hitCluster.meta }
      isPanningRef.current = true
      panStartRef.current = { x: e.clientX, y: e.clientY, moved: false }
      setCursor('grabbing')
      return
    }

    downTargetRef.current = { type: 'bg' }
    isPanningRef.current = true
    panStartRef.current = { x: e.clientX, y: e.clientY, moved: false }
    setCursor('grabbing')
  }

  const onPointerMove = (e) => {
    if (draggingKeyRef.current) return
    if (isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.x
      const dy = e.clientY - panStartRef.current.y
      if (Math.abs(dx) + Math.abs(dy) > 3) {
        panStartRef.current.moved = true
      }
      panStartRef.current.x = e.clientX
      panStartRef.current.y = e.clientY
      setLive((prev) => ({
        ...prev,
        tx: prev.tx + dx,
        ty: prev.ty + dy,
      }))
      setCursor('grabbing')
      return
    }

    // Hover feedback
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY)
    const hitNode = hitTestNode(wx, wy)
    if (hitNode) {
      if (hoveredClusterRef.current !== null) {
        hoveredClusterRef.current = null
        scheduleDraw()
      }
      setCursor('pointer')
      return
    }
    const hitCluster = hitTestCluster(wx, wy)
    const nextHover = hitCluster ? hitCluster.key : null
    if (nextHover !== hoveredClusterRef.current) {
      hoveredClusterRef.current = nextHover
      scheduleDraw()
    }
    if (hitCluster) {
      setCursor(propNodes?.length ? 'grab' : onDomainClick ? 'pointer' : 'grab')
    } else {
      setCursor('grab')
    }
  }

  const onPointerUp = (e) => {
    const wasPanning = isPanningRef.current
    const moved = panStartRef.current.moved
    const target = downTargetRef.current
    isPanningRef.current = false
    downTargetRef.current = null
    panStartRef.current.moved = false
    setCursor('grab')

    if (!wasPanning || moved || !target) return
    if (target.type === 'node') {
      onSelectNode?.(selId === target.id ? null : target.id)
    } else if (target.type === 'cluster') {
      handleDomainClick(target.key, target.meta, e)
    } else if (target.type === 'bg') {
      if (selId) onSelectNode?.(null)
      onBackgroundClick?.()
    }
  }

  const onPointerLeave = () => {
    isPanningRef.current = false
    downTargetRef.current = null
    panStartRef.current.moved = false
    if (hoveredClusterRef.current !== null) {
      hoveredClusterRef.current = null
      scheduleDraw()
    }
    setCursor('grab')
  }

  // Wheel zoom with native non-passive listener to reliably prevent window/page scrolling
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const handleWheel = (e) => {
      if (e.target?.closest?.('[data-no-zoom]')) return
      e.preventDefault()
      e.stopPropagation()
      const rect = el.getBoundingClientRect()
      if (!rect) return
      const factor = e.deltaY < 0 ? 1.12 : 0.89
      zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top)
    }

    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', handleWheel)
    }
  }, [zoomAt])

  // Selected node details for full-screen inspection overlay
  const selectedNodeData = selId ? byId[selId] : null
  const selectedNodeRels = useMemo(() => {
    if (!selId) return []
    const rels = []
    edges.forEach((e) => {
      if (e.srcId === selId) {
        rels.push({
          otherId: e.tgtId,
          otherName: byId[e.tgtId]?.n || e.tgtId,
          label: e.label,
          dir: 'out',
        })
      } else if (e.tgtId === selId) {
        rels.push({
          otherId: e.srcId,
          otherName: byId[e.srcId]?.n || e.srcId,
          label: e.label,
          dir: 'in',
        })
      }
    })
    return rels
  }, [selId, edges, byId])

  return (
    <div
      ref={containerRef}
      className={`select-none overscroll-contain touch-none ${isFullscreen
        ? 'fixed inset-0 z-[9999] h-screen w-screen overflow-hidden rounded-none border-0 shadow-none'
        : 'relative h-[74vh] min-h-[500px] w-full overflow-hidden rounded-2xl border border-line shadow-card'
        } ${className}`}
      style={{
        backgroundColor: themeColors.bg,
        overscrollBehavior: 'contain',
        contain: 'layout style paint',
      }}
    >
      {/* Search + group-by-cluster (top-left, aligned with the zoom controls on the right) */}
      <div
        ref={searchBoxRef}
        data-no-zoom
        className={`absolute left-3.5 ${isFullscreen ? 'top-16' : 'top-3.5'} z-30 w-[300px] max-w-[calc(100%-26rem)] min-w-[200px]`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 shadow-md focus-within:border-brand/60">
          <Search size={14} className="shrink-0 text-muted" />
          <input
            value={localQ}
            onChange={(e) => { setLocalQ(e.target.value); setPickedId(null); setFocusGroup(null); setSearchOpen(true) }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={onSearchKey}
            placeholder="Search nodes or cycles..."
            aria-label="Search nodes or cycles"
            className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-muted outline-none"
          />
          {(localQ || hl) && (
            <button type="button" onClick={clearSearch} className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-muted hover:bg-surface2 hover:text-ink cursor-pointer" title="Clear search" aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </div>
        {hl && (
          <div className="mt-1 px-1 text-[10.5px] font-semibold text-brand">
            {focusGroup ? `Group: ${localQ} · ${hl.core.size} nodes` : `${hl.core.size} match${hl.core.size === 1 ? '' : 'es'}`} · others dimmed
          </div>
        )}
        {searchOpen && (
          <div className="mt-1.5 max-h-[52vh] overflow-y-auto scroll-thin rounded-xl border border-line bg-surface p-1.5 shadow-xl" role="listbox">
            {!qLow && (
              <>
                <div className="px-2 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">Group by cluster</div>
                {clusters.map((c) => (
                  <button key={c.key} type="button" onClick={() => pickGroup(c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-ink hover:bg-surface2 cursor-pointer">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                    <span className="rounded-full bg-surface2 px-1.5 text-[10px] text-muted">{c.nodes.length}</span>
                  </button>
                ))}
              </>
            )}
            {qLow && nodeHits.length === 0 && flowHits.length === 0 && (
              <div className="px-2 py-3 text-center text-xs text-muted">No nodes or cycles match “{localQ}”</div>
            )}
            {qLow && clusters.map((c) => {
              const hits = nodeHits.filter((n) => n.d === c.key)
              if (!hits.length) return null
              return (
                <div key={c.key} className="mb-1">
                  <button type="button" onClick={() => pickGroup(c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[10.5px] font-bold uppercase tracking-wide text-muted hover:bg-surface2 hover:text-brand cursor-pointer" title="Highlight this whole cluster">
                    <Layers size={11} style={{ color: c.color }} />
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="font-semibold normal-case">{hits.length}/{c.nodes.length}</span>
                  </button>
                  {hits.slice(0, 12).map((n) => (
                    <button key={n.id} type="button" onClick={() => pickNode(n)} className="flex w-full items-center gap-2 rounded-lg py-1.5 pl-6 pr-2 text-left text-xs text-ink hover:bg-surface2 cursor-pointer">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: n.color || c.color }} />
                      <span className="truncate">{n.n}</span>
                    </button>
                  ))}
                  {hits.length > 12 && <div className="pl-6 pr-2 text-[10.5px] text-muted">+{hits.length - 12} more — press Enter to frame all</div>}
                </div>
              )
            })}
            {flowHits.length > 0 && (
              <div className="mt-1 border-t border-line pt-1">
                <div className="px-2 pb-1 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">Cycles</div>
                {flowHits.map((f) => (
                  <button key={f.i} type="button" onClick={() => { onSelectFlow(f.i); setSearchOpen(false) }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-ink hover:bg-surface2 cursor-pointer">
                    <span className="grid h-4 w-4 shrink-0 place-items-center rounded bg-brand/10 text-[9px] font-bold text-brand">{f.i + 1}</span>
                    <span className="truncate">{f.t}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Canvas Controls (Zoom In, Zoom Out, Reset Fit, Full Screen) */}
      <div className="absolute right-3.5 top-3.5 z-20 flex items-center gap-1.5 rounded-xl border border-line bg-surface p-1 shadow-md">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            zoomAt(1.25)
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-ink hover:bg-surface2 hover:text-brand transition cursor-pointer"
          title="Zoom in (＋)"
        >
          <ZoomIn size={14} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            zoomAt(0.8)
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-ink hover:bg-surface2 hover:text-brand transition cursor-pointer"
          title="Zoom out (−)"
        >
          <ZoomOut size={14} />
        </button>
        <div className="h-4 w-px bg-line" />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            resetView()
          }}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink hover:bg-surface2 hover:text-brand transition cursor-pointer"
          title="Reset View (also restores dragged clusters)"
        >
          <RotateCcw size={12} />
          <span>Reset</span>
        </button>
        <div className="h-4 w-px bg-line" />
        {/* Full Screen Toggle Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            toggleFullscreen()
          }}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${isFullscreen
            ? 'bg-brand text-white shadow-sm'
            : 'text-ink hover:bg-surface2 hover:text-brand'
            }`}
          title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
        >
          {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          <span>{isFullscreen ? 'Exit' : 'Full Screen'}</span>
        </button>
      </div>

      {/* In Fullscreen Mode: Floating Overlay Header Banner */}
      {isFullscreen && (
        <div className="absolute left-4 top-4 z-20 flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-1.5 shadow-md pointer-events-auto">
          <span className="h-2 w-2 rounded-full bg-brand animate-pulse" />
          <span className="font-bold text-xs text-ink tracking-tight">Finance Ontology Graph</span>
          <span className="text-[11px] text-muted hidden sm:inline">— Press Esc or click Exit to return</span>
        </div>
      )}

      {/* In Fullscreen Mode: Floating Details Panel when a node is selected */}
      {isFullscreen && selectedNodeData && (
        <aside
          className="absolute right-4 top-16 w-[380px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)] h-fit z-30 flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-2xl overflow-y-auto scroll-thin animate-in fade-in slide-in-from-right-4 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-ink leading-tight break-words">
                {selectedNodeData.n}
              </h2>
              <div
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider"
                style={{
                  backgroundColor: `${DOMMETA[selectedNodeData.d]?.c}18`,
                  color: DOMMETA[selectedNodeData.d]?.c,
                  border: `1px solid ${DOMMETA[selectedNodeData.d]?.c}35`,
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: DOMMETA[selectedNodeData.d]?.c }}
                />
                <span className="truncate">{DOMMETA[selectedNodeData.d]?.n}</span>
              </div>
            </div>
            <button
              onClick={() => onSelectNode?.(null)}
              className="text-muted hover:text-ink p-1.5 rounded-lg hover:bg-surface2 transition shrink-0 cursor-pointer"
              title="Close card"
            >
              <X size={16} />
            </button>
          </div>

          <div className="text-xs leading-relaxed text-ink bg-surface2/50 border border-line rounded-xl p-3 my-2">
            {selectedNodeData.def}
          </div>

          {selectedNodeData.a && selectedNodeData.a.length > 0 && (
            <div className="mt-2.5">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted mb-1.5 flex justify-between items-center">
                <span>Governed Attributes</span>
                <span className="font-mono text-[9.5px] text-brand">{selectedNodeData.a.length}</span>
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {selectedNodeData.a.map((attr, i) => (
                  <span
                    key={i}
                    className="font-mono text-[10.5px] bg-surface2 border border-line rounded-md px-2 py-0.5 text-ink"
                  >
                    {attr}
                  </span>
                ))}
              </div>
            </div>
          )}

          {selectedNodeRels.length > 0 && (
            <div className="mt-3.5 pt-3 border-t border-line">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted mb-2">
                Semantic Relationships ({selectedNodeRels.length})
              </h3>
              <ul className="space-y-1.5 text-xs text-muted max-h-56 overflow-y-auto scroll-thin pr-1">
                {selectedNodeRels.map((rel, i) => (
                  <li
                    key={i}
                    className="rounded-xl p-2 bg-surface2/50 border border-line flex flex-wrap items-center gap-1.5 text-[11.5px] leading-relaxed"
                  >
                    {rel.dir === 'out' ? (
                      <>
                        <b className="text-ink font-semibold">{selectedNodeData.n}</b>
                        <span className="text-[10px] font-semibold text-brand bg-brand/10 px-1.5 py-0.5 rounded border border-brand/20">
                          {rel.label}
                        </span>
                        <span className="text-muted">──▶</span>
                        <button
                          onClick={() => {
                            onSelectNode?.(rel.otherId)
                            focusNode(rel.otherId)
                          }}
                          className="text-brand hover:underline font-semibold cursor-pointer"
                        >
                          {rel.otherName}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            onSelectNode?.(rel.otherId)
                            focusNode(rel.otherId)
                          }}
                          className="text-brand hover:underline font-semibold cursor-pointer"
                        >
                          {rel.otherName}
                        </button>
                        <span className="text-[10px] font-semibold text-brand bg-brand/10 px-1.5 py-0.5 rounded border border-brand/20">
                          {rel.label}
                        </span>
                        <span className="text-muted">──▶</span>
                        <b className="text-ink font-semibold">{selectedNodeData.n}</b>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {selectedNodeData.ev && (
            <div className="mt-3.5 pt-3 border-t border-line">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted mb-1.5">
                Corpus Evidence
              </h3>
              <p className="text-[11px] italic text-muted leading-relaxed bg-surface2/40 p-2.5 rounded-xl border border-line">
                “{selectedNodeData.ev}”
              </p>
            </div>
          )}
        </aside>
      )}

      {/* Viewport-sized HiDPI HTML5 Canvas */}
      <canvas
        ref={canvasElRef}
        className="block h-full w-full cursor-grab"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
      />
    </div>
  )
})

export default OntologyGraphCanvas
