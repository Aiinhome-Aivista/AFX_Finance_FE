import { useMemo, useRef, useState } from 'react'
import CompanyNameCombobox from './CompanyNameCombobox'
import BaselineSuggestion from './BaselineSuggestion'
import {
  ADOPTION_MAX, ADOPTION_MIN, DEFAULT_ADOPTION, DRIVERS, computeHeadline, fmCompact, fmMoney, zeroDrivers,
} from '../../lib/valueModel'

const FIELDS = [
  { key: 'company_name', label: 'Company name', required: true, max: 160, placeholder: 'e.g. Tata Motors' },
  { key: 'company_nickname', label: 'Company nickname / Abbreviation', required: true, max: 30, placeholder: 'e.g. TML' },
]

const inputCls =
  'mt-1 w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-sm text-ink outline-none focus:border-brand disabled:opacity-70'

/** Form state shared by the user's own Company Profile and the client profile of a consultant workspace. */
export function useProfileState(saved = {}) {
  const savedFin = saved?.financials
  const [form, setForm] = useState(() => ({ company_name: saved?.company_name || '', company_nickname: saved?.company_nickname || '' }))
  const [drivers, setDrivers] = useState(() => (savedFin?.drivers ? { ...savedFin.drivers } : zeroDrivers()))
  const [adoption, setAdoption] = useState(savedFin?.adoption_pct ?? DEFAULT_ADOPTION)
  return { form, setForm, drivers, setDrivers, adoption, setAdoption }
}

/** The request body both forms send. */
export const profilePayload = ({ form, drivers, adoption }) => ({
  ...form,
  financials: {
    drivers: Object.fromEntries(Object.entries(drivers).map(([k, v]) => [k, v === '' ? null : Number(v)])),
    adoption_pct: Number(adoption),
  },
})

