import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const get = vi.fn()
vi.mock('../../api/client', () => ({ default: { get: (...a) => get(...a) } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { display_name: 'Ann', email: 'a@x.com', role: 'data_architect' }, isAnalyst: false, logout: vi.fn() }) }))
vi.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'dark', toggle: vi.fn() }) }))
vi.mock('./ChevronTracker', () => ({ default: () => null }))
vi.mock('./DomainJourneyTracker', () => ({ default: () => null }))
const ss = new Map()
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
vi.stubGlobal('sessionStorage', { getItem: (k) => (ss.has(k) ? ss.get(k) : null), setItem: (k, v) => ss.set(k, String(v)), removeItem: (k) => ss.delete(k) })

import Layout from './Layout'
import { resetWorkspaceAccess } from '../../lib/useWorkspaceAccess'
import { resetWorkspaceCompany } from '../../lib/useWorkspaceCompany'

const fin = { drivers: { revenue: 500 }, adoption_pct: 60 }
const reply = (url) => Promise.resolve({ data: url.includes('client-profiles')
  ? { my_profile: [], client_profiles: ss.get('afx_current_workspace') === 'Client WS' ? [{ company_name: 'Client Co', workspace_id: 5, workspace_name: 'Client WS', workflow_id: 9 }] : [] }
  : url.includes('company-profile')
  ? (ss.get('afx_current_workspace') === 'Client WS'
    ? { mode: 'client', workspace_name: 'Client WS', company_profile: { company_name: 'Client Co', company_nickname: 'CLI', financials: fin } }
    : { mode: 'own', workspace_name: 'Own WS', company_profile: null })
  : { read_only: false } })

beforeEach(() => { ss.clear(); resetWorkspaceAccess(); resetWorkspaceCompany(); get.mockImplementation(reply) })
afterEach(cleanup)

const open = async (path = '/finance') => {
  render(<MemoryRouter initialEntries={[path]}><Layout>x</Layout></MemoryRouter>)
  fireEvent.click(screen.getByTestId('profile-dropdown-btn'))
}

describe('profile menu follows the open workspace', () => {
  it('shows "Own Company Profile" (own page) for a workspace created with the user\'s own profile', async () => {
    ss.set('afx_current_workspace', 'Own WS')
    await open()
    const link = await screen.findByText('Own Company Profile')
    expect(link.closest('a').getAttribute('href')).toBe('/company-profile')
    expect(screen.queryByText("Client's Company Profile")).toBeNull()
  })

  it('shows "Client\'s Company Profile" and opens that workspace\'s client data, not the user\'s own', async () => {
    ss.set('afx_current_workspace', 'Client WS')
    await open()
    const item = await screen.findByLabelText("View this client's profile")
    expect(item.closest('a')).toBeNull() // not a link to the user's own page
    fireEvent.click(item)
    const modal = await screen.findByTestId('client-profile-modal')
    await waitFor(() => expect(modal.querySelector('input').value).toBe('Client Co'))
    expect(modal.querySelector('input').disabled).toBe(true)
  })

  it('offers the client-profile view only inside a client workspace (not on the workspace list)', async () => {
    ss.set('afx_current_workspace', 'Client WS')
    await open('/finance/models')
    expect(await screen.findByText('Client Co')).toBeTruthy()
    expect(screen.queryByLabelText("View this client's profile")).toBeNull()
  })
})


