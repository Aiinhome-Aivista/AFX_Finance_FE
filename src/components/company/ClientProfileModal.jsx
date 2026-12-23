import { X } from 'lucide-react'
import ProfileFields, { useProfileState } from './ProfileFields'

/** The client's Company Profile entered for one consultant workspace (read-only here; it belongs to that workspace). */
export default function ClientProfileModal({ profile, workspaceName, onClose }) {
  const state = useProfileState(profile || {})
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-8" role="dialog" aria-modal="true" aria-label="Client's Company Profile" data-testid="client-profile-modal">
      <div className="w-full max-w-4xl space-y-4 rounded-2xl border border-line bg-bg p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Client's Company Profile</h2>
            {workspaceName && <p className="text-xs text-mute">Entered for the workspace “{workspaceName.replace(/_/g, ' ')}”</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink cursor-pointer">
            <X size={16} />
          </button>
        </div>
        {profile
          ? <ProfileFields state={state} locked savedFin={profile.financials} showValue={false} />
          : <p role="status" className="text-xs text-mute">No client profile was saved with this workspace.</p>}
      </div>
    </div>
  )
}