export default function ProfileFields({ state, locked = false, savedFin = null, showBasics = true, showValue = true, driversReadOnly = false }) {
  const { form, setForm, drivers, setDrivers, adoption, setAdoption } = state
  const lastFetched = useRef('') // one lookup per company: picking it and then leaving the box must not fetch twice
  const [lookupName, setLookupName] = useState('') // company picked/confirmed -> look up its official baseline
  const [recalc, setRecalc] = useState(0) // manual trigger; the cards also update live on every change
  const adoptionOk = adoption !== '' && adoption >= ADOPTION_MIN && adoption <= ADOPTION_MAX
  const h = useMemo(
    () => {
      if (locked && savedFin?.headline?.three_year_value_flat !== undefined) return savedFin.headline
      return computeHeadline(drivers, locked ? savedFin?.adoption_pct : adoptionOk ? adoption : DEFAULT_ADOPTION)
    },
    [locked, savedFin, drivers, adoption, adoptionOk, recalc],
  )
  const hasBaseline = !locked || Boolean(savedFin)
  // Keep what the user types as a string so '' (cleared) and partial input are allowed; an empty box counts as 0 in the
  // headline (computeHeadline) without writing "0" back. Leading zeros are stripped as they are typed ("0500" -> "500").
  const setDriver = (key, raw) =>
    setDrivers((prev) => ({ ...prev, [key]: /^0\d/.test(raw) ? raw.replace(/^0+(?=\d)/, '') : raw }))
  // On blur: blank -> "0"; otherwise a clean number string.
  const tidyDriver = (key) =>
    setDrivers((prev) => {
      const v = prev[key]
      const n = Number(v)
      const clean = v === '' || v === null || v === undefined || !Number.isFinite(n) ? '0' : String(n)
      return clean === v ? prev : { ...prev, [key]: clean }
    })

  const cards = useMemo(() => [
    { label: 'Total annual value', value: fmMoney(h.total_annual_value) },
    { label: 'FTE-equivalent capacity', value: fmCompact(h.fte_equivalent, 1), hint: 'redeployable to analysis' },
    { label: 'Close cycle', value: `${h.close_days_current}d → ${h.close_days_projected}d`, hint: 'benchmark: world-class ≈2d' },
    { label: 'Value VS finance cost', value: `${fmCompact(h.value_vs_finance_cost_pct)}%`, hint: 'of current finance labour cost' },
    { label: '3-year value (flat)', value: fmMoney(h.three_year_value_flat) },
  ], [h])

  return (
    <>
      {showBasics && <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold text-ink">
                {f.label}
                {f.required && !locked && <span className="text-bad"> *</span>}
              </span>
              {f.key === 'company_name' ? (
                // picking a suggestion fills only this field; the nickname stays the user's own entry
                <CompanyNameCombobox
                  className={inputCls}
                  value={form[f.key] || ''}
                  onChange={(name) => setForm((prev) => ({ ...prev, company_name: name }))}
                  maxLength={f.max}
                  placeholder={f.placeholder}
                  disabled={locked}
                  onCommit={(name) => {
                    const k = String(name).trim().toLowerCase()
                    if (!k || k === lastFetched.current) return
                    lastFetched.current = k
                    setLookupName(name)
                  }}
                />
              ) : (
                <input
                  className={inputCls}
                  value={form[f.key] || ''}
                  onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  maxLength={f.max}
                  placeholder={locked ? '' : f.placeholder}
                  disabled={locked}
                />
              )}
            </label>
          ))}
        </div>
        {!locked && lookupName && (
          <BaselineSuggestion
            key={lookupName}
            name={lookupName}
            onUse={(vals) => setDrivers((prev) => ({ ...prev, ...vals }))}
            onClose={() => setLookupName('')}
          />
        )}
      </section>}

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-card" aria-labelledby="baseline-h">
        <h2 id="baseline-h" className="text-base font-bold text-ink">Financial &amp; Operational Baseline (Value Drivers)</h2>
        <p className="text-xs text-mute mt-1">
          {showValue
            ? "Enter your organization's baseline figures; the headline cards update as you type. They also feed your Knowledge Graph."
            : "Enter your organization's baseline figures. They also feed your Knowledge Graph."}
        </p>

        {!hasBaseline ? (
          <p role="status" className="mt-4 text-xs text-mute">
            No financial baseline was saved with this profile. The profile is locked, so it cannot be added now.
          </p>
        ) : (
          <>
            <div className="mt-4">
              <h3 className="text-sm font-bold text-emerald-500">Value drivers ({driversReadOnly ? 'view only' : 'edit'})</h3>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {DRIVERS.map((f) => (
                  <label key={f.key} className={`block rounded-xl border border-line bg-surface2 px-3 py-2 ${driversReadOnly ? 'cursor-not-allowed opacity-80' : ''}`}>
                    <span className="block text-[11px] text-mute">{f.label}</span>
                    <input
                      type="number" step="any"
                      className={`w-full bg-transparent text-sm font-semibold text-ink outline-none disabled:opacity-70 ${driversReadOnly ? 'cursor-not-allowed' : ''} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                      value={drivers[f.key] ?? ''}
                      readOnly={driversReadOnly}
                      aria-readonly={driversReadOnly || undefined}
                      onChange={(e) => { if (!driversReadOnly) setDriver(f.key, e.target.value) }}
                      onBlur={() => tidyDriver(f.key)}
                      disabled={locked}
                    />
                  </label>
                ))}
              </div>
            </div>

            {showValue && (<>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <label htmlFor="adoption" className="text-xs text-mute">
                Adoption ramp (year-1 realisation): <b className="text-ink">{adoption}%</b>
              </label>
              <input
                id="adoption" type="range" min={ADOPTION_MIN} max={ADOPTION_MAX} value={adoption}
                onChange={(e) => setAdoption(Number(e.target.value))}
                disabled={locked} className="w-56" style={{ accentColor: '#10b981' }} aria-label="Adoption ramp slider"
              />
              <input
                type="number" min={ADOPTION_MIN} max={ADOPTION_MAX} value={adoption}
                onChange={(e) => setAdoption(e.target.value === '' ? '' : Number(e.target.value))}
                disabled={locked} aria-label="Adoption ramp percent"
                className="w-20 rounded-lg border border-line bg-surface2 px-2 py-1 text-sm text-ink outline-none focus:border-brand disabled:opacity-70"
              />
              {!locked && (
                <button
                  type="button" onClick={() => setRecalc((n) => n + 1)} disabled={!adoptionOk}
                  className="rounded-lg bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  Compute value
                </button>
              )}
            </div>

            <h3 className="mt-6 text-sm font-bold text-emerald-500">Headline value</h3>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="headline-cards">
              {cards.map((c) => (
                <div key={c.label} className="min-w-0 overflow-hidden rounded-xl border border-line bg-surface2 px-4 py-3">
                  <div className="text-[10.5px] uppercase tracking-wide text-mute">{c.label}</div>
                  <div
                    title={c.value}
                    className={`mt-1 break-words font-bold tracking-tight text-brand ${c.value.length > 9 ? 'text-lg' : 'text-xl xl:text-2xl'}`}
                  >
                    {c.value}
                  </div>
                  {c.hint && <div className="mt-0.5 text-[11px] text-mute">{c.hint}</div>}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-mute">
              Every figure is your drivers × a named industry benchmark × the adoption ramp. Benchmarks are
              directional industry evidence, not a guarantee. Validate them against your own baselines before
              using them externally.
            </p>
            </>)}
          </>
        )}
      </section>
    </>
  )
}
