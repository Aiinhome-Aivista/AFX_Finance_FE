import { useEffect, useState } from 'react'
import { workspace } from '../../api/kg0'
import ConfirmDialog from '../common/ConfirmDialog'
import { TEMPLATES } from './OntologyComparison'

/** Asked before Step 5: which ontology to finalise from. The choice is saved to the workspace. */
export default function BaseTemplateDialog({ open, model, onCancel, onContinue }) {
  const [data, setData] = useState(null)
  const [choice, setChoice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setData(null)
    setChoice('')
    setError('')
    if (!model) {
      setData({})
      return
    }
    workspace.comparison(model).then(
      (res) => {
        setData(res)
        const available = { kg_temp_1: res.has_business, kg_temp_2: res.has_data }
        setChoice(available[res.selected_base_template] ? res.selected_base_template : '')
      },
      (e) => setError(e.message),
    )
  }, [open, model])

  const available = { kg_temp_1: data?.has_business, kg_temp_2: data?.has_data }
  const nothingToChoose = data && !data.has_business && !data.has_data && !data.building

  const confirm = async () => {
    if (nothingToChoose) return onContinue()
    if (!choice) return setError('Choose one of the two templates first.')
    setBusy(true)
    try {
      await workspace.saveBaseTemplate(model, choice)
      onContinue()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
    return undefined
  }

  return (
    <ConfirmDialog
      open={open}
      title="Choose the base template for finalization"
      confirmLabel={nothingToChoose ? 'Continue without a template' : 'Save and continue'}
      busy={busy}
      onCancel={onCancel}
      onConfirm={confirm}
    >
      {!data && !error && <p>Checking your two ontologies…</p>}
      {data && !nothingToChoose && (
        <div className="space-y-2" role="radiogroup" aria-label="Base template">
          {Object.entries(TEMPLATES).map(([key, t]) => (
            <label
              key={key}
              className={`flex items-start gap-2.5 rounded-xl border p-3 ${available[key] ? 'cursor-pointer' : 'opacity-55'} ${choice === key ? 'border-brand bg-brand/10' : 'border-line'}`}
            >
              <input
                type="radio"
                name="base-template"
                checked={choice === key}
                disabled={!available[key]}
                onChange={() => {
                  setChoice(key)
                  setError('')
                }}
              />
              <span>
                <b className="block text-ink">{t.title}-based template</b>
                <span className="text-xs">
                  {available[key]
                    ? key === 'kg_temp_1' ? 'Start from your business changes.' : 'Start from what your data files show.'
                    : key === 'kg_temp_2' && data.building ? 'Your files are still being read. Try again shortly.' : `No ${t.title.toLowerCase()} yet.`}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
      {nothingToChoose && <p>There is no Business Input or Data Input to choose from yet.</p>}
      {error && <p className="mt-2 text-bad">{error}</p>}
    </ConfirmDialog>
  )
}