describe('profile dropdown: companies under the profile type chosen at workspace creation', () => {
  const mine = [{ company_name: 'Own Co Pvt Ltd', workspace_id: 10, workspace_name: 'Own WS 2', workflow_id: 300, slug: 'planning-budgeting-forecasting' }]
  const clients = [
    { company_name: 'JK Tyre & Industries Ltd', workspace_id: 11, workspace_name: 'JK WS', workflow_id: 301, slug: 'planning-budgeting-forecasting' },
    { company_name: 'Tata Steel Ltd', workspace_id: 12, workspace_name: 'Tata WS', workflow_id: 302, slug: 'planning-budgeting-forecasting' },
  ]
  let payload
  const Where = () => { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div> }
  const openMenu = () => {
    render(<MemoryRouter initialEntries={['/finance/models']}><Routes><Route path="*" element={<><Layout>x</Layout><Where /></>} /></Routes></MemoryRouter>)
    fireEvent.click(screen.getByTestId('profile-dropdown-btn'))
  }
  beforeEach(() => {
    payload = { my_profile: mine, client_profiles: clients }
    get.mockImplementation((url) => (url.includes('client-profiles') ? Promise.resolve({ data: payload }) : reply(url)))
  })

  it('lists each company only under its own profile type, with no redundant nested labels', async () => {
    openMenu()
    expect(await screen.findByText('Own Co Pvt Ltd')).toBeTruthy()
    expect(screen.getByTestId('section-My Profile').textContent).toBe('Own Co Pvt Ltd')
    const c = screen.getByTestId("section-Client's Company Profile")
    expect(c.textContent).toContain('JK Tyre & Industries Ltd')
    expect(c.textContent).toContain('Tata Steel Ltd')
    expect(c.textContent).not.toContain('Own Co')
    expect(screen.queryByText('Personal Information')).toBeNull()
    expect(screen.queryByText(/^Client Profiles/)).toBeNull()
  })

  it('shows only the sections that have workspaces', async () => {
    payload = { my_profile: [], client_profiles: clients }
    openMenu()
    await screen.findByText('Tata Steel Ltd')
    expect(screen.queryByText('My Profile')).toBeNull()
    cleanup()
    payload = { my_profile: mine, client_profiles: [] }
    openMenu()
    await screen.findByText('Own Co Pvt Ltd')
    expect(screen.queryByText("Client's Company Profile")).toBeNull()
    cleanup()
    payload = { my_profile: [], client_profiles: [] }
    openMenu()
    expect(await screen.findByText('Own Company Profile')).toBeTruthy()           // nothing created yet: the profile page stays reachable
    expect(screen.queryByText('My Profile')).toBeNull()
  })

  it('the two sections collapse and expand independently', async () => {
    openMenu()
    await screen.findByText('Own Co Pvt Ltd')
    fireEvent.click(screen.getByText('My Profile'))
    expect(screen.queryByText('Own Co Pvt Ltd')).toBeNull()
    expect(screen.getByText('Tata Steel Ltd')).toBeTruthy()                        // the other section is untouched
    fireEvent.click(screen.getByText("Client's Company Profile"))
    expect(screen.queryByText('Tata Steel Ltd')).toBeNull()
    fireEvent.click(screen.getByText('My Profile'))
    expect(screen.getByText('Own Co Pvt Ltd')).toBeTruthy()
  })

  it('clicking a company opens its workspace', async () => {
    openMenu()
    fireEvent.click(await screen.findByText('Tata Steel Ltd'))
    expect(screen.getByTestId('where').textContent).toBe('/finance?model=Tata%20WS&wf=302')
    expect(ss.get('afx_current_workspace')).toBe('Tata WS')
  })

  it('a newly created workspace shows up the next time the menu opens', async () => {
    openMenu()
    await screen.findByText('Tata Steel Ltd')
    fireEvent.click(screen.getByTestId('profile-dropdown-btn'))
    payload = { my_profile: mine, client_profiles: [...clients, { company_name: 'ITC Ltd', workspace_id: 13, workspace_name: 'ITC WS', workflow_id: 303 }] }
    fireEvent.click(screen.getByTestId('profile-dropdown-btn'))
    expect(await screen.findByText('ITC Ltd')).toBeTruthy()
  })

  it('shows an error state', async () => {
    get.mockImplementation((url) => (url.includes('client-profiles') ? Promise.reject(new Error('x')) : reply(url)))
    openMenu()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Couldn't load/)
  })
})
