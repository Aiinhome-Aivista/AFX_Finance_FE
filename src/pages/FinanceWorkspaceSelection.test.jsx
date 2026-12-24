import * as React from 'react'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = { user: null }
const saveCustomModel = vi.fn()
const toast = { error: vi.fn(), success: vi.fn() }

vi.mock('../components/common/Layout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: state.user, isAnalyst: false, refreshUser: vi.fn() }) }))
vi.mock('../context/ToastContext', () => ({ useToast: () => toast }))
const genie = { actions: null, record: vi.fn() }
vi.mock('../genie/GenieProvider', () => ({
  useGenieState: (_id, _state, actions) => { genie.actions = actions },
  useGenie: () => ({ record: genie.record }),
}))
vi.mock('../api', () => ({
  domains: { customModels: () => Promise.resolve({ saved_models: [], published_models: [] }), saveCustomModel: (...a) => saveCustomModel(...a) },
}))

import FinanceWorkspaceSelection from './FinanceWorkspaceSelection'
import { DRIVERS } from '../lib/valueModel'

const completeProfile = () => ({
  company_name: 'Acme', company_nickname: 'ACM',
  financials: { drivers: Object.fromEntries(DRIVERS.map((d) => [d.key, 5])), adoption_pct: 60 },
})

const open = () =>
  render(
    <MemoryRouter initialEntries={['/finance-workspace']}>
      <Routes>
        <Route path="/finance-workspace" element={<FinanceWorkspaceSelection />} />
        <Route path="/company-profile" element={<div>PROFILE FORM</div>} />
        <Route path="/finance" element={<div>FINANCE</div>} />
      </Routes>
    </MemoryRouter>,
  )

const newWorkspace = async () => {
  fireEvent.click(await screen.findByText('New Workspace'))
}

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  saveCustomModel.mockResolvedValue({ workflow_id: 9 })
})

describe('New Workspace completion guard', () => {
  it('blocks a member with a skipped / incomplete profile and opens the Company Profile form', async () => {
    state.user = { role: 'data_architect', company_profile: null }
    open()
    await newWorkspace()
    fireEvent.click(screen.getByText('Are you a member of this organization?'))
    expect(toast.error).toHaveBeenCalledWith('Please complete your Company Profile first before creating a new workspace.')
    expect(await screen.findByText('PROFILE FORM')).toBeTruthy()
    expect(saveCustomModel).not.toHaveBeenCalled()
  })

  it('blocks a member whose saved profile still has a value driver at 0', async () => {
    const p = completeProfile()
    p.financials.drivers.wacc = 0
    state.user = { role: 'data_architect', company_profile: p }
    open()
    await newWorkspace()
    fireEvent.click(screen.getByText('Are you a member of this organization?'))
    expect(await screen.findByText('PROFILE FORM')).toBeTruthy()
  })

  it('lets a member with a complete profile create a workspace', async () => {
    state.user = { role: 'data_architect', company_profile: completeProfile() }
    open()
    await newWorkspace()
    fireEvent.click(screen.getByText('Are you a member of this organization?'))
    expect(saveCustomModel).not.toHaveBeenCalled() // the naming step comes first
    fireEvent.change(await screen.findByLabelText('Workspace name'), { target: { value: 'My_Own_Name' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    await waitFor(() => expect(saveCustomModel).toHaveBeenCalledTimes(1))
    expect(saveCustomModel.mock.calls[0][0].org_type).toBe('member')
    expect(saveCustomModel.mock.calls[0][0].name).toBe('My_Own_Name')
    expect(await screen.findByText('FINANCE')).toBeTruthy()
  })

  it('makes a consultant complete the client profile before the workspace can be created', async () => {
    state.user = { role: 'data_architect', company_profile: null } // own profile is irrelevant for a consultant
    open()
    await newWorkspace()
    fireEvent.click(screen.getByText('Are you a consultant to a different organization?'))
    expect(screen.getByTestId('client-profile-step')).toBeTruthy()
    expect(screen.queryByLabelText('Adoption ramp slider')).toBeNull() // no slider / headline cards in the client form
    expect(screen.queryByTestId('headline-cards')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Compute value' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/complete all fields/i)
    expect(saveCustomModel).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Client Co' } })
    fireEvent.change(screen.getByLabelText(/company nickname/i), { target: { value: 'CLI' } })
    DRIVERS.forEach((d) => fireEvent.change(screen.getByLabelText(d.label), { target: { value: '3' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Create workspace' }))
    await waitFor(() => expect(saveCustomModel).toHaveBeenCalledTimes(1))
    const body = saveCustomModel.mock.calls[0][0]
    expect(body.org_type).toBe('consultant')
    expect(body.client_company_profile.company_name).toBe('Client Co')
    expect(Object.keys(body.client_company_profile.financials.drivers).length).toBe(15)
  })

  it('Genie asked to create a workspace is blocked and redirected when the profile is incomplete', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      state.user = { role: 'data_architect', company_profile: null }
      open()
      await screen.findByText('New Workspace')
      genie.actions.createWorkspace()
      expect(genie.record).toHaveBeenCalledWith({ type: 'blocked' })
      expect(saveCustomModel).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(2000)
      expect(await screen.findByText('PROFILE FORM')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('Genie opens the New Workspace dialog when the profile is complete', async () => {
    state.user = { role: 'data_architect', company_profile: completeProfile() }
    open()
    await screen.findByText('New Workspace')
    React.act(() => genie.actions.createWorkspace())
    expect(await screen.findByTestId('org-type-step')).toBeTruthy()
  })
})
