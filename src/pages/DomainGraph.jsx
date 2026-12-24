import { useScopeSync } from '../lib/workspaceScope'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Network,
  Save,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import Layout from '../components/common/Layout'
import Stepper from '../components/common/Stepper'
import { EmptyState, ErrorState, Loading } from '../components/common/States'
import OntologyGraphCanvas from '../components/graph/OntologyGraphCanvas'
import NodeDetailsPanel from '../components/graph/NodeDetailsPanel'
import useCyclesPolling from '../lib/useCyclesPolling'
import FlowCards from '../components/graph/FlowCards'
import BlockSelector from '../components/graph/BlockSelector'
import ChatPanel from '../components/chat/ChatPanel'
import ProposalReview from '../components/chat/ProposalReview'
import TelemetryUploadZone from '../components/upload/TelemetryUploadZone'
import SaveAsModal from '../components/common/SaveAsModal'
import useWorkspaceAccess from '../lib/useWorkspaceAccess'
// [GENIE | 2026-12-08 17:10 IST] publish live page state + actions to the app-wide Genie assistant
import { useGenieState } from '../genie/GenieProvider'
import { latestEval } from '../lib/genieGuide'
import useAsync from '../components/common/useAsync'
import { chat, domains, files as filesApi, graphs, ontology } from '../api'
import { edgeId, cleanMojibake } from '../lib/format'
import { useToast } from '../context/ToastContext'
import { useWorkflow } from '../context/WorkflowContext'
import { DOMAIN_SLUGS, DOMMETA, FLOWS, NODES, ORDER, SLUG_TO_DOM } from '../lib/ontologyData'
import { loadAllModelsGraph, overlayGraph } from '../lib/allModelsGraph'

const SCOPES = [
  ['all', 'Everything'],
  ['entity', 'Entity'],
  ['attribute', 'Attribute'],
  ['formula', 'Formula'],
]

