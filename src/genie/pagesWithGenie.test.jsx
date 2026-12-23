// @vitest-environment jsdom
// [GENIE | Created 2026-12-08 17:35 IST (+05:30)] regression: pages that publish state to Genie must survive their
// loading -> loaded re-render. A Genie hook placed after an early `return` blanked /finance/models.
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DRIVERS } from '../lib/valueModel'
import { GenieProvider } from './GenieProvider'
import FinanceWorkspaceSelection from '../pages/FinanceWorkspaceSelection'

const profile = {
  company_name: 'Acme', company_nickname: 'ACM',
  financials: { drivers: Object.fromEntries(DRIVERS.map((d) => [d.key, 5])) },
}
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, role: 'data_architect', company_profile: profile }, role: 'data_architect', isAnalyst: false, isArchitect: true, logout: vi.fn() }),
}))
vi.mock('../context/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../components/common/Layout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../api', () => ({
  domains: {
    customModels: () => Promise.resolve({ saved_models: [{ name: 'FY27_Plan', savedAt: '2026-12-01' }], published_models: [] }),
  },
}))

const store = new Map()
vi.stubGlobal('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
})

afterEach(cleanup)

describe('pages with Genie', () => {
  it('/finance/models renders after loading (no hook-order crash) and Genie sees its state', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <MemoryRouter initialEntries={['/finance/models']}>
        <GenieProvider>
          <FinanceWorkspaceSelection />
        </GenieProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText('FY27 Plan')).toBeTruthy()
    expect(screen.getAllByText('New Workspace').length).toBeGreaterThan(0)
    // Genie got the published page state: the page auto-selects the most recent model -> next step is "Click Go"
    // (the panel is closed by default; opening it shows the page Genie is watching)
    fireEvent.pointerDown(screen.getByLabelText('Open Genie'), { clientX: 1, clientY: 1, pointerId: 1 })
    fireEvent.pointerUp(screen.getByLabelText('Open Genie'), { clientX: 1, clientY: 1, pointerId: 1 })
    expect((await screen.findByRole('dialog')).textContent).toMatch(/Watching:/)
    expect(errors.mock.calls.some((c) => String(c[0]).includes('Rendered more hooks'))).toBe(false)
    errors.mockRestore()
  })
})
