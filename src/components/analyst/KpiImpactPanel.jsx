import React, { useEffect, useState } from 'react'
import KpiImpactGraph from './KpiImpactGraph'
import { loadWhatIf, saveWhatIf, WHATIF_EVENT } from '../../lib/kpiWhatIf'

/** Shows, on the Digital Twin page, the KPI what-if the user is trying on the Live data KPIs page. Renders nothing when
 *  there is no edit. */
export default function KpiImpactPanel({ wf }) {
  const [state, setState] = useState(() => (wf ? loadWhatIf(wf) : null))
  useEffect(() => {
    if (!wf) return undefined
    setState(loadWhatIf(wf))
    const on = () => setState(loadWhatIf(wf))
    window.addEventListener(WHATIF_EVENT, on)
    window.addEventListener('storage', on)
    return () => {
      window.removeEventListener(WHATIF_EVENT, on)
      window.removeEventListener('storage', on)
    }
  }, [wf])
  if (!state?.graph?.nodes?.length) return null
  return (
    <section className="card p-4 space-y-2" data-testid="kpi-impact-panel">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">KPI what-if impact on the Knowledge Graph</h3>
        <button type="button" onClick={() => saveWhatIf(wf, {}, null)} className="text-xs font-semibold text-red-500 hover:underline">Reset</button>
      </div>
      <KpiImpactGraph graph={state.graph} />
    </section>
  )
}
