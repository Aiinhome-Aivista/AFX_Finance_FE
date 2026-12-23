import { ADOPTION_MAX, ADOPTION_MIN, DRIVERS } from './valueModel'

const DRIVER_KEYS = DRIVERS.map((d) => d.key)
export const PROFILE_SKIP_KEY = 'afx_profile_skipped'

/** True when a Data Architect should be asked for their company profile before Business Area Selection.
 *  `company_profile === null` (not merely missing) so an older backend never triggers the form. */
export const needsCompanyProfile = (user) =>
  !!user &&
  (user.role || 'data_architect') === 'data_architect' &&
  user.company_profile === null &&
  !user.is_profile_locked &&
  sessionStorage.getItem(PROFILE_SKIP_KEY) !== '1'

export const INCOMPLETE_MEMBER_MSG = 'Please complete your Company Profile first before creating a new workspace.'
export const INCOMPLETE_FORM_MSG =
  'Please complete all fields: company name, company nickname and all 15 value drivers (each must be greater than 0).'

const positive = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) > 0

/** Complete = name + nickname + all 15 value drivers as numbers > 0. Mirrors company_profile.is_complete (backend). */
export const isProfileComplete = (profile) => {
  if (!profile) return false
  if (String(profile.company_name || '').trim().length < 2 || !String(profile.company_nickname || '').trim()) return false
  const drivers = profile.financials?.drivers
  return !!drivers && DRIVER_KEYS.every((k) => positive(drivers[k]))
}

/** Only the adoption slider has a range; the 15 drivers have none (filled and > 0 is the single rule). */
export const rangeProblem = (_drivers, adoption) => {
  const a = Number(adoption)
  if (!(a >= ADOPTION_MIN && a <= ADOPTION_MAX)) return `Adoption ramp must be between ${ADOPTION_MIN} and ${ADOPTION_MAX}.`
  return ''
}

/** Why a form can't be saved yet ('' when it can): incomplete, or a value outside its allowed range. */
export const formProblem = (form, drivers, adoption) =>
  !isFormComplete(form, drivers) ? INCOMPLETE_FORM_MSG : rangeProblem(drivers, adoption)

/** Same check on live form state, so the form can refuse to save (and the client form can refuse to continue). */
export const isFormComplete = (form, drivers) =>
  isProfileComplete({ ...form, financials: { drivers } })
