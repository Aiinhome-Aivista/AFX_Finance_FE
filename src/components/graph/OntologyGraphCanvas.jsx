import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react'
import { computeDynamicLayout, computeLayout, DOMMETA, FLOWS, ORDER, applyClusterOffsets } from '../../lib/ontologyData'
import { useTheme } from '../../context/ThemeContext'
import { Layers, Maximize2, Minimize2, RotateCcw, Search, X, ZoomIn, ZoomOut } from 'lucide-react'

/**
 * High-performance, pixel-perfect SVG visualizer for the Finance Ontology Graph.
 * Faithfully mirrors Finance Ontology Graph.html with:
 *  - Central conformed master-data spine ring
 *  - 8 celestial radial sub-domain clusters with colored halos
 *  - Quadratic Bezier curved arrows with typed relationship labels
 *  - Smooth pointer drag-pan, mousewheel zoom-to-cursor, and camera transitions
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
  const [transform, setTransform] = useState({ scale: 1, tx: 0, ty: 0 })
  const [isPanning, setIsPanning] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const panStartRef = useRef({ x: 0, y: 0, moved: false, currentTx: 0, currentTy: 0 })
  const animFrameRef = useRef(null)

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
  }, [activeDomain, activeDomains, baseLayout]) // ids/groups only: dragging a cluster must not recompute visibility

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

  // Center & Fit graph to container (auto-frames visible elements perfectly)
  const fit = useCallback(() => {
    const el = containerRef.current
    if (!el) return
    const { W, H, nodes, domMetas, spineMeta } = layoutRef.current // latest positions, without re-fitting on every drag step
    const w = el.clientWidth || window.innerWidth || 950
    const h = el.clientHeight || window.innerHeight || 650

    // Collect all visible nodes
    const visNodes = nodes.filter((n) => (!visibleSet ? true : visibleSet.has(n.id)))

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

    // Include active domain cluster halo in bounding box
    const targetMeta = domMetas[activeDomain] || (activeDomain === 'spine' ? spineMeta : null)
    if (activeDomain && activeDomain !== 'all') {
      if (targetMeta) {
        const tr = (targetMeta.r || 185) + 72
        minX = Math.min(minX, targetMeta.cx - tr)
        maxX = Math.max(maxX, targetMeta.cx + tr)
        minY = Math.min(minY, targetMeta.cy - tr)
        maxY = Math.max(maxY, targetMeta.cy + tr)
      }
      // If spine nodes exist or are visible, include spine cluster halo too
      if (spineMeta && (visibleSet?.has('spine') || visNodes.some((n) => n.d === 'spine' || n.group_key === 'spine'))) {
        const sr = spineMeta.r || 255
        minX = Math.min(minX, spineMeta.cx - sr)
        maxX = Math.max(maxX, spineMeta.cx + sr)
        minY = Math.min(minY, spineMeta.cy - sr)
        maxY = Math.max(maxY, spineMeta.cy + sr)
      }
    } else {
      // All domains view: use canvas layout bounds
      const isOutside = domainLabelPosition === 'outside'
      minX = Math.min(minX, isOutside ? -30 : 80)
      maxX = Math.max(maxX, isOutside ? W + 30 : W - 80)
      minY = Math.min(minY, isOutside ? -45 : 80)
      maxY = Math.max(maxY, isOutside ? H + 45 : H - 80)
      // every cluster halo, whatever the number of clusters, so none is clipped at the edge
      Object.values(domMetas || {}).forEach((m) => {
        if (!m || m.cx == null) return
        const hr = (m.r || 185) + 72
        minX = Math.min(minX, m.cx - hr); maxX = Math.max(maxX, m.cx + hr)
        minY = Math.min(minY, m.cy - hr); maxY = Math.max(maxY, m.cy + hr)
      })
      if (spineMeta?.hasNodes) {
        const sr = spineMeta.r || 255
        minX = Math.min(minX, spineMeta.cx - sr); maxX = Math.max(maxX, spineMeta.cx + sr)
        minY = Math.min(minY, spineMeta.cy - sr); maxY = Math.max(maxY, spineMeta.cy + sr)
      }
    }

    // Safety fallback if bounds are invalid
    if (!isFinite(minX) || !isFinite(maxX) || !isFinite(minY) || !isFinite(maxY)) {
      minX = 0
      maxX = W
      minY = 0
      maxY = H
    }

    const contentW = Math.max(100, maxX - minX)
    const contentH = Math.max(100, maxY - minY)
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2

    // Target padding: 40px for clean framing without wasting space
    const padding = 40
    const availW = Math.max(200, w - padding * 2)
    const availH = Math.max(200, h - padding * 2)

    const scale = Math.max(0.08, Math.min(1.05, Math.min(availW / contentW, availH / contentH))) // a large graph (many clusters) is shrunk to fit, never clipped
    const tx = w / 2 - midX * scale
    const ty = h / 2 - midY * scale

    setTransform({ scale, tx, ty })
  }, [baseLayout, visibleSet, activeDomain, domainLabelPosition]) // eslint-disable-line react-hooks/exhaustive-deps

  // Smoothly animate the camera to a target transform
  const animateTo = useCallback((target) => {
    const start = { ...transform }
    const t0 = performance.now()
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 450)
      const e = 1 - Math.pow(1 - k, 3)
      setTransform({ scale: start.scale + (target.scale - start.scale) * e, tx: start.tx + (target.tx - start.tx) * e, ty: start.ty + (target.ty - start.ty) * e })
      if (k < 1) animFrameRef.current = requestAnimationFrame(step)
    }
    animFrameRef.current = requestAnimationFrame(step)
  }, [transform])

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
      else if (nodeHits.length > 1) { setSearchOpen(false); fitNodes(nodeHits) } // several matches: frame them all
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

    setTransform((prev) => {
      const newScale = Math.max(0.2, Math.min(3.8, prev.scale * factor))
      const newTx = px - (px - prev.tx) * (newScale / prev.scale)
      const newTy = py - (py - prev.ty) * (newScale / prev.scale)
      return { scale: newScale, tx: newTx, ty: newTy }
    })
  }, [])

  // Smooth focus on a specific node
  const focusNode = useCallback((nodeId) => {
    const n = byId[nodeId]
    const el = containerRef.current
    if (!n || !el) return

    const rect = el.getBoundingClientRect()
    const targetScale = 1.05
    const targetTx = rect.width / 2 - n.x * targetScale
    const targetTy = rect.height / 2 - n.y * targetScale

    const startTx = transform.tx
    const startTy = transform.ty
    const startScale = transform.scale
    const startTime = performance.now()
    const duration = 400

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)

    const step = (now) => {
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / duration)
      // Ease out cubic
      const ease = 1 - Math.pow(1 - progress, 3)

      setTransform({
        scale: startScale + (targetScale - startScale) * ease,
        tx: startTx + (targetTx - startTx) * ease,
        ty: startTy + (targetTy - startTy) * ease,
      })

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step)
      }
    }

    animFrameRef.current = requestAnimationFrame(step)
  }, [byId, transform])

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
      setTimeout(fit, 80)
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [fit])

  // Re-fit graph whenever fullscreen state changes
  useEffect(() => {
    const t = setTimeout(fit, 90)
    return () => clearTimeout(t)
  }, [isFullscreen, fit])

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

  // Initial fit, then again once the container has its real size, and on every resize
  useEffect(() => {
    fit()
    const settle = setTimeout(fit, 150)
    window.addEventListener('resize', fit)
    let ro
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(() => fit())
      ro.observe(containerRef.current)
    }
    return () => {
      clearTimeout(settle)
      ro?.disconnect()
      window.removeEventListener('resize', fit)
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [fit])

  // Pan handlers with mouse / pointer
  const onPointerDown = (e) => {
    if (e.button !== 0) return // Left click only
    setIsPanning(true)
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      currentTx: transform.tx,
      currentTy: transform.ty,
    }
  }

  const onPointerMove = (e) => {
    if (!isPanning) return
    const dx = e.clientX - panStartRef.current.x
    const dy = e.clientY - panStartRef.current.y
    if (Math.abs(dx) + Math.abs(dy) > 3) {
      panStartRef.current.moved = true
    }
    setTransform((prev) => ({
      ...prev,
      tx: prev.tx + dx,
      ty: prev.ty + dy,
    }))
    panStartRef.current.x = e.clientX
    panStartRef.current.y = e.clientY
  }

  const onPointerUp = () => {
    setIsPanning(false)
  }

  // Wheel zoom with native non-passive listener to reliably prevent window/page scrolling
  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const handleWheel = (e) => {
      if (e.target?.closest?.('[data-no-zoom]')) return // scroll the search list, don't zoom the graph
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

  // Node click handler
  const handleNodeClick = (e, nodeId) => {
    e.stopPropagation()
    if (panStartRef.current.moved) {
      panStartRef.current.moved = false
      return
    }
    onSelectNode?.(selId === nodeId ? null : nodeId)
  }

  // Canvas background click (deselect)
  const handleCanvasClick = () => {
    if (panStartRef.current.moved) {
      panStartRef.current.moved = false
      return
    }
    if (selId) onSelectNode?.(null)
    onBackgroundClick?.()
  }

  const handleDomainClick = (dKey, dMeta, e) => {
    e.stopPropagation()
    if (panStartRef.current.moved) {
      panStartRef.current.moved = false
      return
    }
    const container = containerRef.current
    const rect = container?.getBoundingClientRect() || { left: 0, top: 0 }
    onDomainClick?.(dKey, dMeta, {
      clientX: e.clientX,
      clientY: e.clientY,
      containerX: e.clientX - rect.left,
      containerY: e.clientY - rect.top,
    })
  }

  // Drag a whole cluster (halo or title): every card inside moves with it and its edges follow
  const scaleRef = useRef(1)
  scaleRef.current = transform.scale
  const [draggingKey, setDraggingKey] = useState(null)
  const startClusterDrag = (key, e) => {
    if (!propNodes || propNodes.length === 0) return // canonical template layout stays fixed
    if (e.button !== undefined && e.button !== 0) return
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY, base: offsets[key] || { x: 0, y: 0 }, moved: false }
    const move = (ev) => {
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return // a plain click is not a drag
      start.moved = true
      const k = scaleRef.current || 1
      setOffsets((o) => ({ ...o, [key]: { x: start.base.x + (ev.clientX - start.x) / k, y: start.base.y + (ev.clientY - start.y) / k } }))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDraggingKey(null)
      if (start.moved) panStartRef.current.moved = true // swallow the click that follows a drag
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    setDraggingKey(key)
  }

  // Colors tuned to Matte Titanium Grey (Dark) and Clean Paper (Light)
  const themeColors = {
    bg: isDark ? '#262C34' : '#F4F7FC',
    card: isDark ? '#363E4A' : '#FFFFFF',
    text: isDark ? '#FFFFFF' : '#122991',
    muted: isDark ? '#ADBCC7' : '#4A5878',
    border: isDark ? '#556070' : '#D8DFEA',
    accent: isDark ? '#10B981' : '#5A8AC3',
    edge: isDark ? '#8E9DB0' : '#8CA0C0',
  }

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
      className={`select-none transition-all duration-200 overscroll-contain touch-none ${isFullscreen
        ? 'fixed inset-0 z-[9999] h-screen w-screen overflow-hidden rounded-none border-0 shadow-none'
        : 'relative h-[74vh] min-h-[500px] w-full overflow-hidden rounded-2xl border border-line shadow-card'
        } ${isPanning ? 'cursor-grabbing' : 'cursor-grab'} ${className}`}
      style={{
        backgroundColor: themeColors.bg,
        overscrollBehavior: 'contain',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      onClick={handleCanvasClick}
    >
      {/* Search + group-by-cluster (top-left, aligned with the zoom controls on the right) */}
      <div
        ref={searchBoxRef}
        data-no-zoom
        className={`absolute left-3.5 ${isFullscreen ? 'top-16' : 'top-3.5'} z-30 w-[300px] max-w-[calc(100%-26rem)] min-w-[200px]`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface/95 px-2.5 py-1.5 backdrop-blur shadow-md focus-within:border-brand/60">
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
          <div className="mt-1.5 max-h-[52vh] overflow-y-auto scroll-thin rounded-xl border border-line bg-surface/98 p-1.5 shadow-xl backdrop-blur" role="listbox">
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
      <div className="absolute right-3.5 top-3.5 z-20 flex items-center gap-1.5 rounded-xl border border-line bg-surface/90 p-1 backdrop-blur shadow-md">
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
        <div className="absolute left-4 top-4 z-20 flex items-center gap-2.5 rounded-xl border border-line bg-surface/90 px-3.5 py-1.5 backdrop-blur shadow-md pointer-events-auto">
          <span className="h-2 w-2 rounded-full bg-brand animate-pulse" />
          <span className="font-bold text-xs text-ink tracking-tight">Finance Ontology Graph</span>
          <span className="text-[11px] text-muted hidden sm:inline">— Press Esc or click Exit to return</span>
        </div>
      )}

      {/* In Fullscreen Mode: Floating Details Panel when a node is selected */}
      {isFullscreen && selectedNodeData && (
        <aside
          className="absolute right-4 top-16 w-[380px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)] h-fit z-30 flex flex-col rounded-2xl border border-line bg-surface/95 p-5 backdrop-blur-md shadow-2xl overflow-y-auto scroll-thin animate-in fade-in slide-in-from-right-4 duration-200"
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


      {/* SVG Canvas Inner Viewport with Hardware-Accelerated Transform */}
      <div
        className="origin-top-left will-change-transform"
        style={{
          transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          width: W,
          height: H,
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          className="overflow-visible"
        >
          <defs>
            <marker
              id="ont-arr"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
            </marker>
          </defs>

          {/* Central Master-Data Spine Halo & Label */}
          {(!propNodes || spineMeta?.hasNodes) && (
            <>
              <circle
                cx={spineMeta.cx ?? CX}
                cy={spineMeta.cy ?? CY}
                r={spineMeta.r || 255}
                fill={spineMeta.c}
                opacity={isDark ? '0.12' : '0.06'}
                className={propNodes?.length ? (draggingKey ? 'cursor-grabbing' : 'cursor-grab') : 'pointer-events-none'}
                onPointerDown={(e) => startClusterDrag(baseLayout.nodes.find((n) => String(n.d).toLowerCase().includes('spine'))?.d || 'spine', e)}
              />
              {!hideDomainLabels && (
                <text
                  x={spineMeta.cx ?? CX}
                  y={(spineMeta.cy ?? CY) + 8}
                  textAnchor="middle"
                  fill={spineMeta.c}
                  opacity={isDark ? '0.85' : '0.6'}
                  className="select-none pointer-events-none font-bold"
                  style={{
                    fontFamily: "'Barlow', 'Inter', sans-serif",
                    fontSize: '15px',
                    letterSpacing: '-0.02em',
                  }}
                >
                  Finance master-data spine
                </text>
              )}
            </>
          )}

          {/* Satellite Sub-Domain Halos & Labels (Pure Circular Halos) */}
          {Object.entries(domMetas).map(([d, m]) => {
            if (!m) return null
            const isTargetDomain =
              Array.isArray(activeDomains) && activeDomains.length > 0
                ? activeDomains.map((k) => String(k).toLowerCase()).includes(d.toLowerCase())
                : activeDomain === d
            if (!showNeighbours && !isTargetDomain && activeDomain !== 'all' && (!activeDomains || activeDomains.length === 0)) return null

            const isOutside = domainLabelPosition === 'outside'
            let labelX = m.cx
            let labelY = m.cy + m.r + 100
            let textAnchor = 'middle'
            let dominantBaseline = 'middle'

            if (isOutside) {
              const dx = m.cx - CX
              const dy = m.cy - CY
              const angle = Math.atan2(dy, dx)
              const haloR = m.r + 72
              const labelDist = haloR + 24
              labelX = m.cx + Math.cos(angle) * labelDist
              labelY = m.cy + Math.sin(angle) * labelDist

              if (Math.cos(angle) > 0.3) {
                textAnchor = 'start'
              } else if (Math.cos(angle) < -0.3) {
                textAnchor = 'end'
              } else {
                textAnchor = 'middle'
              }

              if (Math.sin(angle) < -0.55) {
                dominantBaseline = 'auto'
              } else if (Math.sin(angle) > 0.55) {
                dominantBaseline = 'hanging'
              } else {
                dominantBaseline = 'middle'
              }
            }

            return (
              <g
                key={`halo-${d}`}
                className={`transition-opacity ${draggingKey === d ? 'cursor-grabbing' : propNodes?.length ? 'cursor-grab' : onDomainClick ? 'cursor-pointer' : 'pointer-events-none'}`}
                onPointerDown={(e) => startClusterDrag(d, e)}
                onClick={(e) => handleDomainClick(d, m, e)}
              >
                <circle
                  cx={m.cx}
                  cy={m.cy}
                  r={m.r + 72}
                  fill={m.c}
                  opacity={isTargetDomain ? (isDark ? '0.18' : '0.11') : (isDark ? '0.08' : '0.055')}
                  className={onDomainClick || propNodes?.length ? 'pointer-events-auto hover:opacity-25 transition-opacity' : ''}
                />
                {!hideDomainLabels && (
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor={textAnchor}
                    dominantBaseline={isOutside ? dominantBaseline : undefined}
                    fill={m.c}
                    opacity={isTargetDomain ? '1' : '0.85'}
                    className={`select-none font-bold ${onDomainClick || propNodes?.length ? 'pointer-events-auto hover:opacity-100 transition-opacity' : ''}`}
                    style={{
                      fontFamily: "'Barlow', 'Inter', sans-serif",
                      fontSize: isOutside ? '14px' : '15px',
                      fontWeight: isTargetDomain ? 700 : 600,
                      letterSpacing: '-0.02em',
                      filter: isDark
                        ? 'drop-shadow(0 2px 4px rgba(0,0,0,0.9))'
                        : 'drop-shadow(0 1px 2px rgba(255,255,255,0.9))',
                    }}
                  >
                    {m.n}
                  </text>
                )}
              </g>
            )
          })}

          {/* Edges Layer (Curved Quadratic Bezier Arrows) */}
          <g className="edges-layer">
            {edges.map((e) => {
              if (!showNeighbours && visibleSet && (!visibleSet.has(e.srcId) || !visibleSet.has(e.tgtId))) {
                return null
              }
              const aOk = !visibleSet || visibleSet.has(e.srcId) || neighbourSet.has(e.srcId)
              const bOk = !visibleSet || visibleSet.has(e.tgtId) || neighbourSet.has(e.tgtId)
              const isShown = aOk && bOk

              let isDim = false
              if (visibleSet) {
                const strong = visibleSet.has(e.srcId) || visibleSet.has(e.tgtId)
                if (!isShown || !strong) isDim = true
              }

              let isFlowHighlighted = false
              if (flowNodeIds) {
                if (flowNodeIds.has(e.srcId) && flowNodeIds.has(e.tgtId)) {
                  isFlowHighlighted = true
                } else {
                  isDim = true
                }
              }

              let isSearchHit = false
              if (hl) {
                isSearchHit = hl.core.has(e.srcId) || hl.core.has(e.tgtId)
                isDim = !isSearchHit
              }

              const isTouchesSelected = selId && (e.srcId === selId || e.tgtId === selId)
              const isHighlighted = isFlowHighlighted || isSearchHit || (isTouchesSelected && !isDim)

              const edgeColor = isHighlighted ? themeColors.accent : themeColors.edge

              return (
                <g key={e.id}>
                  <path
                    d={e.d}
                    markerEnd="url(#ont-arr)"
                    style={{
                      color: edgeColor,
                      stroke: edgeColor,
                      strokeWidth: isHighlighted ? 2.4 : 1.15,
                      opacity: isDim ? 0.05 : isHighlighted ? 1 : 0.5,
                      fill: 'none',
                      strokeDasharray: isFlowHighlighted ? '6 4' : undefined,
                      transition: 'stroke 0.2s, stroke-width 0.2s, opacity 0.2s',
                    }}
                  />
                  {/* Label shown on curve arch when touched by selection or active in flow */}
                  {(isTouchesSelected || isFlowHighlighted || (isSearchHit && hl.core.size <= 3)) && !isDim && (
                    <text
                      x={e.mx}
                      y={e.my - 4}
                      textAnchor="middle"
                      className="select-none pointer-events-none font-medium text-[10px]"
                      style={{
                        fill: themeColors.accent,
                        paintOrder: 'stroke',
                        stroke: themeColors.card,
                        strokeWidth: '3.5px',
                        fontFamily: "'Inter', sans-serif",
                      }}
                    >
                      {e.label}
                    </text>
                  )}
                </g>
              )
            })}
          </g>

          {/* Nodes Layer */}
          <g className="nodes-layer">
            {nodes.map((n) => {
              if (!showNeighbours && visibleSet && !visibleSet.has(n.id)) {
                return null
              }
              const meta = domMetas[n.d] || DOMMETA[n.d] || DOMMETA.spine
              const isDiscrepancy = n.gap_status === 'missing' || n.gap_status === 'new' || n.is_discrepancy || n.gap_color === '#ef4444' || n.color === '#ef4444'
              const nodeColor = isDiscrepancy ? '#ef4444' : (n.color || meta?.c || '#3B82F6')
              const isSelected = selId === n.id
              const isFound = searchMatches?.has(n.id)

              let isDim = false
              let isNeighbour = false

              if (visibleSet) {
                if (visibleSet.has(n.id)) {
                  // regular visible
                } else if (neighbourSet.has(n.id)) {
                  isNeighbour = true
                } else {
                  isDim = true
                }
              }

              if (flowNodeIds) {
                if (!flowNodeIds.has(n.id)) {
                  if (visibleSet && !visibleSet.has(n.id) && !neighbourSet.has(n.id)) {
                    isDim = true
                  } else {
                    isNeighbour = true
                  }
                }
              }

              let opacity = isDim ? 0.1 : isNeighbour ? 0.38 : 1
              const isHit = hl?.core.has(n.id)
              if (hl) opacity = isHit ? 1 : hl.near.has(n.id) ? 0.5 : 0.1
              const strokeWidth = isDiscrepancy ? 2.8 : (isSelected ? 3.2 : isHit ? 3 : isFound ? 2.6 : 1.6)

              return (
                <g
                  key={n.id}
                  className="gnode cursor-pointer transition-opacity duration-150"
                  style={{
                    opacity,
                    pointerEvents: isDim && !hl ? 'none' : 'auto',
                  }}
                  onClick={(e) => handleNodeClick(e, n.id)}
                >
                  <rect
                    x={n.x - n.w / 2}
                    y={n.y - n.h / 2}
                    width={n.w}
                    height={n.h}
                    rx={9}
                    stroke={isSelected ? themeColors.accent : nodeColor}
                    strokeWidth={strokeWidth}
                    strokeDasharray={isFound && !isHit ? '5 3' : (n.gap_status === 'missing' ? '6 3' : undefined)}
                    style={{
                      fill: isDiscrepancy
                        ? (isDark ? 'rgba(239, 68, 68, 0.14)' : '#FEF2F2')
                        : themeColors.card,
                      filter: isDiscrepancy
                        ? 'drop-shadow(0 0 10px rgba(239, 68, 68, 0.55))'
                        : isSelected
                          ? `drop-shadow(0 0 10px ${nodeColor}88)`
                          : isDark
                            ? 'drop-shadow(0 1px 2px rgba(0,0,0,0.35))'
                            : 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.12))',
                      transition: 'stroke 0.2s, stroke-width 0.2s',
                    }}
                  />
                  {/* Colored indicator dot */}
                  <circle
                    cx={n.x - n.w / 2 + 11}
                    cy={n.y - n.h / 2 + 10}
                    r={isDiscrepancy ? 4 : 3.4}
                    fill={nodeColor}
                  />
                  {/* Discrepancy Badge */}
                  {isDiscrepancy && (
                    <g transform={`translate(${n.x + n.w / 2 - 42}, ${n.y - n.h / 2 - 8})`}>
                      <rect width={42} height={14} rx={3} fill="#ef4444" />
                      <text x={21} y={10} textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="bold">
                        {n.gap_status === 'missing' ? 'MISSING' : 'NEW'}
                      </text>
                    </g>
                  )}
                  {/* Label (1 or 2 lines) */}
                  {n.l2 ? (
                    <>
                      <text
                        x={n.x}
                        y={n.y - 3}
                        textAnchor="middle"
                        className="pointer-events-none select-none text-[12px] font-semibold"
                        style={{
                          fill: themeColors.text,
                          fontFamily: "'Inter', system-ui, sans-serif",
                        }}
                      >
                        {n.l1}
                      </text>
                      <text
                        x={n.x}
                        y={n.y + 11}
                        textAnchor="middle"
                        className="pointer-events-none select-none text-[12px] font-semibold"
                        style={{
                          fill: themeColors.text,
                          fontFamily: "'Inter', system-ui, sans-serif",
                        }}
                      >
                        {n.l2}
                      </text>
                    </>
                  ) : (
                    <text
                      x={n.x}
                      y={n.y + 4}
                      textAnchor="middle"
                      className="pointer-events-none select-none text-[12px] font-semibold"
                      style={{
                        fill: themeColors.text,
                        fontFamily: "'Inter', system-ui, sans-serif",
                      }}
                    >
                      {n.l1}
                    </text>
                  )}
                </g>
              )
            })}
          </g>
        </svg>
      </div>
    </div>
  )
})

export default OntologyGraphCanvas
