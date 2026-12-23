import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import Layout from '../components/common/Layout'
import ProfileFields, { profilePayload, useProfileState } from '../components/company/ProfileFields'
import { useAuth } from '../context/AuthContext'
import { auth as authApi } from '../api'
import { PROFILE_SKIP_KEY, formProblem, isProfileComplete } from '../lib/companyProfile'

export default function CompanyProfile() {
  const nav = useNavigate()
  const loc = useLocation()
  const { user, refreshUser } = useAuth()
  const onboarding = Boolean(loc.state?.onboarding)
  const returnTo = loc.state?.returnTo || '/apps'
  const saved = user?.company_profile || {}
  const savedFin = saved.financials
  // Locked only once a COMPLETE profile is saved; an incomplete one can still be finished.
  const locked = Boolean(user?.is_profile_locked) && isProfileComplete(saved)

  const state = useProfileState(saved)
  const [busy, setBusy] = useState(false)
  const notice = loc.state?.notice || ''
  const [error, setError] = useState('')

  const skip = () => {
    sessionStorage.setItem(PROFILE_SKIP_KEY, '1')
    nav(returnTo, { replace: true })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy || locked) return
    const problem = formProblem(state.form, state.drivers, state.adoption)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError('')
    try {
      await authApi.saveCompanyProfile(profilePayload(state))
      await refreshUser()
      if (onboarding || loc.state?.returnTo) nav(returnTo, { replace: true })
    } catch (err) {
      setError(err.message || 'Could not save your company profile.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Layout hideWorkflowBar hideNext>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <h1 className="text-2xl font-bold text-ink tracking-tight">Company Profile</h1>
        <p className="text-sm text-mute mt-1">
          {locked
            ? 'These details describe your organisation.'
            : 'Tell us about your organisation. It is used to build your Knowledge Graph, and you can save it only once.'}
        </p>

        {notice && !locked && (
          <div role="status" data-testid="profile-notice" className="mt-4 flex gap-2.5 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-sm font-semibold text-ink">
            {notice}
          </div>
        )}

        {locked && (
          <div role="status" className="mt-4 flex gap-2.5 rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-xs text-ink">
            <Lock size={16} className="shrink-0 text-amber-500" />
            <span>
              Your company profile is saved. Further edits are locked because changing it would invalidate the
              Knowledge Graph built from it.
            </span>
          </div>
        )}

        <form onSubmit={submit} noValidate className="mt-5 space-y-5">
          <ProfileFields state={state} locked={locked} savedFin={savedFin} showValue={false} />

          {error && <p role="alert" className="text-xs text-bad">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            {!locked && (
              <button type="button" className="btn-ghost btn-sm" onClick={skip}>Skip</button>
            )}
            {!locked && (
              <button type="submit" className="btn-primary btn-sm px-4" disabled={busy}>
                {busy ? 'Saving…' : onboarding ? 'Next' : 'Save'}
              </button>
            )}
            {locked && (
              <button type="button" className="btn-ghost btn-sm" onClick={() => nav('/apps')}>Back</button>
            )}
          </div>
        </form>
      </div>
    </Layout>
  )
}