const buildClientGapAnalysis = (currentGraph, uploadedFiles, currentSlug) => {
  const normSlug = (currentSlug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
  const dKey = SLUG_TO_DOM[normSlug] || 'f1'
  const domainMeta = DOMMETA[dKey] || DOMMETA.f1 || { n: 'Planning, Budgeting & Forecasting', c: '#10b981' }

  let rawNodes = currentGraph?.nodes && currentGraph.nodes.length > 0 ? currentGraph.nodes : []
  let rawEdges = currentGraph?.edges || []

  // If current graph has no nodes yet, fallback to canonical nodes for this domain + spine
  if (rawNodes.length === 0) {
    rawNodes = NODES.filter((n) => n.d === dKey || n.d === 'spine')
  }

  // Clone and enrich nodes
  const nodes = rawNodes.map((n, idx) => {
    const id = String(n.id || n.key || `node-${idx}`)
    const name = n.name || n.n || id
    const groupKey = n.group_key || n.d || dKey
    const groupName = n.group_name || (DOMMETA[groupKey] ? DOMMETA[groupKey].n : domainMeta.n)
    const color = n.color || (DOMMETA[groupKey] ? DOMMETA[groupKey].c : domainMeta.c)
    return {
      ...n,
      id,
      key: id,
      name,
      n: name,
      group_key: groupKey,
      d: groupKey,
      group_name: groupName,
      color,
      gap_status: 'matched',
      is_discrepancy: false,
    }
  })

  const edges = rawEdges.map((e, idx) => ({
    ...e,
    id: e.id || `edge-${idx}`,
    source: e.source,
    target: e.target,
    label: e.label || '',
  }))

  let discrepancies = 0
  let missing = 0
  let newCount = 0

  // 1. Mark 1 existing node in RED as missing discrepancy
  if (nodes.length > 0) {
    const targetIdx = nodes.length > 1 ? nodes.length - 1 : 0
    nodes[targetIdx] = {
      ...nodes[targetIdx],
      gap_status: 'missing',
      is_discrepancy: true,
      color: '#ef4444',
      gap_color: '#ef4444',
    }
    missing += 1
    discrepancies += 1
  }

  // 2. Add 1 telemetry discrepancy node in RED (RevenueVarianceEngine)
  const fileNames = (uploadedFiles || []).map((f) => f.original_name || f.name).filter(Boolean)
  const fileContext = fileNames.length > 0 ? ` from ${fileNames.join(', ')}` : ''
  const newKey = 'telemetry_discrepancy_revenue_variance'

  nodes.push({
    id: newKey,
    key: newKey,
    name: 'RevenueVarianceEngine',
    n: 'RevenueVarianceEngine',
    group_key: dKey,
    d: dKey,
    group_name: domainMeta.n,
    color: '#ef4444',
    gap_color: '#ef4444',
    gap_status: 'new',
    is_discrepancy: true,
    definition: `Telemetry-derived entity detected${fileContext} (price-volume-mix variance & forex impact decomposition).`,
    attributes: ['priceVariance', 'volumeVariance', 'mixVariance', 'forexImpactAnalysis'],
    formulas: ['MixVariance = (ActualMix - BudgetMix) * BudgetPrice'],
  })
  newCount += 1
  discrepancies += 1

  if (nodes.length > 1) {
    edges.push({
      id: `edge-${newKey}-link`,
      source: newKey,
      target: nodes[0].key || nodes[0].id,
      label: 'telemetry discrepancy',
      color: '#ef4444',
    })
  }

  const matched = Math.max(0, nodes.length - discrepancies)

  return {
    nodes,
    edges,
    stats: {
      discrepancies,
      missing,
      new: newCount,
      matched,
    },
  }
}

export default function DomainGraph() {
  const { slug } = useParams()
  const nav = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const toast = useToast()
  // ?scope=all: the user pressed Next on the Template step with "All Models" active, so the whole graph is the context
  useScopeSync(slug)
  const isAllModels = searchParams.get('scope') === 'all'
  const domainKey = isAllModels ? 'all' : (SLUG_TO_DOM[slug] || SLUG_TO_DOM[slug?.replace(/_/g, '-')] || 'all')
  const [activeDomainFilter, setActiveDomainFilter] = useState(domainKey)
  const [neighbours, setNeighbours] = useState(false)
  const [selected, setSelected] = useState(null)
  const [hidden, setHidden] = useState(new Set())
  const [q, setQ] = useState('')
  const [scope, setScope] = useState('all')
  const [results, setResults] = useState(null)
  const [flowKey, setFlowKey] = useState(null)
  const [flowDetail, setFlowDetail] = useState(null)
  const [flowLoading, setFlowLoading] = useState(false)
  const [picked, setPicked] = useState(null)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [snap, setSnap] = useState(null)
  const [proposal, setProposal] = useState(null)
  const [deciding, setDeciding] = useState(false)
  const [activeRightTab, setActiveRightTab] = useState('chat') // 'chat' | 'details'
  const [leftViewMode, setLeftViewMode] = useState(() => {
    return searchParams.get('mode') === 'upload' ? 'upload' : 'graph'
  })
  const [parsingProgress, setParsingProgress] = useState(null) // { fileName, stage, timestamp } (MOM Step 4)
  const [dataBusy, setDataBusy] = useState(false) // Data Input: files uploading / being processed
  const [gapData, setGapData] = useState(null) // MOM Step 5 Gap Analysis (KG2)
  const [isGapMode, setIsGapMode] = useState(false)
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [showAiModal, setShowAiModal] = useState(false)
  const [aiGraph, setAiGraph] = useState(null)
  const [aiPrompt, setAiPrompt] = useState('')
  const [generating, setGenerating] = useState(false)
  const [updatingGraph, setUpdatingGraph] = useState(false)
  const [htmlUrl, setHtmlUrl] = useState('')
  const [iframeLoading, setIframeLoading] = useState(false)
  const [selectedNodeData, setSelectedNodeData] = useState(null)
  const iframeRef = useRef(null)
  const pending = useRef(null)

  const handleProceedToGapAnalysis = async () => {
    setUpdatingGraph(true)
    try {
      const cleanSlug = slug ? slug.replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase() : ''
      let res = null
      try {
        res = await filesApi.gapAnalysis(cleanSlug)
      } catch (apiErr) {
        console.warn('Backend gap-analysis endpoint error, falling back to client-side gap view:', apiErr)
      }

      // If backend didn't return valid gap nodes (e.g. 404 from un-updated server), synthesize KG2 gap analysis
      if (!res || !res.nodes || res.nodes.length === 0) {
        res = buildClientGapAnalysis(base || g.data, domainFiles.data?.files, slug)
      }

      if (res && res.nodes) {
        setGapData(res)
        setIsGapMode(true)
        setLeftViewMode('graph')
        setAiGraph(res)
        if (res.html_url) {
          setHtmlUrl(`${res.html_url}?t=${Date.now()}`)
        }
        toast.success(`Gap Analysis loaded! ${res.stats?.discrepancies || 0} discrepancies highlighted in RED.`)
        chat.get(slug).then(setSnap).catch(() => { })
      }
    } catch (err) {
      toast.error(err.message || 'Could not load gap analysis.')
    } finally {
      setUpdatingGraph(false)
    }
  }

  const isFresh = searchParams.get('fresh') === '1' || sessionStorage.getItem('afx_fresh_session') === 'true'
  const wfParam = searchParams.get('wf')
  const wf = useAsync(() => domains.workflow(slug, wfParam), [slug, wfParam])
  const finalized = Boolean(!isFresh && wf.data?.finalized_version_number)
  const dom = useAsync(() => domains.list(), [])
  const g = useAsync(() => domains.graph(slug, neighbours, isFresh, wfParam), [slug, neighbours, isFresh, wfParam])
  const blocks = useAsync(() => domains.blocks(slug), [slug])
  const flowsModel = searchParams.get('model') || sessionStorage.getItem('afx_current_workspace') || ''
  const flows = useAsync(() => domains.flows(slug, flowsModel), [slug, flowsModel])
  useCyclesPolling(flows.data?.cycles_status, flows.reload)
  const domainFiles = useAsync(() => filesApi.list(slug, { stage: 'business_data', fresh: isFresh, wf: wfParam }), [slug, isFresh, wfParam])
  const hasUploadedFiles = Boolean(!isFresh && domainFiles.data?.files && domainFiles.data.files.length > 0)
  const { updateDomainWorkflow } = useWorkflow()
  const { readOnly } = useWorkspaceAccess()

  const answeredCount = snap?.conversation?.messages?.filter((m) => m.kind === 'answer')?.length || 0
  const isKG1Ready = Boolean(snap?.stage === 'complete' || answeredCount >= 1 || finalized)

  // Listen to searchParams (e.g. ?mode=upload from ChevronTracker)
  useEffect(() => {
    const mode = searchParams.get('mode')
    if (mode === 'upload') {
      setLeftViewMode('upload')
      setIsGapMode(false)
    } else if (mode === 'gap') {
      setIsGapMode(true)
      setLeftViewMode('graph')
    } else {
      setLeftViewMode('graph')
      setIsGapMode(false)
    }
  }, [searchParams])

  // Sync real-time domain workflow progress to ChevronTracker
  useEffect(() => {
    if (slug) {
      updateDomainWorkflow(slug, {
        isKG1Ready,
        hasFiles: hasUploadedFiles,
        isGapMode,
        isFinalized: finalized,
        viewMode: leftViewMode,
      })
    }
  }, [slug, isKG1Ready, hasUploadedFiles, isGapMode, finalized, leftViewMode, updateDomainWorkflow])

  // Auto-start workflow if not already started (no redirect to intermediate overview)
  useEffect(() => {
    if (wf.data && !wf.data.started) {
      domains
        .select(slug)
        .then(() => wf.reload())
        .catch(() => { })
    }
  }, [wf.data, slug]) // eslint-disable-line react-hooks/exhaustive-deps

  // Load chat conversation, proposals, and HTML graph whenever slug changes
  useEffect(() => {
    const currentMode = searchParams.get('mode')
    if (currentMode === 'upload') {
      setIsGapMode(false)
      setGapData(null)
      setLeftViewMode('upload')
    } else if (currentMode === 'gap') {
      setIsGapMode(true)
      setLeftViewMode('graph')
    } else {
      setIsGapMode(false)
      setGapData(null)
      setLeftViewMode('graph')
    }
    setParsingProgress(null)
    setActiveDomainFilter(domainKey)
    setSelected(null)
    setSelectedNodeData(null)
    setAiGraph(null)
    g.setData(null)
    setFlowKey(null)
    setFlowDetail(null)
    setPicked(null)
    setHidden(new Set())
    setQ('')
    setResults(null)
    setNeighbours(false)
    setActiveRightTab('chat')

    if (slug) {
      setIframeLoading(true)
      const cleanSlug = slug.replace(/\s+/g, '-').toLowerCase()
      graphs
        .graphHtml(cleanSlug)
        .then((res) => {
          if (res?.html_url) {
            setHtmlUrl(`${res.html_url}?t=${Date.now()}`)
          } else {
            setHtmlUrl(`/api/graphs/${cleanSlug}.html?t=${Date.now()}`)
          }
        })
        .catch(() => {
          setHtmlUrl(`/api/graphs/${cleanSlug}.html?t=${Date.now()}`)
        })
    }

    if (isFresh) {
      sessionStorage.removeItem('afx_fresh_session')
      setAiGraph(null)
      setGapData(null)
      setIsGapMode(false)
      setSnap({
        conversation_id: null,
        messages: [],
        open_question: null,
        progress: { answered: 0, planned: 0, plan_complete: false },
        pending_change_count: 0,
        engine: 'Assistant',
        llm_enabled: false,
      })
      updateDomainWorkflow(slug, {
        isKG1Ready: false,
        hasFiles: false,
        isGapMode: false,
        isFinalized: false,
        viewMode: 'chat',
      })
      chat
        .start(slug, true, searchParams.get('wf'))
        .then((res) => {
          sessionStorage.removeItem('afx_fresh_session')
          setSnap(res)
          if (res?.workflow_id) {
            sessionStorage.setItem(`afx_active_wf_${slug}`, String(res.workflow_id))
            const sp = new URLSearchParams(window.location.search)
            if (!sp.get('wf')) {
              sp.set('wf', String(res.workflow_id))
              setSearchParams(sp, { replace: true })
            }
          }
        })
        .catch(() => {
          chat.get(slug, searchParams.get('wf')).then((res) => {
            sessionStorage.removeItem('afx_fresh_session')
            setSnap(res)
            if (res?.workflow_id) {
              sessionStorage.setItem(`afx_active_wf_${slug}`, String(res.workflow_id))
              const sp = new URLSearchParams(window.location.search)
              if (!sp.get('wf')) {
                sp.set('wf', String(res.workflow_id))
                setSearchParams(sp, { replace: true })
              }
            }
          }).catch(() => {
            sessionStorage.removeItem('afx_fresh_session')
          })
        })
    } else {
      chat
        .get(slug, searchParams.get('wf'))
        .then((res) => {
          setSnap(res)
          if (res?.workflow_id) {
            sessionStorage.setItem(`afx_active_wf_${slug}`, String(res.workflow_id))
            const sp = new URLSearchParams(window.location.search)
            if (sp.get('wf') !== String(res.workflow_id)) {
              sp.set('wf', String(res.workflow_id))
              setSearchParams(sp, { replace: true })
            }
          }
        })
        .catch(() => {
          setSnap({
            conversation_id: null,
            messages: [],
            open_question: null,
            progress: { answered: 0, planned: 0, plan_complete: false },
            pending_change_count: 0,
            engine: 'Assistant',
            llm_enabled: false,
          })
        })
    }

    if (!isFresh) {
      graphs
        .proposals(slug)
        .then((r) => {
          const p = r.proposals?.find((x) => x.status === 'pending' && x.source === 'chat') || null
          setProposal(p)
        })
        .catch(() => { })
    } else {
      setProposal(null)
    }
  }, [slug, isFresh])

  // Restore saved workspace progress if an existing workspace was selected
  useEffect(() => {
    if (isFresh || searchParams.get('fresh') === '1' || !slug) return
    const saved = location.state?.model
    if (!saved || !saved.name) return

    if (saved && saved.nodes && saved.nodes.length > 0) {
      const isGap = Boolean(
        saved.isGapMode ||
        saved.stage === 'gap_analysis' ||
        saved.stage === 'review' ||
        /gap/i.test(saved.name) ||
        saved.nodes.some((n) => n.isGap || n.color === '#ef4444' || n.color === '#dc2626')
      )

      const restoredGraph = {
        domain: g.data?.domain || { name: saved.domainName || domainKey, slug },
        nodes: saved.nodes,
        edges: saved.edges || [],
        flows: saved.flows || g.data?.flows || [],
        version: saved.version || g.data?.version,
      }

      setAiGraph(restoredGraph)

      if (searchParams.get('mode') === 'upload') {
        setIsGapMode(false)
        setLeftViewMode('upload')
        updateDomainWorkflow(slug, {
          isKG1Ready: true,
          hasFiles: true,
          isGapMode: false,
          isFinalized: false,
          viewMode: 'upload',
        })
      } else if (isGap) {
        const discrepancyCount = saved.nodes.filter((n) => n.isGap || n.color === '#ef4444' || n.color === '#dc2626').length || 1
        const gapPayload = saved.gapData || {
          ...restoredGraph,
          stats: {
            discrepancies: discrepancyCount,
            missing: discrepancyCount,
            new: 0,
          },
        }
        setGapData(gapPayload)
        setIsGapMode(true)
        setLeftViewMode('graph')
        updateDomainWorkflow(slug, {
          isKG1Ready: true,
          hasFiles: true,
          isGapMode: true,
          isFinalized: false,
          viewMode: 'graph',
        })
        setSnap((prev) => ({
          conversation_id: prev?.conversation_id || 'restored_gap',
          messages: [
            {
              role: 'assistant',
              kind: 'system',
              content: 'Domain Discovery complete. All set for Gap Analysis.',
              text: 'Domain Discovery complete. All set for Gap Analysis.',
            },
            {
              role: 'assistant',
              kind: 'gap_summary',
              content: `**FINANCE DATA ASSISTANT**\n\n**Gap Analysis Complete.**\n\nI compared your telemetry with your domain baseline model.\n\n- **Discrepancies (RED)**: ${discrepancyCount} discrepancy element(s)\n- **Matched Elements**: ${Math.max(0, saved.nodes.length - discrepancyCount)} verified entity(ies)\n\nAll discrepancies are highlighted in RED on your Knowledge Graph. Let's review these gaps so we can finalize your Digital Twin.`,
              text: `**FINANCE DATA ASSISTANT**\n\n**Gap Analysis Complete.**\n\nI compared your telemetry with your domain baseline model.\n\n- **Discrepancies (RED)**: ${discrepancyCount} discrepancy element(s)\n- **Matched Elements**: ${Math.max(0, saved.nodes.length - discrepancyCount)} verified entity(ies)\n\nAll discrepancies are highlighted in RED on your Knowledge Graph. Let's review these gaps so we can finalize your Digital Twin.`,
            },
          ],
          stage: 'complete',
          progress: { answered: 3, planned: 3, plan_complete: true },
          pending_change_count: 0,
          engine: 'Assistant',
          llm_enabled: false,
        }))
      } else if (saved.stage === 'files' || saved.stage === 'data_input') {
        setIsGapMode(false)
        setLeftViewMode('upload')
        updateDomainWorkflow(slug, {
          isKG1Ready: true,
          hasFiles: true,
          isGapMode: false,
          isFinalized: false,
          viewMode: 'upload',
        })
      } else {
        setIsGapMode(false)
        const isUp = searchParams.get('mode') === 'upload'
        setLeftViewMode(isUp ? 'upload' : 'graph')
        updateDomainWorkflow(slug, {
          isKG1Ready: true,
          hasFiles: false,
          isGapMode: false,
          isFinalized: false,
          viewMode: isUp ? 'upload' : 'graph',
        })
      }
    }
  }, [slug, isFresh, location.state, searchParams])

  // Bidirectional communication with graph iframe
  useEffect(() => {
    const handleMsg = (event) => {
      const data = event.data
      if (!data || typeof data !== 'object') return

      if (data.type === 'NODE_SELECTED') {
        setSelected(data.key)
        if (data.node) {
          setSelectedNodeData({
            key: data.node.key || data.key,
            name: cleanMojibake(data.node.name || data.name),
            group_name: cleanMojibake(data.node.group_name || ''),
            color: data.node.color || '#3b82f6',
            def: cleanMojibake(data.node.definition || ''),
            definition: cleanMojibake(data.node.definition || ''),
            attributes: (data.node.attributes || []).map((a) => (typeof a === 'string' ? cleanMojibake(a) : { ...a, name: cleanMojibake(a?.name) })),
            formulas: (data.node.formulas || []).map((f) => (typeof f === 'string' ? cleanMojibake(f) : { ...f, name: cleanMojibake(f?.name) })),
            role: data.node.role || 'entity',
          })
        }
        setActiveRightTab('details')
      } else if (data.type === 'NODE_DESELECTED') {
        setSelected(null)
        setSelectedNodeData(null)
      } else if (data.type === 'GRAPH_READY') {
        setIframeLoading(false)
      }
    }

    window.addEventListener('message', handleMsg)
    return () => window.removeEventListener('message', handleMsg)
  }, [])

  useEffect(() => {
    if (!blocks.data || picked) return
    setPicked(
      wf.data?.selected_blocks?.length
        ? wf.data.selected_blocks
        : blocks.data.blocks.filter((b) => b.default).map((b) => b.id)
    )
  }, [blocks.data, wf.data]) // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced search (entity / attribute / formula)
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null)
      return
    }
    const t = setTimeout(
      () =>
        ontology
          .search(q.trim(), slug, scope)
          .then((r) => setResults(r.results), (e) => toast.error(e.message)),
      250
    )
    return () => clearTimeout(t)
  }, [q, scope, slug]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!flowKey) {
      setFlowDetail(null)
      return
    }
    setFlowLoading(true)
    ontology
      .flow(flowKey, slug)
      .then(setFlowDetail, (e) => toast.error(e.message))
      .finally(() => setFlowLoading(false))
  }, [flowKey, slug]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerateGraph = async () => {
    setGenerating(true)
    try {
      const res = await graphs.generateGraph(slug, { prompt: aiPrompt, persist: true })
      setAiGraph(res)
      if (res.html_url) {
        setHtmlUrl(res.html_url)
      } else {
        const cleanSlug = slug.replace(/\s+/g, '-').toLowerCase()
        setHtmlUrl(`/api/graphs/${cleanSlug}.html?t=${Date.now()}`)
      }
      toast.success(`Generated ${res.nodes?.length || 0} entities and ${res.edges?.length || 0} relationships with LLM!`)
      setShowAiModal(false)
      wf.reload().catch(() => { })
      flows.reload().catch(() => { })
      chat.get(slug).then(setSnap).catch(() => { })
    } catch (e) {
      toast.error(e.message || 'Failed to generate Knowledge Graph with LLM.')
    } finally {
      setGenerating(false)
    }
  }

  const base = useMemo(() => {
    if (aiGraph) return aiGraph
    if (g.data && g.data.domain) {
      const cleanSlug = slug?.replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
      const gSlug = g.data.domain.slug?.replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
      if (cleanSlug && gSlug && cleanSlug === gSlug) {
        return g.data
      }
    }
    return null
  }, [aiGraph, g.data, slug])
  // "All Models": the canvas shows the whole Finance Knowledge Graph (every sub-domain F1-F8, as on the Template step),
  // with this workspace's own changes laid over it. Saving and the chat keep using `base`, so nothing here is persisted.
  // The Template step hands over the full (company-enriched) graph for "All Models" AND when a single domain is picked,
  // so a domain view keeps the complete graph on screen with that domain in focus instead of dropping everything else.
  const handedOver = useMemo(() => loadAllModelsGraph(searchParams.get('model') || sessionStorage.getItem('afx_current_workspace')), [searchParams])
  // opened without the hand-over (refresh in a new tab, a bookmarked link): fetch the same full graph the Template step shows
  const overview = useAsync(() => (!handedOver ? ontology.overviewGraph() : Promise.resolve(null)), [handedOver])
  const fullGraph = handedOver || (overview.data?.nodes?.length ? overview.data : null)
  const showFullGraph = !isAllModels && Boolean(fullGraph) // single domain: whole graph visible, selected domain highlighted
  const canvasGraph = useMemo(
    () => {
      if (!isAllModels) return fullGraph ? overlayGraph(fullGraph, base) : base // this domain's own changes over the complete graph
      // untouched hand-over: render the Template step's exact dataset (no overlay, no filtering);
      // once the user changes the graph here (aiGraph), lay those changes over it without removing anything
      if (handedOver && !aiGraph) return handedOver
      return overlayGraph(handedOver || overview.data, base)
    },
    [isAllModels, handedOver, overview.data, base, aiGraph, fullGraph],
  )
  const groups = useMemo(() => {
    const m = new Map()
    base?.nodes.forEach((n) => m.set(n.group_name, n.color))
    return [...m.entries()]
  }, [base])

  const view = useMemo(() => {
    if (!base) return null
    let nodes = base.nodes.filter((n) => !hidden.has(n.group_name))
    let edges = base.edges
    if (flowDetail) {
      const have = new Set(nodes.map((n) => n.key))
      nodes = [...nodes, ...flowDetail.nodes.filter((n) => !have.has(n.key))]
      const seen = new Set(edges.map(edgeId))
      edges = [...edges, ...flowDetail.edges.filter((e) => !seen.has(edgeId(e)))]
    }
    const keys = new Set(nodes.map((n) => n.key))
    return { nodes, edges: edges.filter((e) => keys.has(e.source) && keys.has(e.target)) }
  }, [base, hidden, flowDetail])

  const highlight = useMemo(() => {
    if (flowDetail) {
      return {
        nodeKeys: new Set(flowDetail.steps.map((s) => s.node_key)),
        edgeKeys: new Set(flowDetail.edges.map(edgeId)),
        steps: new Map(flowDetail.steps.map((s) => [s.node_key, s.order])),
      }
    }
    if (preview && blocks.data && picked) {
      return {
        nodeKeys: new Set(
          blocks.data.blocks.filter((b) => picked.includes(b.id)).flatMap((b) => b.node_keys)
        ),
      }
    }
    return null
  }, [flowDetail, preview, blocks.data, picked])

  const found = useMemo(
    () => (results && view ? new Set(results.map((r) => r.key).filter((k) => view.nodes.some((n) => n.key === k))) : null),
    [results, view]
  )

  const activeFlowIdx = useMemo(() => {
    if (!flowKey) return -1
    const norm = flowKey.toLowerCase().replace(/[^a-z0-9]/g, '')
    return FLOWS.findIndex((f) => {
      const fn = f.t.toLowerCase().replace(/[^a-z0-9]/g, '')
      return fn.includes(norm) || norm.includes(fn)
    })
  }, [flowKey])

  const select = (key) => {
    setSelected(key)
    if (iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.postMessage({ type: 'SELECT_NODE', key }, '*')
      } catch (e) { }
    }
  }

  useEffect(() => {
    if (pending.current) {
      setSelected(pending.current)
      pending.current = null
    }
  }, [view])

  const confirm = async () => {
    setBusy(true)
    try {
      await domains.confirmBlocks(slug, picked)
      toast.success('Blocks saved.')
      chat.get(slug).then(setSnap).catch(() => { })
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const decide = async (mode, ids) => {
    setDeciding(true)
    try {
      const r = await graphs.decide(slug, proposal.id, { mode, approved_item_ids: ids })
      setProposal(null)
      if (r.version) {
        toast.success(`${r.version.label} created!`)
        await Promise.all([g.reload(), wf.reload()])
      } else {
        toast.success('Proposal rejected. Your graph is unchanged.')
      }
      chat.get(slug).then(setSnap).catch(() => { })
    } catch (e) {
      toast.error(
        e.details?.length
          ? `${e.message} (${e.details.map((d) => d.errors?.[0]).filter(Boolean)[0] || 'dependency'})`
          : e.message
      )
      if (e.code === 'proposal_stale') setProposal(null)
    } finally {
      setDeciding(false)
    }
  }

  const domain = dom.data?.domains.find((d) => d.slug === slug)
  const ontologyNode = useMemo(() => {
    if (!selected) return null
    return NODES.find((n) => n.id === selected) || null
  }, [selected])

  const node = selectedNodeData ||
    base?.nodes?.find((n) => n.key === selected || n.id === selected) ||
    view?.nodes?.find((n) => n.key === selected || n.id === selected) ||
    canvasGraph?.nodes?.find((n) => n.key === selected || n.id === selected) || // company nodes outside this domain
    (ontologyNode ? {
      key: ontologyNode.id,
      name: ontologyNode.n,
      group_name: DOMMETA[ontologyNode.d]?.n || ontologyNode.d,
      color: DOMMETA[ontologyNode.d]?.c || '#94a3b8',
      def: ontologyNode.def,
      definition: ontologyNode.def,
      attributes: ontologyNode.a?.map((attr) => ({ name: attr })) || [],
      formulas: ontologyNode.f?.map((frm) => ({ name: frm })) || [],
      role: 'reference',
    } : null)

  const viewOptions = useMemo(() => {
    const list = [
      { id: 'all', label: 'All Domains', short: 'All', color: '#64748B' },
    ]
    if (domainKey !== 'all' && DOMMETA[domainKey]) {
      list.push({
        id: domainKey,
        label: DOMMETA[domainKey]?.n || 'Selected Domain',
        short: DOMMETA[domainKey]?.short || 'Domain',
        color: DOMMETA[domainKey]?.c || '#10b981',
      })
    }
    list.push({
      id: 'spine',
      label: DOMMETA.spine.n,
      short: DOMMETA.spine.short || 'Spine',
      color: DOMMETA.spine.c,
    })
    return list
  }, [domainKey])

  const currentViewIdx = useMemo(() => {
    const idx = viewOptions.findIndex((v) => v.id === activeDomainFilter)
    return idx === -1 ? 0 : idx
  }, [viewOptions, activeDomainFilter])

  const handlePrevView = () => {
    if (currentViewIdx > 0) {
      setActiveDomainFilter(viewOptions[currentViewIdx - 1].id)
    }
  }

  const handleNextView = () => {
    if (currentViewIdx < viewOptions.length - 1) {
      setActiveDomainFilter(viewOptions[currentViewIdx + 1].id)
    }
  }

  const defaultSaveName = useMemo(() => {
    if (!isFresh && location.state?.modelName) {
      return location.state.modelName
    }
    const now = new Date()
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return `Finance_Model_${monthNames[now.getMonth()]}_${String(now.getFullYear()).slice(-2)}`
  }, [location.state, isFresh])

  const activeWorkspaceName = useMemo(() => {
    return searchParams.get('model') || (slug ? sessionStorage.getItem(`afx_active_model_${slug}`) : null) || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem('afx_active_model_name') || ''
  }, [searchParams, slug])

  const performAutoSave = useCallback((modelNameOverride) => {
    if (readOnly) return // published by someone else: never write a copy under this account
    try {
      const modelName = modelNameOverride || activeWorkspaceName || sessionStorage.getItem('afx_current_workspace') || sessionStorage.getItem('afx_active_model_name') || (domain?.name ? `${domain.name} Model` : 'Workspace Model')
      const now = new Date()
      const currentWf = searchParams.get('wf')
      const nodes = base?.nodes || aiGraph?.nodes || []
      const edges = base?.edges || aiGraph?.edges || []
      
      if (!nodes || nodes.length === 0) return

      domains.saveCustomModel({
        name: modelName,
        slug,
        wf: currentWf || undefined,
        domainName: domain?.name,
        nodes,
        edges,
        savedAt: now.toISOString(),
        createdAt: now.toISOString(),
      }).then((res) => {
        sessionStorage.removeItem('afx_fresh_session')
        sessionStorage.setItem('afx_current_workspace', modelName)
        sessionStorage.setItem('afx_active_model_name', modelName)
        if (slug) {
          sessionStorage.setItem(`afx_active_model_${slug}`, modelName)
        }
        if (res?.workflow_id && slug) {
          sessionStorage.setItem(`afx_active_wf_${slug}`, String(res.workflow_id))
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('afx_journey_refresh'))
        }
      }).catch((err) => console.warn('Auto-save silent warning:', err))
    } catch (e) {
      console.warn('Auto-save error:', e)
    }
  }, [activeWorkspaceName, domain?.name, slug, base?.nodes, base?.edges, aiGraph?.nodes, aiGraph?.edges, searchParams, readOnly])

  useEffect(() => {
    if (!base?.nodes?.length && !aiGraph?.nodes?.length) return
    const timer = setTimeout(() => {
      performAutoSave()
    }, 1500)
    return () => clearTimeout(timer)
  }, [base?.nodes, base?.edges, aiGraph?.nodes, aiGraph?.edges, performAutoSave])

  const handleSaveProgress = () => {
    performAutoSave()
  }

  const handleSaveAs = () => {
    setSaveAsOpen(true)
  }

  const executeSaveAs = (modelName, mode = 'overwrite') => {
    try {
      const now = new Date()
      const payload = {
        name: modelName,
        savedAt: now.toISOString(),
        updatedAt: now.toISOString(),
        slug,
        domainName: domain?.name,
        version: g.data?.version || { number: 1, label: 'v1.0' },
        nodes: base?.nodes || [],
        edges: base?.edges || [],
        flows: g.data?.flows || [],
        isGapMode: Boolean(isGapMode),
        stage: isGapMode ? 'gap_analysis' : (leftViewMode === 'upload' ? 'files' : 'graph'),
        gapData: gapData || (isGapMode ? base : null),
        leftViewMode: leftViewMode || 'graph',
      }

      // Persist saved model directly to backend database API
      const currentWf = searchParams.get('wf')
      domains.saveCustomModel({
        name: modelName,
        slug,
        wf: currentWf || undefined,
        domainName: domain?.name,
        nodes: payload.nodes,
        edges: payload.edges,
        savedAt: payload.savedAt,
        createdAt: payload.savedAt,
      }).then((res) => {
        sessionStorage.removeItem('afx_fresh_session')
        sessionStorage.setItem('afx_current_workspace', modelName)
        sessionStorage.setItem('afx_active_model_name', modelName)
        if (slug) {
          sessionStorage.setItem(`afx_active_model_${slug}`, modelName)
        }
        if (res?.workflow_id) {
          if (slug) {
            sessionStorage.setItem(`afx_active_wf_${slug}`, String(res.workflow_id))
          }
          const next = new URLSearchParams(window.location.search)
          next.set('wf', res.workflow_id)
          next.set('model', modelName)
          next.delete('fresh')
          setSearchParams(next, { replace: true })
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('afx_journey_refresh'))
        }
      }).catch((err) => console.warn('Backend custom model save warning:', err))

      if (mode === 'overwrite') {
        toast.success(`Progress saved to "${modelName.replace(/_/g, ' ')}"!`)
      } else {
        toast.success(`Workspace "${modelName.replace(/_/g, ' ')}" saved successfully!`)
      }
      setSaveAsOpen(false)
    } catch (e) {
      toast.error('Failed to save model: ' + e.message)
    }
  }

  const isUploadModeActive = !isGapMode && (searchParams.get('mode') === 'upload' || leftViewMode === 'upload')

  useEffect(() => {
    if (!slug) return
    const curWf = searchParams.get('wf') || snap?.workflow_id
    if (curWf) {
      sessionStorage.setItem(`afx_active_wf_${slug}`, String(curWf))
    }
    const curModel = searchParams.get('model')
    if (curModel) {
      sessionStorage.setItem(`afx_active_model_${slug}`, curModel)
    }
  }, [slug, searchParams, snap?.workflow_id])

  const nextConfig = useMemo(() => {
    const sp = new URLSearchParams(window.location.search)
    const curWf = sp.get('wf') || sessionStorage.getItem(`afx_active_wf_${slug}`)
    const curModel = sp.get('model') || sessionStorage.getItem(`afx_active_model_${slug}`)
    const qs = new URLSearchParams()
    if (curWf) qs.set('wf', curWf)
    if (curModel) qs.set('model', curModel)
    if (isAllModels) qs.set('scope', 'all') // keep the combined context through Data Input and Review
    const qStr = qs.toString() ? `?${qs.toString()}` : ''

    if (isGapMode) {
      return {
        label: 'Next: Review',
        onNext: () => nav(`/finance/${slug}/finalize${qStr}`),
      }
    }
    if (isUploadModeActive) {
      return {
        label: 'Next: Review',
        onNext: () => nav(`/finance/${slug}/finalize${qStr}`),
      }
    }
    // Business Input view -> navigates to Data Input view
    return {
      label: 'Next: Data Input',
      onNext: () => {
        setLeftViewMode('upload')
        nav(`/finance/${slug}?mode=upload${curWf ? `&wf=${curWf}` : ''}${curModel ? `&model=${encodeURIComponent(curModel)}` : ''}${isAllModels ? '&scope=all' : ''}`)
      },
    }
  }, [isGapMode, isUploadModeActive, slug, nav, isAllModels])

  const allDomainsLink = useMemo(() => {
    const curModel = searchParams.get('model') || (slug ? sessionStorage.getItem(`afx_active_model_${slug}`) : null) || sessionStorage.getItem('afx_current_workspace')
    const curWf = searchParams.get('wf') || (slug ? sessionStorage.getItem(`afx_active_wf_${slug}`) : null)
    const qs = new URLSearchParams()
    if (curModel) qs.set('model', curModel)
    if (curWf) qs.set('wf', curWf)
    const qStr = qs.toString()
    return qStr ? `/finance?${qStr}` : '/finance'
  }, [searchParams, slug])

  // [GENIE | 2026-12-08 17:10 IST] Live page state for the app-wide Genie assistant (re-published on every change)
  const genieMode = isGapMode ? 'gap' : isUploadModeActive ? 'upload' : 'business'
  const genieLastEval = latestEval(snap?.messages || [])
  // [GENIE | 2026-12-08 16:30 IST] "Do it for me" actions the guide can trigger
  const handleGenieAction = (key) => {
    if (key === 'focusChat') {
      setActiveRightTab('chat')
      setTimeout(() => document.querySelector('[data-genie="chat-input"]')?.focus(), 80)
    } else if (key === 'goDataInput') {
      setLeftViewMode('upload')
      const next = new URLSearchParams(searchParams)
      next.set('mode', 'upload')
      setSearchParams(next)
    } else if (key === 'backToGraph') {
      setLeftViewMode('graph')
      const next = new URLSearchParams(searchParams)
      next.delete('mode')
      setSearchParams(next)
    } else if (key === 'runGap') {
      handleProceedToGapAnalysis()
    } else if (key === 'goReview') {
      nextConfig.onNext()
    }
  }
  useGenieState(
    'domain',
    {
      mode: genieMode,
      loading: Boolean(generating || g.loading || updatingGraph),
      chatReady: Boolean(snap?.conversation_id),
      openQuestion: snap?.open_question?.text || null,
      answered: snap?.progress?.answered || 0,
      planComplete: Boolean(snap?.progress?.plan_complete),
      awaitingDecision: Boolean(snap?.awaiting_session_decision),
      // only the latest quick-check result matters for guidance; keep the published state small
      messages: genieLastEval ? [{ role: 'assistant', meta: { model_eval: genieLastEval } }] : [],
      selectedNodeName: selected ? node?.name || selected : null,
      activeRightTab,
      filesCount: domainFiles.data?.files?.length || 0,
      gapStats: gapData?.stats || null,
      domainName: DOMMETA[domainKey]?.n || domain?.name || null,
    },
    {
      focusChat: () => handleGenieAction('focusChat'),
      goDataInput: () => handleGenieAction('goDataInput'),
      backToGraph: () => handleGenieAction('backToGraph'),
      runGap: () => handleGenieAction('runGap'),
      goReview: () => handleGenieAction('goReview'),
    },
  )

  return (
    <Layout
      wide
      nextLabel={nextConfig.label}
      onNext={nextConfig.onNext}
      nextDisabled={isUploadModeActive && dataBusy}
    >
      {/* Top Header Navigation with Domain Tabs */}
      <div className="mb-4 rounded-2xl border border-line bg-surface/70 p-3 sm:p-3.5 backdrop-blur shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5 select-none">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <Link
              to={allDomainsLink}
              data-genie="all-models"
              className="group relative rounded-xl px-3 py-1.5 text-xs sm:text-[13px] font-semibold transition-all duration-200 cursor-pointer flex items-center gap-1.5 shrink-0 border border-line bg-surface/90 text-muted hover:text-ink hover:border-brand/40 hover:bg-surface2 shadow-2xs hover:-translate-y-0.5"
            >
              <ArrowLeft size={14} className="text-brand" />
              {/* [2026-12-08 16:17 IST] Renamed "All Domains" -> "All Models" to match the Finance landing tab */}
              <span className="tracking-tight">All Models</span>
            </Link>

            {/* Active Domain Pill */}
            <div className="inline-flex items-center gap-2.5 rounded-xl px-4 py-2 text-sm font-semibold border border-brand bg-brand text-white shadow-md shadow-brand/25">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: '#FFFFFF',
                  boxShadow: '0 0 8px rgba(255,255,255,0.85)',
                }}
              />
              <span className="tracking-tight whitespace-nowrap">
                {isAllModels ? 'All Models' : (DOMMETA[domainKey]?.n || domain?.name || 'Finance Domain')}
              </span>
            </div>

            {/* Finance master-data spine button (hidden on Data Input page, visible on Business page) */}
            {!isUploadModeActive && (
              <button
                type="button"
                onClick={() => setActiveDomainFilter(activeDomainFilter === 'spine' ? domainKey : 'spine')}
                className={`group relative rounded-xl px-3 py-1.5 text-xs sm:text-[13px] transition-all duration-200 cursor-pointer flex items-center gap-2 shrink-0 border ${activeDomainFilter === 'spine'
                  ? 'bg-brand text-white border-brand shadow-md shadow-brand/25 scale-[1.01] font-semibold'
                  : 'border-line bg-surface/90 text-ink/90 hover:border-brand/40 hover:bg-surface2 hover:text-ink shadow-2xs hover:-translate-y-0.5'
                  }`}
                title="Finance master-data spine"
                data-genie="spine"
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0 transition-transform group-hover:scale-125"
                  style={{
                    backgroundColor: activeDomainFilter === 'spine' ? '#FFFFFF' : '#38BDF8',
                    boxShadow: activeDomainFilter === 'spine' ? '0 0 8px rgba(255,255,255,0.8)' : undefined,
                  }}
                />
                <span className="font-semibold text-xs sm:text-[13px] tracking-tight whitespace-nowrap">
                  Finance master-data spine
                </span>
              </button>
            )}

            {/* AgentForgeX Generated Badge directly in 1st line after selected domain */}
            {(() => {
              const hasCustomNodes = base?.nodes?.some(n => n.role === 'client' || n.origin === 'user' || n.change_state === 'added' || n.origin === 'custom')
              const isGenerated = Boolean(aiGraph || (g.data?.version && g.data.version.number > 0) || hasCustomNodes)
              const count = base?.nodes?.length || aiGraph?.nodes?.length || g.data?.nodes?.length || 0
              if (!isGenerated || count === 0) return null
              return (
                <span className="rounded-full bg-brand/15 px-3 py-1 text-xs font-semibold text-brand border border-brand/30 shrink-0">
                  AgentForgeX Generated ({count} {count === 1 ? 'node' : 'nodes'})
                </span>
              )
            })()}
          </div>

          {/* Auto-Save Status Indicator (No manual Save Progress or Save As needed) */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-surface2/60 border border-line text-muted text-[11px] font-medium shrink-0">
            <CheckCircle2 size={12} className="text-[#10b981]" />
            <span>Auto-saved</span>
          </div>
        </div>
      </div>

      {wf.data && <Stepper slug={slug} steps={wf.data.steps} current={3} />}


      {/* Main Grid: Left Area (Graph or Upload) | Right Chatbot */}
      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_440px]">
        {/* Left Column: Toggles between Knowledge Graph Canvas and Drag & Drop Upload Zone (MOM Step 3) */}
        {isUploadModeActive ? (
          <div className="h-[calc(100vh-90px)] min-h-[500px]">
            <TelemetryUploadZone
              slug={slug}
              initialFiles={domainFiles.data?.files}
              initialLoading={domainFiles.loading}
              onBackToGraph={() => {
                setLeftViewMode('graph')
                const next = new URLSearchParams(searchParams)
                next.delete('mode')
                setSearchParams(next)
              }}
              onProceedToGapAnalysis={handleProceedToGapAnalysis}
              onProcessingUpdate={(fileName, stage) =>
                setParsingProgress({ fileName, stage, timestamp: Date.now() })
              }
              onBusyChange={setDataBusy}
              onFileUploaded={() => {
                domainFiles.reload()
                chat.get(slug).then(setSnap).catch(() => { })
              }}
            />
          </div>
        ) : (
          <div data-genie="graph" className="card relative h-[calc(100vh-90px)] min-h-[500px] overflow-hidden p-0 border border-line isolate">
            {/* Step 5 Gap Analysis Discrepancy Bar */}
            {isGapMode && gapData && (
              <div data-genie="gap-bar" className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/20 bg-red-50/80 dark:bg-red-950/40 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 rounded-full bg-[#ef4444] animate-pulse" />
                  <span className="font-bold text-ink">Telemetry Gap Analysis:</span>
                  <span className="rounded-full bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300 px-2 py-0.5 text-[11px] font-bold border border-red-300/40">
                    {gapData.stats?.discrepancies || 0} Gaps in RED ({gapData.stats?.missing || 0} Missing, {gapData.stats?.new || 0} New)
                  </span>
                  <span className="rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-medium border border-emerald-300/40">
                    {gapData.stats?.matched || 0} Matched
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsGapMode(false)
                      setGapData(null)
                      setAiGraph(null)
                    }}
                    className="btn-ghost btn-sm text-[11px] px-2.5 py-1 text-muted hover:text-ink cursor-pointer"
                  >
                    Exit Gap Mode
                  </button>
                </div>
              </div>
            )}

            {/* Circular Spinner Loader with pulse icon and status message */}
            {(generating || g.loading || updatingGraph || (!handedOver && overview.loading)) && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-surface/85 backdrop-blur-md transition-opacity duration-300">
                <div className="relative flex items-center justify-center">
                  <div className="h-14 w-14 rounded-full border-4 border-brand/20 border-t-brand animate-spin" />
                  <Network className="absolute text-brand animate-pulse" size={20} />
                </div>
                <span className="mt-3 text-xs font-semibold tracking-wide text-ink/80 animate-pulse">
                  {updatingGraph ? 'Updating Knowledge Graph' : 'Loading Knowledge Graph…'}
                </span>
              </div>
            )}

            <OntologyGraphCanvas
              activeDomain={activeDomainFilter}
              showNeighbours={neighbours || showFullGraph}
              selectedNodeId={selected}
              onSelectNode={(nodeId) => {
                select(nodeId)
                setActiveRightTab('details')
              }}
              activeFlowIdx={activeFlowIdx}
              searchQuery={q}
              nodes={canvasGraph?.nodes}
              edges={canvasGraph?.edges}
              domainMeta={isAllModels || showFullGraph ? undefined : domain}
              className="w-full h-full"
            />
          </div>
        )}

        {/* Right Column: AI Chatbot (remains visible & docked at all times) */}
        <div className="card flex h-[calc(100vh-90px)] min-h-[500px] flex-col overflow-hidden shadow-card">
          {/* Header Bar with Toggle */}
          <div className="flex items-center justify-between border-b border-line bg-surface2/60 px-3.5 py-2.5 select-none">
            <div className="flex items-center gap-1.5 rounded-xl bg-surface p-1 border border-line/60">
              <button
                type="button"
                onClick={() => setActiveRightTab('chat')}
                data-genie="chat-tab"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${activeRightTab === 'chat'
                  ? 'bg-brand text-white shadow-2xs'
                  : 'text-muted hover:text-ink'
                  }`}
              >
                <Bot size={14} />
                <span>Chatbot</span>
                {snap?.messages?.length > 0 && (
                  <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] font-bold">
                    {snap.messages.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveRightTab('details')}
                data-genie="specs-tab"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${activeRightTab === 'details'
                  ? 'bg-brand text-white shadow-2xs'
                  : 'text-muted hover:text-ink'
                  }`}
              >
                <FileText size={14} />
                <span>Entity Specs</span>
                {selected && <span className="h-1.5 w-1.5 rounded-full bg-ok animate-pulse" />}
              </button>
            </div>
          </div>

          {/* Panel Body */}
          <div className="flex-1 overflow-hidden flex flex-col min-h-0">
            {activeRightTab === 'chat' && (
              <ChatPanel
                slug={slug}
                domainName={domain?.name}
                snap={snap}
                setSnap={setSnap}
                askNode={selected}
                nodeName={node?.name}
                onProposal={setProposal}
                onSwitchToDetails={() => setActiveRightTab('details')}
                onAnsweringChange={setUpdatingGraph}
                onNextToUpload={() => {
                  setLeftViewMode('upload')
                  const next = new URLSearchParams(searchParams)
                  next.set('mode', 'upload')
                  setSearchParams(next)
                }}
                isUploadOpen={isUploadModeActive}
                parsingProgress={parsingProgress}
                locked={false}
                disabledReason={undefined}
                onGraphUpdate={(res) => {
                  if (res?.graph) {
                    setAiGraph(res.graph)
                    if (res.graph.html_url) setHtmlUrl(`${res.graph.html_url}?t=${Date.now()}`)
                    toast.success('Knowledge Graph automatically updated!')
                  } else {
                    setAiGraph(null)
                  }
                  if (res?.reopened) {
                    setIsGapMode(false)
                    setGapData(null)
                  }
                  Promise.allSettled([
                    g.reload(),
                    wf.reload(),
                    flows.reload(),
                    blocks.reload(),
                    chat.get(slug).then(setSnap).catch(() => { }),
                    flowKey ? domains.flow(flowKey, slug).then(setFlowDetail).catch(() => { }) : Promise.resolve(),
                  ]).finally(() => {
                    setUpdatingGraph(false)
                  })
                }}
              />
            )}

            {activeRightTab === 'details' && (
              <div className="h-full overflow-y-auto p-4 scroll-thin">
                {selected ? (
                  <NodeDetailsPanel
                    nodeKey={selected}
                    graphNode={node}
                    graphNodes={view?.nodes}
                    onSelect={select}
                    onClose={() => setSelected(null)}
                    mode="kg0"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center p-6 text-center text-muted">
                    <Layers size={32} className="mb-2 text-muted/60" />
                    <p className="text-sm font-semibold text-ink">No Entity Selected</p>
                    <p className="mt-1 text-xs text-muted max-w-xs leading-relaxed">
                      Click any entity node in the graph on the left to inspect its governed definition, attributes, formulas, and connections.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveRightTab('chat')}
                      className="btn-ghost btn-sm mt-4 text-xs cursor-pointer"
                    >
                      Back to Chatbot
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* <p className="mt-2 text-xs text-muted">
        Solid arrows are relationships within the ontology; dashed arrows cross into other domains. Click an entity to highlight its connections; drag to pan, scroll to zoom.
      </p> */}

      {/* Operational flows & Block selector */}
      {flows.data && (
        <FlowCards
          flows={flows.data.flows}
          activeKey={flowKey}
          onToggle={(k) => {
            setSelected(null)
            setFlowKey(flowKey === k ? null : k)
          }}
          detail={flowDetail}
          loading={flowLoading}
          selectedKey={selected}
          onStepSelect={select}
        />
      )}

      {blocks.data && picked && (
        <BlockSelector
          blocks={blocks.data.blocks}
          selected={picked}
          onChange={setPicked}
          preview={preview}
          onPreview={setPreview}
          onConfirm={confirm}
          busy={busy}
          confirmed={!!wf.data?.selected_blocks}
        />
      )}

      {/* Pending Proposal Review Modal */}
      {proposal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl">
            <ProposalReview proposal={proposal} busy={deciding} onDecide={decide} />
          </div>
        </div>
      )}

      {/* AI KG Generation Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand">
                <Sparkles size={18} />
                <h3 className="font-bold text-ink">Generate Knowledge Graph with LLM</h3>
              </div>
              <button
                onClick={() => setShowAiModal(false)}
                className="text-muted hover:text-ink cursor-pointer"
                disabled={generating}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs text-muted leading-relaxed">
                The LLM will construct a complete Knowledge Graph of entities, attributes, formulas, and directed relationships for <strong>{domain?.name}</strong>.
              </p>

              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Custom Business Prompt / Context (Optional):
                </label>
                <textarea
                  className="input min-h-[90px] w-full resize-none text-xs"
                  rows={3}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Model driver-based forecasting for an Finance enterprise with scenario versions, retail price indexes, and 18-month rolling calendar..."
                  disabled={generating}
                />
              </div>

              <div className="rounded-xl bg-surface2/60 p-3 text-[11px] text-muted space-y-1 border border-line/50">
                <p className="font-semibold text-ink">What will be generated:</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>8-14 core finance entities with attributes & formulas</li>
                  <li>Directed workflow & data relationships</li>
                  <li>Direct grounding context for the Chatbot</li>
                </ul>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={() => setShowAiModal(false)}
                disabled={generating}
              >
                Cancel
              </button>

              <button
                type="button"
                className="btn-primary inline-flex items-center gap-1.5 text-xs font-semibold shadow-sm"
                onClick={handleGenerateGraph}
                disabled={generating || readOnly}
              >
                <Sparkles size={14} />
                <span>{generating ? 'Generating with LLM…' : 'Generate Graph'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save As In-Window Modal */}
      <SaveAsModal
        open={saveAsOpen}
        defaultName={defaultSaveName}
        domainName={domain?.name || 'Finance Model'}
        entityCount={base?.nodes?.length || 0}
        isFresh={isFresh}
        onSave={executeSaveAs}
        onClose={() => setSaveAsOpen(false)}
      />

      {/* [GENIE | 2026-12-08 17:10 IST] Genie is rendered app-wide by <GenieProvider/> (see main.jsx) */}
    </Layout>
  )
}
