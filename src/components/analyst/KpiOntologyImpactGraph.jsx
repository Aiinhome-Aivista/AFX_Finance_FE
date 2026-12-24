import React, { useMemo, useState } from 'react'
import { ontology } from '../../api'
import useAsync from '../common/useAsync'
import OntologyGraphCanvas from '../graph/OntologyGraphCanvas'
import { loadAllModelsGraph } from '../../lib/allModelsGraph'
import { buildKpiImpactGraph } from '../../lib/kpiGraphImpact'

/** "Impact on the Knowledge Graph" on the Live data KPIs page: the same clustered company graph the Data Architect sees on the
 *  Template step. Everything is derived from live data: the company graph, the KPIs the API returned (one cluster per KPI group),
 *  links from formulas and shared terms, and the impact of an edit spread along the graph's own edges. */
export default function KpiOntologyImpactGraph({ kpis, whatIf }) {
  const handed = useMemo(() => loadAllModelsGraph(sessionStorage.getItem('afx_current_workspace')), [])
  const overview = useAsync(() => (handed ? Promise.resolve(null) : ontology.overviewGraph()), [handed])
  const base = handed || (overview.data?.nodes?.length ? overview.data : null)
  const merged = useMemo(() => buildKpiImpactGraph(base, kpis, whatIf), [base, kpis, whatIf])
  const [selected, setSelected] = useState(null)

  if (!handed && overview.loading) return <div className="rounded-2xl border border-line bg-surface p-6 text-sm text-muted">Loading the knowledge graph…</div>

  return (
    <div className="rounded-2xl border border-line bg-surface p-2" data-testid="kpi-ontology-impact-graph">
      <div className="h-[560px] w-full overflow-hidden rounded-xl">
        <OntologyGraphCanvas
          selectedNodeId={selected}
          onSelectNode={setSelected}
          activeDomain="all"
          showNeighbours
          nodes={merged.nodes}
          edges={merged.edges}
          flows={base?.flows || []}
          className="h-full w-full"
        />
      </div>
      <p className="px-3 pb-2 pt-2 text-[10px] text-muted">
        Red = KPIs recalculated by your edit, plus the {merged.impactedCount} graph node{merged.impactedCount === 1 ? '' : 's'} reached from them (up to 2 links away) ·
        KPI clusters follow the KPI groups · search, drag clusters, zoom and full screen work as on the Template step
      </p>
    </div>
  )
}
