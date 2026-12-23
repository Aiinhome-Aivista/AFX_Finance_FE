import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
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
const reply = (url) => Promise.resolve({ data: url.includes('company-profile')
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
    const item = await screen.findByText("Client's Company Profile")
    expect(item.closest('a')).toBeNull() // not a link to the user's own page
    fireEvent.click(item)
    const modal = await screen.findByTestId('client-profile-modal')
    await waitFor(() => expect(modal.querySelector('input').value).toBe('Client Co'))
    expect(modal.querySelector('input').disabled).toBe(true)
  })

  it('keeps the Own Company Profile entry when no workspace is open (e.g. the workspace list)', async () => {
    ss.set('afx_current_workspace', 'Client WS')
    await open('/finance/models')
    expect(await screen.findByText('Own Company Profile')).toBeTruthy()
    expect(screen.queryByText("Client's Company Profile")).toBeNull()
  })
})
