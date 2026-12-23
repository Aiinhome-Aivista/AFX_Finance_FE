import React, { useEffect, useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import {
  Compass,
  MessageSquare,
  FileCheck,
  Layers,
  X,
  Sparkles,
  Database,
  FileText,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  FileSpreadsheet,
  FileCode,
  Bot,
  User
} from 'lucide-react'
import { domains } from '../../api'
import JourneyActivityLog from './JourneyActivityLog'
import { useAuth } from '../../context/AuthContext'

function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B'
  const k = 1024
  const dm = decimals < 0 ? 0 : decimals
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`
}

function getFileIcon(ext) {
  const cleanExt = (ext || '').toLowerCase().replace('.', '')
  if (['csv', 'xlsx', 'xls', 'tsv'].includes(cleanExt)) {
    return <FileSpreadsheet size={15} className="text-emerald-500 shrink-0" />
  }
  if (['json', 'sql', 'xml'].includes(cleanExt)) {
    return <FileCode size={15} className="text-amber-500 shrink-0" />
  }
  return <FileText size={15} className="text-sky-500 shrink-0" />
}

export default function DomainJourneyTracker({ className = '' }) {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const { isAnalyst } = useAuth()

  const fullPath = (location.pathname || '') + ' ' + (typeof window !== 'undefined' ? window.location.pathname : '')
  const isExcludedPage =
    fullPath.includes('/models') ||
    fullPath.includes('/apps') ||
    fullPath.includes('/login') ||
    fullPath.includes('/register')

  const [journeyData, setJourneyData] = useState([])
  const [journeyLoading, setJourneyLoading] = useState(false)
  const [workspaceName, setWorkspaceName] = useState(null)
  const [activeSlug, setActiveSlug] = useState(null)
  // looked up in the latest data, so an open modal updates as soon as anything happens in the workspace
  const activeModalItem = activeSlug ? journeyData.find((j) => j.domain_slug === activeSlug) || null : null
  const setActiveModalItem = (item) => setActiveSlug(item ? item.domain_slug : null)

  const activeWorkspaceName = useMemo(() => {
    const raw =
      searchParams.get('model') ||
      sessionStorage.getItem('afx_current_workspace') ||
      sessionStorage.getItem('afx_active_model_name') ||
      null
    if (!raw) return null
    try {
      return decodeURIComponent(raw).replace(/\+/g, ' ')
    } catch {
      return raw.replace(/\+/g, ' ')
    }
  }, [searchParams, location.search, location.pathname])

  const loadJourney = React.useCallback(() => {
    if (isAnalyst || isExcludedPage) return
    const model = activeWorkspaceName

    domains
      .workspaceJourney(model)
      .then((res) => {
        setJourneyData(Array.isArray(res?.journey) ? res.journey : [])
        if (res?.workspace_name) {
          setWorkspaceName(res.workspace_name)
        }
      })
      .catch(() => {
        setJourneyData([])
      })
      .finally(() => {
        setJourneyLoading(false)
      })
  }, [activeWorkspaceName, isAnalyst])

  useEffect(() => {
    setJourneyLoading(true)
    loadJourney()
  }, [loadJourney])

  useEffect(() => {
    const handleRefresh = () => loadJourney()
    window.addEventListener('afx_journey_refresh', handleRefresh)
    window.addEventListener('focus', handleRefresh)
    return () => {
      window.removeEventListener('afx_journey_refresh', handleRefresh)
      window.removeEventListener('focus', handleRefresh)
    }
  }, [loadJourney])

  // every page change shows the latest state (the card sits at the bottom of every workflow page)
  useEffect(() => {
    loadJourney()
  }, [location.pathname, location.search]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isAnalyst || isExcludedPage) return null

  const displayWsName = activeWorkspaceName || workspaceName

  return (
    <section className={`mt-6 rounded-2xl border border-line bg-surface shadow-card overflow-hidden ${className}`}>
      <div className="px-5 py-4 border-b border-line bg-surface2/30 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-6 w-6 place-items-center rounded-md bg-brand/10 text-brand text-xs font-bold">
            <Compass size={15} />
          </span>
          <span className="text-base font-bold text-ink">My domainwise journey</span>
          {displayWsName && (
            <span className="text-xs px-2.5 py-0.5 rounded-full border border-line font-medium bg-surface text-brand">
              Workspace: {displayWsName.replace(/_/g, ' ')}
            </span>
          )}
        </div>
        <span className="text-xs text-muted">
          Tracks domains and checkpoints worked on in this workspace
        </span>
      </div>

      <div className="p-5">
        {journeyLoading ? (
          <div className="py-6 text-center text-xs text-muted">
            Loading domain journey...
          </div>
        ) : journeyData.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-6 text-center bg-surface2/20">
            <p className="text-sm font-medium text-ink">No domain activity recorded in this workspace yet.</p>
            <p className="text-xs text-muted mt-1">
              Select any domain in the ontology graph above to start chatting or uploading data.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {journeyData.map((item) => {
              const summaryDetails = []
              if (item.status_text) {
                summaryDetails.push(item.status_text)
              } else if (item.checkpoint_key === 'finalized') {
                summaryDetails.push('Model finalized & published into governed knowledge graph')
              }
              {
                // counted per page, never summed across Data Input and Finalize
                const di = item.steps?.find((x) => x.key === 'data_input')?.files_count ?? item.files_count
                const fz = item.steps?.find((x) => x.key === 'finalize')?.files_count || 0
                if (di > 0) summaryDetails.push(`${di} file${di > 1 ? 's' : ''} uploaded on Data Input`)
                if (fz > 0) summaryDetails.push(`${fz} file${fz > 1 ? 's' : ''} uploaded on Finalize`)
              }
              if (item.user_messages_count > 0) {
                summaryDetails.push(`${item.user_messages_count} business answer${item.user_messages_count > 1 ? 's' : ''} captured`)
              }
              if (item.company_nodes_count > 0) {
                summaryDetails.push(`${item.company_nodes_count} company-specific entities and ${item.company_links_count || 0} links from official research`)
              }
              if (item.proposals_count > 0) {
                summaryDetails.push(`${item.proposals_count} change proposal${item.proposals_count > 1 ? 's' : ''}`)
              }
              const shortSummary = summaryDetails.join(' • ') || 'Domain ontology explored & configured'

              return (
                <div
                  key={item.domain_slug}
                  onClick={() => setActiveModalItem(item)}
                  className="w-full flex items-center justify-between p-4 rounded-xl border border-line bg-surface hover:border-brand/40 hover:bg-surface2/40 hover:shadow-sm transition flex-wrap sm:flex-nowrap gap-3 cursor-pointer group"
                  title="Click to view full domain activity details"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className="px-2.5 py-1 rounded-lg text-xs font-black tracking-wide shrink-0 border"
                      style={{
                        backgroundColor: `${item.domain_color || '#4f46e5'}18`,
                        color: item.domain_color || '#4f46e5',
                        borderColor: `${item.domain_color || '#4f46e5'}33`,
                      }}
                    >
                      {item.domain_code}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-ink">
                        {item.domain_name}
                      </h4>
                      <p className="text-xs text-muted mt-1 font-medium">
                        {shortSummary}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {/* Detail Popup Modal */}
      {activeModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={() => setActiveModalItem(null)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-2xl animate-scaleIn"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-line shrink-0">
              <div className="flex items-center gap-3">
                <span
                  className="px-3 py-1.5 rounded-xl text-sm font-black tracking-wide border shadow-2xs"
                  style={{
                    backgroundColor: `${activeModalItem.domain_color || '#4f46e5'}18`,
                    color: activeModalItem.domain_color || '#4f46e5',
                    borderColor: `${activeModalItem.domain_color || '#4f46e5'}33`,
                  }}
                >
                  {activeModalItem.domain_code}
                </span>
                <div>
                  <h3 className="text-base font-bold text-ink">
                    {activeModalItem.domain_name}
                  </h3>
                  <p className="text-xs text-muted mt-0.5">
                    Domain Activity & Checkpoint Details
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModalItem(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface2 transition cursor-pointer"
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto space-y-4 my-4 pr-1">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                Completed Actions in this Domain
              </h4>

              {/* Model Status: only "finalized" once Step 5 was really completed */}
              <div className="flex items-start gap-3 p-3.5 rounded-xl border border-line bg-surface2/30" data-testid="journey-status">
                <span className="mt-0.5 text-brand shrink-0">
                  <Sparkles size={16} />
                </span>
                <div>
                  <strong className="block font-semibold text-xs text-ink">Model Status</strong>
                  <span className="text-xs text-muted">
                    {activeModalItem.status_text ||
                      (activeModalItem.is_finalized
                        ? 'Model finalized and published as a governed knowledge graph.'
                        : 'In Progress')}
                  </span>
                </div>
              </div>

              {activeModalItem.steps ? (
                <JourneyActivityLog steps={activeModalItem.steps} />
              ) : (
                <p className="text-xs text-muted">The step-by-step log is not available for this workspace yet.</p>
              )}
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-line flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setActiveModalItem(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-surface2 hover:bg-surface2/80 text-ink border border-line transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
