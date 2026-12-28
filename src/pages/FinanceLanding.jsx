import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useCyclesPolling from '../lib/useCyclesPolling'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Database,
  ExternalLink,
  FolderKanban,
  Layers,
  Network,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
  FileText,
  Sliders,
  Compass,
} from 'lucide-react'
import Layout from '../components/common/Layout'
import { ErrorState, Loading } from '../components/common/States'
import useAsync from '../components/common/useAsync'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useWorkflow } from '../context/WorkflowContext'
import { domains, ontology } from '../api'
import OntologyGraphCanvas from '../components/graph/OntologyGraphCanvas'
import Kg0ThinkingFeed from '../components/chat/Kg0ThinkingFeed'
import useKg0 from '../components/chat/useKg0'
import {
  DOMMETA,
  ORDER,
  DOMAIN_SLUGS,
  SLUG_TO_DOM,
} from '../lib/ontologyData'

import { saveAllModelsGraph } from '../lib/allModelsGraph'
import { rememberScope } from '../lib/workspaceScope'

export default function FinanceLanding() {
  const nav = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const canvasRef = useRef(null)
  const { isAnalyst } = useAuth()
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  // Role-based Workspace Tab: 'new' | 'my' | 'published'
  // Data Analysts are strictly locked to 'published'.
  const [workspaceTab, setWorkspaceTab] = useState(() => (isAnalyst ? 'published' : 'new'))
  const effectiveTab = isAnalyst ? 'published' : workspaceTab

  // State
  const [selectedDomain, setSelectedDomain] = useState('all') // 'all' or 'f1'..'f8'
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [activeFlowIdx, setActiveFlowIdx] = useState(-1)
  const [searchQuery, setSearchQuery] = useState('')
  const [showNeighbours, setShowNeighbours] = useState(true)
  const [canonModalOpen, setCanonModalOpen] = useState(false)

  // Fetch workspace models (My Finance Workspaces & Published Workspaces)
  const ws = useAsync(() => domains.workspaceModels(), [isAnalyst])
  const myModels = ws.data?.my_models || []
  const publishedModels = ws.data?.published_models || []

  // Fetch full dynamic ontology graph & domain workflow states from backend (Architect 'New' builder only)
  // The workspace name lets the server word the End-to-End Operational Cycles for the researched company.
  const cyclesModel = searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || ''
  const { data, loading, error, reload } = useAsync(
    () => (isAnalyst ? Promise.resolve(null) : ontology.overviewGraph(cyclesModel)),
    [isAnalyst, cyclesModel]
  )
  const progress = data?.progress || {}
  const { updateDomainWorkflow } = useWorkflow()

  useEffect(() => {
    if (data?.progress) {
      Object.entries(data.progress).forEach(([domSlug, info]) => {
        updateDomainWorkflow(domSlug, {
          isKG1Ready: info.completed >= 3,
          hasFiles: info.completed >= 4,
          isFinalized: Boolean(info.finalized),
        })
      })
    }
  }, [data?.progress, updateDomainWorkflow])

  // KG 0: company-enriched graph of the active workspace (Data Architect only)
  const kg0 = useKg0(
    searchParams.get('model') || sessionStorage.getItem('afx_current_workspace'),
    { enabled: !isAnalyst, autoStart: Boolean(location.state?.generateKg0) },
  )
  const showAssistant = !isAnalyst && !['idle', 'loading'].includes(kg0.status)
  // Company wording of the cycle cards is written in the background: poll silently (no graph reload) until it is ready.
  const [cyclesLive, setCyclesLive] = useState(null)
  useEffect(() => { setCyclesLive(null) }, [data, cyclesModel])
  const fetchCycles = useCallback(() => ontology.overviewGraph(cyclesModel), [cyclesModel])
  useCyclesPolling(cyclesLive?.cycles_status ?? data?.cycles_status, fetchCycles, setCyclesLive)

  // Research (or "Research again") just finished: fetch the cycle cards again so they carry the new company wording.
  const prevKg0Status = useRef(kg0.status)
  useEffect(() => {
    if (prevKg0Status.current === 'streaming' && kg0.status === 'done') reload().catch(() => {})
    prevKg0Status.current = kg0.status
  }, [kg0.status, reload])

  // Dynamic nodes ONLY from backend API (strictly no hardcoded fallback)
  const activeNodes = useMemo(() => {
    if (kg0.graph?.nodes) return kg0.graph.nodes
    const base = Array.isArray(data?.nodes) ? data.nodes : []
    return kg0.nodes.length ? [...base, ...kg0.nodes] : base
  }, [data, kg0.graph, kg0.nodes])

  // Dynamic edges ONLY from backend API (strictly no hardcoded fallback)
  const activeEdges = useMemo(() => {
    if (kg0.graph?.edges) return kg0.graph.edges
    const base = Array.isArray(data?.edges) ? data.edges : []
    return kg0.edges.length ? [...base, ...kg0.edges] : base
  }, [data, kg0.graph, kg0.edges])

  // Dynamic flows ONLY from backend API (strictly no hardcoded fallback)
  const activeFlows = useMemo(() => {
    const list = Array.isArray(cyclesLive?.flows) ? cyclesLive.flows : Array.isArray(data?.flows) ? data.flows : []
    return list.map((f) => ({
      ...f,
      t: f.t || f.title || f.key,
      title: f.title || f.t || f.key,
      ids: f.ids || f.steps || [],
      steps: f.steps || f.ids || [],
      x: f.x || f.narrative || '',
      narrative: f.narrative || f.x || '',
    }))
  }, [data, cyclesLive])

  // Map API domain objects by code
  const apiDomainMap = useMemo(() => {
    const m = {}
    data?.domains?.forEach((d) => {
      m[d.code.toUpperCase()] = d
    })
    return m
  }, [data])

  // Lookup node by id (supports both id and key)
  const nodesById = useMemo(() => {
    const m = {}
    activeNodes.forEach((n) => {
      const id = n.id || n.key
      m[id] = n
      if (n.key && n.key !== id) m[n.key] = n
    })
    return m
  }, [activeNodes])

  // Selected node details
  const selectedNode = selectedNodeId ? nodesById[selectedNodeId] : null

  // Relationships & Joins for selected node
  const nodeRelationships = useMemo(() => {
    if (!selectedNodeId) return { all: [], joins: [] }
    const out = []
    const inc = []
    const joins = new Set()

    activeEdges.forEach((e) => {
      const src = Array.isArray(e) ? e[0] : (e.source || e.srcId || e.from)
      const tgt = Array.isArray(e) ? e[1] : (e.target || e.tgtId || e.to)
      const label = Array.isArray(e) ? e[2] : (e.label || '')

      if (src === selectedNodeId) {
        out.push({ otherId: tgt, otherName: nodesById[tgt]?.n || nodesById[tgt]?.name || tgt, label, dir: 'out' })
        joins.add(tgt)
      } else if (tgt === selectedNodeId) {
        inc.push({ otherId: src, otherName: nodesById[src]?.n || nodesById[src]?.name || src, label, dir: 'in' })
        joins.add(src)
      }
    })

    return {
      all: [...out, ...inc],
      joins: Array.from(joins).map((id) => ({ id, name: nodesById[id]?.n || nodesById[id]?.name || id })),
    }
  }, [selectedNodeId, activeEdges, nodesById])

  const activeWorkspaceName = useMemo(() => {
    return searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || null
  }, [searchParams])

  const handleExitWorkspace = () => {
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith('afx_active_wf_') || k.startsWith('afx_active_model_') || k.startsWith('afx_current_workspace')) {
        sessionStorage.removeItem(k)
      }
    })
    sessionStorage.removeItem('afx_active_model_name')
    sessionStorage.removeItem('afx_fresh_session')
    nav('/finance', { replace: true })
  }

  // Domain selection handler - navigate directly to domain copilot & workflow page
  const handleDomainSelect = (dKey) => {
    if (dKey === 'all') {
      setSelectedDomain('all')
      setSelectedNodeId(null)
      setActiveFlowIdx(-1)
      return
    }
    const targetSlug = DOMAIN_SLUGS[dKey]
    if (targetSlug) {
      const activeModel = searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem(`afx_active_model_${targetSlug}`)
      // carry the complete company-enriched graph into the domain view (it stays on screen, domain in focus)
      saveAllModelsGraph(activeModel, { nodes: activeNodes, edges: activeEdges, flows: activeFlows })
      const activeWf = sessionStorage.getItem(`afx_active_wf_${targetSlug}`) || null
      const isExplicitFresh = searchParams.get('fresh') === '1' && !activeModel
      rememberScope(activeModel, targetSlug) // this sub-domain is now the workspace's scope (replaces an earlier All Models choice)

      if (activeModel) {
        const params = new URLSearchParams()
        params.set('model', activeModel)
        if (activeWf) params.set('wf', activeWf)
        nav(`/finance/${targetSlug}?${params.toString()}`, { state: location.state })
      } else if (isExplicitFresh) {
        nav(`/finance/${targetSlug}?fresh=1`, { state: null })
      } else {
        nav(`/finance/${targetSlug}`, { state: location.state })
      }
    }
  }

  // Header "Next": continue to Business Input with ALL models combined (no single sub-domain chosen)
  const handleNextAllModels = () => {
    const targetSlug = DOMAIN_SLUGS.f1 || 'planning_budgeting_forecasting' // the workflow the combined context is anchored on
    const activeModel = searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem(`afx_active_model_${targetSlug}`)
    const activeWf = sessionStorage.getItem(`afx_active_wf_${targetSlug}`) || null
    const params = new URLSearchParams()
    if (activeModel) params.set('model', activeModel)
    if (activeWf) params.set('wf', activeWf)
    params.set('scope', 'all')
    rememberScope(activeModel, 'all')
    saveAllModelsGraph(activeModel, { nodes: activeNodes, edges: activeEdges, flows: activeFlows }) // the exact graph on screen
    nav(`/finance/${targetSlug}?${params.toString()}`, { state: location.state })
  }

  // Toggle flow highlight handler
  const handleFlowToggle = (idx) => {
    setActiveFlowIdx((prev) => (prev === idx ? -1 : idx))
    setSelectedNodeId(null)
  }

  // Node selection & camera focus
  const handleSelectNode = (nodeId) => {
    setSelectedNodeId(nodeId)
    if (nodeId && canvasRef.current) {
      canvasRef.current.focusNode(nodeId)
    }
  }

  // Workflow progress helper
  const getDomainProgress = (dKey) => {
    const slug = DOMAIN_SLUGS[dKey]
    return slug ? progress[slug] : null
  }

  const currentActiveDomain = selectedDomain !== 'all' ? apiDomainMap[selectedDomain.toUpperCase()] : null
  const currentActiveSlug = DOMAIN_SLUGS[selectedDomain]
  const currentActiveProgress = currentActiveSlug ? progress[currentActiveSlug] : null

  return (
    <Layout wide hideNext={isAnalyst} showNext={!isAnalyst} onNext={handleNextAllModels} nextLabel="Next">
      {/* =========================================================================
          ROLE-BASED FINANCE MODELS WORKSPACE HEADER & TABS
         ========================================================================= */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-3 flex-wrap">
          <Link
            to="/finance/models"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface2 px-3 py-1.5 text-xs font-semibold text-mute hover:text-ink hover:border-[#10b981]/50 transition"
          >
            <ArrowLeft size={13} />
            <span>Finance Workspace</span>
          </Link>
          {activeWorkspaceName && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted flex items-center gap-1.5">
                <span>Active Workspace:</span>
                <span className="font-semibold text-ink bg-surface2 px-2.5 py-0.5 rounded-lg border border-line text-brand">
                  {activeWorkspaceName.replace(/_/g, ' ')}
                </span>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          MY FINANCE MODELS VIEW (DATA ARCHITECT ONLY)
         ========================================================================= */}
      {!isAnalyst && effectiveTab === 'my' && (
        <section className="space-y-4">
          {ws.loading && !ws.data ? (
            <Loading label="Loading your Finance workspaces…" className="min-h-[240px]" />
          ) : ws.error ? (
            <ErrorState error={ws.error} onRetry={ws.reload} />
          ) : myModels.length === 0 ? (
            <div className="card p-10 text-center border border-line bg-surface">
              <FolderKanban size={28} className="mx-auto text-mute mb-3" />
              <h3 className="text-base font-bold text-ink">No Active Finance Workspaces Yet</h3>
              <p className="text-xs text-mute mt-1 max-w-md mx-auto">
                Switch to the <strong className="text-ink">New</strong> tab to explore a Finance sub-domain template and start building your custom Knowledge Graph.
              </p>
              <button
                type="button"
                onClick={() => setWorkspaceTab('new')}
                className="btn-primary btn-sm mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <PlusCircle size={14} />
                <span>Create New Model</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {myModels.map((m) => (
                <div
                  key={m.workflow_id}
                  className="card p-5 border border-line bg-surface flex flex-col justify-between gap-4 hover:border-[#10b981]/50 transition"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface2 border border-line text-ink">
                        {m.code || m.slug}
                      </span>
                      {m.finalized ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500">
                          <CheckCircle2 size={13} /> Published (KG{m.finalized_version_number})
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-mute">
                          Step {m.current_step} · {m.completed_steps}/6 completed
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-ink">{m.name}</h3>
                    <p className="text-xs text-mute mt-1 line-clamp-2">{m.description}</p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-line">
                    <Link
                      to={`/finance/${m.slug}`}
                      className="btn-secondary flex-1 text-center py-2 text-xs font-semibold rounded-xl"
                    >
                      Continue Workflow
                    </Link>
                    {m.finalized && (
                      <Link
                        to={`/finance/${m.slug}/twin?wf=${m.workflow_id}`}
                        className="btn-primary flex-1 text-center py-2 text-xs font-semibold rounded-xl"
                      >
                        Digital Twin
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =========================================================================
          PUBLISHED MODELS VIEW (BOTH ROLES; ONLY VISIBLE SECTION FOR DATA ANALYST)
         ========================================================================= */}
      {effectiveTab === 'published' && (
        <section className="space-y-4">
          {ws.loading && !ws.data ? (
            <Loading label="Loading published Finance workspaces…" className="min-h-[240px]" />
          ) : ws.error ? (
            <ErrorState error={ws.error} onRetry={ws.reload} />
          ) : publishedModels.length === 0 ? (
            <div className="card p-10 text-center border border-line bg-surface">
              <ShieldCheck size={28} className="mx-auto text-[#10b981] mb-3" />
              <h3 className="text-base font-bold text-ink">No Published Workspaces Yet</h3>
              <p className="text-xs text-mute mt-1 max-w-md mx-auto">
                Finalized Enterprise Digital Twins will appear here once a Data Architect completes review and finalization.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {publishedModels.map((m) => (
                <div
                  key={m.workflow_id}
                  className="card p-5 border border-line bg-surface flex flex-col justify-between gap-4 hover:border-[#10b981]/60 transition shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-surface2 border border-line text-ink">
                        {m.code || m.slug}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck size={12} /> KG{m.finalized_version_number}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-ink">{m.name}</h3>
                    <p className="text-xs text-mute mt-1 line-clamp-2">{m.description}</p>
                    <div className="mt-3 text-[11px] text-mute">
                      Published by <strong className="text-ink">{m.owner_name}</strong>
                      {m.finalized_at && (
                        <span> · {new Date(m.finalized_at).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Link
                      to={`/finance/${m.slug}/dashboard?wf=${m.workflow_id}`}
                      className="btn-primary flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-xl"
                    >
                      <span>Open Dashboard</span>
                      <ArrowRight size={14} />
                    </Link>
                    <Link
                      to={`/finance/${m.slug}/twin?wf=${m.workflow_id}`}
                      className="btn-ghost flex-1 py-2 text-center text-xs font-semibold rounded-xl"
                    >
                      Digital Twin
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =========================================================================
          NEW MODEL EXPLORER VIEW (DATA ARCHITECT ONLY)
         ========================================================================= */}
      {!isAnalyst && effectiveTab === 'new' && (
        <>
          {/* =========================================================================
          HERO & EXECUTIVE INTRO
         ========================================================================= */}
          <div className="relative mb-5 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-surface via-surface to-surface2 p-6 sm:p-8 shadow-card">
            {/* Ambient subtle glow background */}
            <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full" style={{ background: 'radial-gradient(circle, rgb(var(--brand, 16 185 129) / 0.12) 0%, transparent 70%)' }} />
            <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full" style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.12) 0%, transparent 70%)' }} />

            <div className="relative z-10 max-w-5xl">


              {/* Main Title with high-contrast gradient */}
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-4xl">
                <span className="text-ink">Finance </span>
                <span className="bg-gradient-to-r from-brand via-indigo-500 to-purple-600 bg-clip-text text-transparent">
                  Knowledge Graph
                </span>
              </h1>

              {/* Subtext crafted to inspire and explain value clearly */}
              <p className="mt-2.5 text-xs sm:text-[14px] leading-relaxed text-muted max-w-4xl">
                An interactive multi-dimensional ontology mapping core financial planning, gross-to-net waterfalls,
                activity-based costing, working capital, and enterprise governance to a conformed master-data spine.
                Explore governed definitions, trace end-to-end operational cycles, or use the interactive assistant to
                customize your enterprise graph.
              </p>


            </div>
          </div>

          {/* =========================================================================
          DOMAIN TABS & TOOLBAR CONTROLS
         ========================================================================= */}
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3 sm:p-4 shadow-2xs">
            {/* Domain Tabs Navigation (Multi-row, full text, normal font size, single active color, no badges) */}
            {/* [GENIE | 2026-12-08 17:10 IST] guide anchors: domain tabs + graph */}
            <div data-genie="domain-tabs" className="flex flex-wrap items-center gap-2 sm:gap-2.5 select-none">
              {/* All Sub-Domains Master Tab */}
              <button
                id="tab-all"
                type="button"
                className={`group relative rounded-xl px-3.5 py-2 text-xs sm:text-[13px] font-semibold transition-all duration-200 cursor-pointer flex items-center gap-2 shrink-0 border ${selectedDomain === 'all'
                  ? 'bg-brand text-white border-brand shadow-md shadow-brand/25 scale-[1.01]'
                  : 'border-line bg-surface/90 text-muted hover:text-ink hover:border-brand/40 hover:bg-surface2 shadow-2xs hover:-translate-y-0.5'
                  }`}
                onClick={() => handleDomainSelect('all')}
              >
                <Compass size={15} className={selectedDomain === 'all' ? 'text-white' : 'text-brand'} />
                {/* [2026-12-08 16:17 IST] Renamed "All Domains" -> "All Models" as requested */}
                <span className="tracking-tight">All Models</span>
              </button>

              {/* Specific Domain Tabs (Only show all when 'all' is selected; otherwise show only selected domain) */}
              {ORDER.filter((dKey) => selectedDomain === 'all' || selectedDomain === dKey).map((dKey) => {
                const meta = DOMMETA[dKey]
                const isSelected = selectedDomain === dKey

                return (
                  <button
                    id={`tab-${dKey}`}
                    data-genie={`domain-tab-${dKey}`}
                    key={dKey}
                    type="button"
                    className={`group relative rounded-xl px-3.5 py-2 text-xs sm:text-[13px] transition-all duration-200 cursor-pointer flex items-center gap-2 shrink-0 border ${isSelected
                      ? 'bg-brand text-white border-brand shadow-md shadow-brand/25 scale-[1.01] font-semibold'
                      : 'border-line bg-surface/90 text-ink/90 hover:border-brand/40 hover:bg-surface2 hover:text-ink shadow-2xs hover:-translate-y-0.5'
                      }`}
                    onClick={() => handleDomainSelect(dKey)}
                    title={meta.n}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0 transition-transform group-hover:scale-125"
                      style={{
                        backgroundColor: isSelected ? '#FFFFFF' : meta.c,
                        boxShadow: isSelected ? '0 0 8px rgba(255,255,255,0.8)' : undefined,
                      }}
                    />
                    <span className="font-semibold text-xs sm:text-[13px] tracking-tight whitespace-nowrap">
                      {meta.n}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* =========================================================================
          MAIN INTERACTIVE CANVAS (SVG ONTOLOGY GRAPH) & DETAILS PANEL
         ========================================================================= */}
          <div className="flex flex-col lg:flex-row gap-4 items-stretch">
            {/* Left: SVG Canvas / Loader / Error */}
            <div data-genie="landing-graph" className="flex-1 min-w-0 rounded-2xl border border-line bg-surface overflow-hidden relative min-h-[550px] h-[74vh] flex flex-col justify-center items-center shadow-card">
              {kg0.status === 'streaming' && (
                <div role="status" data-testid="kg0-loader" className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2 shadow-card">
                  <div className="h-4 w-4 rounded-full border-2 border-brand/25 border-t-brand animate-spin" />
                  <span className="text-xs font-semibold text-ink">
                    Reading {kg0.companyName ? `${kg0.companyName}'s` : 'the company\'s'} annual report and updating the Knowledge Graph…
                  </span>
                </div>
              )}
              {loading && (
                <div className="flex flex-col items-center justify-center gap-3 p-8">
                  <div className="relative flex items-center justify-center">
                    <div className="h-14 w-14 rounded-full border-4 border-brand/20 border-t-brand animate-spin" />
                    <Network className="absolute text-brand animate-pulse" size={20} />
                  </div>
                  <div className="text-center mt-2">
                    <p className="text-sm font-semibold text-ink">Fetching Knowledge Graph...</p>
                    <p className="text-xs text-muted mt-1">ontology nodes, edges and governance definitions</p>
                  </div>
                </div>
              )}

              {!loading && error && (
                <div className="flex flex-col items-center justify-center gap-3 p-8 max-w-lg text-center">
                  <div className="h-12 w-12 rounded-2xl bg-bad/10 text-bad flex items-center justify-center mb-1">
                    <AlertTriangle size={24} />
                  </div>
                  <h3 className="text-base font-bold text-ink">Failed to Load Knowledge Graph</h3>
                  <p className="text-xs text-muted leading-relaxed">
                    {error?.message || String(error) || 'Could not connect to the backend database server.'}
                  </p>
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      onClick={reload}
                      className="btn-primary btn-sm flex items-center gap-1.5 px-4 py-2 text-xs font-semibold shadow-sm"
                    >
                      <RotateCcw size={13} />
                      <span>Retry Connection</span>
                    </button>
                  </div>
                </div>
              )}

              {!loading && !error && activeNodes.length === 0 && (
                <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-muted">
                  <Database size={28} className="text-muted/60 mb-1" />
                  <p className="text-sm font-semibold text-ink">No Graph Data Found</p>
                  <p className="text-xs max-w-md">The backend did not return any ontology nodes or edges from the database.</p>
                  <button onClick={reload} className="mt-2 btn-ghost btn-sm">Refresh</button>
                </div>
              )}

              {!loading && !error && activeNodes.length > 0 && (
                <OntologyGraphCanvas
                  ref={canvasRef}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={handleSelectNode}
                  activeDomain={selectedDomain}
                  showNeighbours={showNeighbours}
                  activeFlowIdx={activeFlowIdx}
                  searchQuery={searchQuery}
                  nodes={activeNodes}
                  edges={activeEdges}
                  flows={activeFlows}
                  onSelectFlow={(i) => { setActiveFlowIdx(i); setSelectedNodeId(null) }}
                  className="w-full h-full"
                />
              )}
            </div>

            {/* Right: Modern Side Details Panel */}
            <aside className="w-full lg:w-[380px] lg:flex-none rounded-2xl border border-line bg-surface p-5 shadow-card h-[74vh] min-h-[550px] overflow-y-auto scroll-thin flex flex-col">
              {!selectedNode && showAssistant ? (
                <Kg0ThinkingFeed kg0={kg0} />
              ) : !selectedNode ? (
                /* Empty State: Platform Overview & Sub-Domain Directory */
                <div className="flex flex-col h-full">
                  <div className="flex items-center gap-2 text-brand font-bold text-sm">
                    <Network size={16} />
                    <span>Ontology Architecture Overview</span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Click any node on the graph to inspect its governed definition, verbatim formulas, conformed dimensions,
                    and cross-domain relationships.
                  </p>

                  <div className="mt-4 rounded-xl border border-line bg-surface2/60 p-3 text-xs leading-relaxed text-muted">
                    <b className="text-ink">Central Master-Data Spine:</b>
                    <p className="mt-1">
                      The conformed core dimensions (Chart of Accounts, Legal Org Node, Fiscal Calendar, Currency FX, Product SKU, Customer Channel, Metric Dictionary, Source ERP).
                    </p>
                  </div>

                  {/* Sub-Domains List with Direct Launch */}
                  <div className="mt-5 pt-4 border-t border-line flex-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-muted mb-3 flex items-center justify-between">
                      <span>Finance Sub-Domains</span>
                      <span className="text-[10px] text-brand">8 Domains</span>
                    </div>

                    <div className="space-y-2">
                      {ORDER.map((dKey) => {
                        const meta = DOMMETA[dKey]
                        const slug = DOMAIN_SLUGS[dKey]
                        const p = progress[slug]
                        const isCurrent = selectedDomain === dKey

                        return (
                          <div
                            key={dKey}
                            className={`flex items-center justify-between rounded-xl p-2.5 text-xs transition border cursor-pointer ${isCurrent
                              ? 'border-brand bg-brand/5 shadow-sm'
                              : 'border-transparent hover:border-line hover:bg-surface2'
                              }`}
                            onClick={() => handleDomainSelect(dKey)}
                          >
                            <div className="flex items-center gap-2.5 truncate pr-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: meta.c }}
                              />
                              <div className="truncate">
                                <span className="font-semibold text-ink truncate block">
                                  {meta.n}
                                </span>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                /* Selected Node State: Comprehensive Governed Entity Card */
                <div>
                  {/* Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold leading-tight text-ink">
                        {selectedNode.n}
                      </h2>
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${DOMMETA[selectedNode.d]?.c || selectedNode.color}18`,
                          color: DOMMETA[selectedNode.d]?.c || selectedNode.color,
                          border: `1px solid ${DOMMETA[selectedNode.d]?.c || selectedNode.color}30`,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: DOMMETA[selectedNode.d]?.c || selectedNode.color }}
                        />
                        <span>{DOMMETA[selectedNode.d]?.n || selectedNode.group_name}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedNodeId(null)}
                      className="text-muted hover:text-ink shrink-0 p-1 rounded-lg hover:bg-surface2 transition"
                      title="Close panel"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Definition */}
                  <div className="mt-3.5 text-xs leading-relaxed text-ink bg-surface2/50 border border-line rounded-xl p-3">
                    {selectedNode.def}
                  </div>

                  {/* Direct Workflow Launch Button */}
                  {selectedNode.d !== 'spine' && DOMAIN_SLUGS[selectedNode.d] && (() => {
                    const targetSlug = DOMAIN_SLUGS[selectedNode.d]
                    const activeModel = searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem(`afx_active_model_${targetSlug}`)
                    const activeWf = sessionStorage.getItem(`afx_active_wf_${targetSlug}`) || null
                    const isExplicitFresh = searchParams.get('fresh') === '1' && !activeModel
                    let targetUrl = `/finance/${targetSlug}`
                    if (activeModel) {
                      const params = new URLSearchParams()
                      params.set('model', activeModel)
                      if (activeWf) params.set('wf', activeWf)
                      targetUrl += `?${params.toString()}`
                    } else if (isExplicitFresh) {
                      targetUrl += '?fresh=1'
                    }

                    return (
                      <div className="mt-3.5">
                        <Link
                          to={targetUrl}
                          className="btn-primary btn-sm w-full flex items-center justify-center gap-2 text-xs font-semibold shadow-sm py-2"
                        >
                          <span>
                            {getDomainProgress(selectedNode.d)
                              ? `Continue ${DOMMETA[selectedNode.d]?.code} Workflow`
                              : `Open ${DOMMETA[selectedNode.d]?.code} Knowledge Graph`}
                          </span>
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                    )
                  })()}

                  {/* Governed Attributes */}
                  {selectedNode.a && selectedNode.a.length > 0 && (
                    <div className="mt-4">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2 flex items-center justify-between">
                        <span>Governed Attributes</span>
                        <span className="font-mono text-[10px] text-brand">{selectedNode.a.length} fields</span>
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedNode.a.map((attr, i) => (
                          <span
                            key={i}
                            className="font-mono text-[11px] bg-surface2 border border-line rounded-lg px-2 py-0.5 text-ink leading-tight shadow-2xs"
                          >
                            {attr}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Semantic Relationships */}
                  {nodeRelationships.all.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-line">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">
                        Semantic Relationships ({nodeRelationships.all.length})
                      </h3>
                      <ul className="space-y-1.5 text-xs text-muted">
                        {nodeRelationships.all.map((rel, i) => (
                          <li
                            key={i}
                            className="rounded-lg p-2 bg-surface2/50 border border-line leading-relaxed flex flex-wrap items-center gap-1.5"
                          >
                            {rel.dir === 'out' ? (
                              <>
                                <b className="text-ink font-semibold">{selectedNode.n}</b>
                                <span className="text-[11px] font-semibold text-brand bg-brand/10 px-1.5 py-0.2 rounded border border-brand/20">
                                  {rel.label}
                                </span>
                                <span className="text-muted">──▶</span>
                                <button
                                  onClick={() => handleSelectNode(rel.otherId)}
                                  className="text-brand hover:underline font-semibold"
                                >
                                  {rel.otherName}
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleSelectNode(rel.otherId)}
                                  className="text-brand hover:underline font-semibold"
                                >
                                  {rel.otherName}
                                </button>
                                <span className="text-[11px] font-semibold text-brand bg-brand/10 px-1.5 py-0.2 rounded border border-brand/20">
                                  {rel.label}
                                </span>
                                <span className="text-muted">──▶</span>
                                <b className="text-ink font-semibold">{selectedNode.n}</b>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Conformed Joins */}
                  {nodeRelationships.joins.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-line">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted mb-2">
                        Conformed Joins ({nodeRelationships.joins.length})
                      </h3>
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {nodeRelationships.joins.map((jn) => (
                          <button
                            key={jn.id}
                            onClick={() => handleSelectNode(jn.id)}
                            className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-brand hover:border-brand hover:bg-brand/5 transition shadow-2xs"
                          >
                            {jn.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Evidence & Corpus Citations */}
                  {selectedNode.ev && (
                    <div className="mt-4 pt-3 border-t border-line">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted mb-1.5">
                        Corpus Evidence &amp; Governance
                      </h3>
                      <p className="text-[11.5px] italic text-muted leading-relaxed bg-surface2/40 p-2.5 rounded-xl border border-line">
                        “{selectedNode.ev}”
                      </p>
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>

          {/* =========================================================================
          END-TO-END OPERATIONAL CYCLES (BOTTOM SECTION)
         ========================================================================= */}
          {activeFlows.length > 0 && (
            <details className="cv-auto-section mt-5 rounded-2xl border border-line bg-surface shadow-card overflow-hidden group" open>
              <summary className="cursor-pointer px-5 py-4 text-sm sm:text-base font-bold text-ink flex items-center justify-between select-none hover:bg-surface2 transition">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-6 w-6 place-items-center rounded-md bg-brand/10 text-brand text-xs font-bold transition-transform group-open:rotate-90">
                    ▸
                  </span>
                  <span className="text-brand">End-to-End Operational Cycles</span>
                  <span className="text-xs text-muted font-normal hidden sm:inline">
                    — Click any cycle to trace and animate its path across the graph
                  </span>
                </div>
                {activeFlowIdx >= 0 && (
                  <button
                    onClick={(e) => {
                      e.preventDefault()
                      setActiveFlowIdx(-1)
                    }}
                    className="text-xs text-muted hover:text-bad font-medium px-2.5 py-1 rounded-lg border border-line bg-surface hover:bg-bad/5 transition"
                  >
                    Clear active trace
                  </button>
                )}
              </summary>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 p-5 pt-3 border-t border-line bg-surface2/30">
                {activeFlows.map((f, i) => {
                  const isActive = activeFlowIdx === i
                  const isLast = i === activeFlows.length - 1

                  // Dynamic arrow color: Pure black in light theme, pure white in dark theme, brand when active
                  const arrowColor = isActive
                    ? (isDark ? '#818CF8' : '#4F46E5')
                    : (isDark ? '#FFFFFF' : '#000000')

                  // Serpentine snake placement on desktop XL:
                  // Row 1 (left to right): Col 1, Col 2, Col 3, Col 4
                  // Row 2 (right to left): Col 4, Col 3, Col 2
                  const SNAKE_GRID_XL = [
                    'xl:col-start-1 xl:row-start-1',
                    'xl:col-start-2 xl:row-start-1',
                    'xl:col-start-3 xl:row-start-1',
                    'xl:col-start-4 xl:row-start-1',
                    'xl:col-start-4 xl:row-start-2',
                    'xl:col-start-3 xl:row-start-2',
                    'xl:col-start-2 xl:row-start-2',
                  ]

                  // Serpentine snake placement on tablet MD:
                  const SNAKE_GRID_MD = [
                    'md:col-start-1 md:row-start-1',
                    'md:col-start-2 md:row-start-1',
                    'md:col-start-2 md:row-start-2',
                    'md:col-start-1 md:row-start-2',
                    'md:col-start-1 md:row-start-3',
                    'md:col-start-2 md:row-start-3',
                    'md:col-start-2 md:row-start-4',
                  ]

                  return (
                    <div key={f.key || f.t || i} className={`relative flex flex-col ${SNAKE_GRID_XL[i] || ''} ${SNAKE_GRID_MD[i] || ''}`}>
                      <div
                        onClick={() => handleFlowToggle(i)}
                        className={`rounded-2xl border p-4 transition-all duration-200 cursor-pointer flex flex-col justify-between h-[178px] ${isActive
                          ? 'border-brand ring-2 ring-brand/30 bg-surface shadow-md scale-[1.01]'
                          : 'border-line bg-surface hover:border-brand/60 hover:shadow-sm'
                          }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <b className={`text-xs font-bold truncate pr-2 ${isActive ? 'text-brand' : 'text-ink'}`} title={f.t || f.title}>
                              {f.t || f.title}
                            </b>
                            {isActive ? (
                              <span className="text-[10px] uppercase font-bold text-brand bg-brand/10 px-2 py-0.5 rounded-full border border-brand/20 shrink-0">
                                Tracing
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted font-mono shrink-0">
                                {(f.ids || f.steps || []).length} steps
                              </span>
                            )}
                          </div>
                          <p
                            className="font-mono text-[10.5px] text-muted leading-relaxed break-words line-clamp-4 h-[4.25rem] overflow-hidden"
                            style={{
                              display: '-webkit-box',
                              WebkitLineClamp: 4,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                            }}
                            title={f.x || f.narrative}
                          >
                            {f.x || f.narrative}
                          </p>
                        </div>

                        {/* <div className="mt-3 pt-2.5 border-t border-line/60 flex items-center justify-between text-[11px] shrink-0">
                          <span className={isActive ? 'font-semibold text-brand' : 'text-muted'}>
                            {isActive ? 'Click to deactivate' : 'Click to trace path'}
                          </span>
                          <ChevronRight size={13} className={isActive ? 'text-brand' : 'text-muted'} />
                        </div> */}
                      </div>

                      {/* Arrow connecting to the next card in serpentine flow */}
                      {!isLast && (
                        <>
                          {/* Desktop XL: 0->1->2->3 (right), 3->4 (down), 4->5->6 (left) */}
                          <div className="hidden xl:flex">
                            {(i === 0 || i === 1 || i === 2) && (
                              <div className="absolute left-full top-1/2 -translate-y-1/2 w-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="18" height="12" viewBox="0 0 18 12" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M1 6H15M10.5 1.5L15 6L10.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                            {i === 3 && (
                              <div className="absolute top-full left-1/2 -translate-x-1/2 h-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="12" height="18" viewBox="0 0 12 18" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M6 1V15M1.5 10.5L6 15L10.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                            {(i === 4 || i === 5) && (
                              <div className="absolute -left-5 top-1/2 -translate-y-1/2 w-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="18" height="12" viewBox="0 0 18 12" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M17 6H3M7.5 1.5L3 6L7.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                          </div>

                          {/* Tablet MD: 0->1 (right), 1->2 (down), 2->3 (left), 3->4 (down), 4->5 (right), 5->6 (down) */}
                          <div className="hidden md:flex xl:hidden">
                            {(i === 0 || i === 4) && (
                              <div className="absolute left-full top-1/2 -translate-y-1/2 w-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="18" height="12" viewBox="0 0 18 12" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M1 6H15M10.5 1.5L15 6L10.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                            {(i === 1 || i === 3 || i === 5) && (
                              <div className="absolute top-full left-1/2 -translate-x-1/2 h-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="12" height="18" viewBox="0 0 12 18" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M6 1V15M1.5 10.5L6 15L10.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                            {i === 2 && (
                              <div className="absolute -left-5 top-1/2 -translate-y-1/2 w-5 z-10 flex items-center justify-center pointer-events-none">
                                <svg width="18" height="12" viewBox="0 0 18 12" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                                  <path d="M17 6H3M7.5 1.5L3 6L7.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </div>
                            )}
                          </div>

                          {/* Mobile (1 column): all down */}
                          <div className="flex md:hidden absolute top-full left-1/2 -translate-x-1/2 h-5 z-10 items-center justify-center pointer-events-none">
                            <svg width="12" height="18" viewBox="0 0 12 18" fill="none" className={`transition-colors duration-200 ${isActive ? 'text-brand' : 'text-black dark:text-white'}`}>
                              <path d="M6 1V15M1.5 10.5L6 15L10.5 10.5" stroke={arrowColor} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            </details>
          )}
        </>
      )}

      {/* =========================================================================
          REFERENCE CANON MODAL
         ========================================================================= */}
      {canonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl border border-line bg-surface p-6 sm:p-7 shadow-2xl">
            <button
              onClick={() => setCanonModalOpen(false)}
              className="absolute right-5 top-5 text-muted hover:text-ink p-1 rounded-lg hover:bg-surface2"
            >
              <X size={20} />
            </button>
            <div className="flex items-center gap-2.5 text-brand font-bold text-lg mb-2">
              <FileText size={22} />
              <h2>Finance Industry Reference Canon — ONTOLOGY.md</h2>
            </div>
            <p className="text-xs text-muted mb-5 leading-relaxed">
              The Finance Knowledge Graph platform is built on Domain-07 of the Finance Industry Canon v1.1. It models the core financial functions, dimensions, formulas, and governance structures required for enterprise financial intelligence.
            </p>

            <div className="space-y-3.5 text-xs leading-relaxed text-ink">
              <div className="rounded-2xl border border-line p-4 bg-surface2/60">
                <b className="text-brand text-sm flex items-center gap-1.5">
                  <Database size={15} />
                  <span>The Finance Master-Data Spine</span>
                </b>
                <p className="text-muted mt-1.5">
                  The central conformed dimensions that every financial entity keys on: Chart of Accounts intelligence, legal and organizational nodes, fiscal calendars, multi-currency FX variants, customer channels, product hierarchies, and metric dictionaries.
                </p>
              </div>

              <div className="rounded-2xl border border-line p-4 bg-surface2/60">
                <b className="text-brand text-sm flex items-center gap-1.5">
                  <Layers size={15} />
                  <span>Eight Specialized Sub-Domains</span>
                </b>
                <p className="text-muted mt-1.5">
                  Covering Planning &amp; Budgeting (F1), Management Reporting &amp; Gross-to-Net (F2), Costing &amp; Profitability (F3), Working Capital &amp; Treasury (F4), Consolidation &amp; Close (F5), Statement Analysis &amp; Valuation (F6), Risk &amp; Controls (F7), and EPM Platforms (F8).
                </p>
              </div>

              <div className="rounded-2xl border border-line p-4 bg-surface2/60">
                <b className="text-brand text-sm flex items-center gap-1.5">
                  <Workflow size={15} />
                  <span>Structured 6-Step Implementation Lifecycle</span>
                </b>
                <p className="text-muted mt-1.5">
                  Each sub-domain progresses from a read-only industry template to an interactive nuance refinement, finalization, and multi-format telemetry data ingestion.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setCanonModalOpen(false)}
                className="btn-primary btn-sm px-5 py-2 font-semibold"
              >
                Close &amp; Return to Graph
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
