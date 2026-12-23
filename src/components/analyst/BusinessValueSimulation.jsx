import ProfileFields, { useProfileState } from '../company/ProfileFields'
import ValueByAgent from './ValueByAgent'
import BenchmarksUsed from './BenchmarksUsed'
import { analyst } from '../../api'
import useAsync from '../common/useAsync'

/** The editable what-if panel. Mounted only once the baseline has loaded, so its state starts from the saved figures. */
function Simulator({ wf, baseline, companyName, readOnlyDrivers }) {
  const fin = baseline?.financials
  const state = useProfileState({ financials: fin })
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-mute">
          {fin
            ? <>Starting from {companyName ? <b className="text-ink">{companyName}</b> : 'the saved'} baseline. {readOnlyDrivers ? 'The baseline figures are view only; drag the adoption slider to run a what-if;' : 'Change any figure or drag the slider to run a what-if;'} nothing here is saved.</>
            : 'No financial baseline has been saved for this workspace yet. Enter figures to run a what-if; nothing here is saved.'}
        </p>
      </div>
      <ProfileFields state={state} showBasics={false} driversReadOnly={readOnlyDrivers} />
      <ValueByAgent drivers={state.drivers} adoption={state.adoption} />
      <BenchmarksUsed wf={wf} />
    </div>
  )
}

export default function BusinessValueSimulation({ wf, readOnlyDrivers = false }) {
  const q = useAsync(() => (wf ? analyst.businessValue(wf) : Promise.resolve(null)), [wf])
  const data = q.data

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pb-32" data-testid="business-value-simulation">
      <h2 className="text-lg font-bold text-ink">Business Value Simulation</h2>
      {q.loading && <p role="status" className="mt-3 text-xs text-mute">Loading the company baseline…</p>}
      {q.error && <p role="alert" className="mt-3 text-xs text-bad">{q.error.message || 'Could not load the company baseline.'}</p>}
      {!q.loading && !q.error && (
        <div className="mt-3">
          <Simulator key={wf} wf={wf} baseline={data?.profile} companyName={data?.profile?.company_name} readOnlyDrivers={readOnlyDrivers} />
        </div>
      )}
    </div>
  )
}
