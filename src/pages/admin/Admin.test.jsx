// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} })
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} })

let authState = { user: { id: 1, role: 'admin', display_name: 'Ada', email: 'a@x.io' }, loading: false, logout: vi.fn() }
vi.mock('../../context/AuthContext', () => ({ useAuth: () => authState }))
vi.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'light', toggle: vi.fn() }) }))

const api = vi.hoisted(() => ({
  llmConnections: vi.fn(), createLlm: vi.fn(), updateLlm: vi.fn(), deleteLlm: vi.fn(), toggleLlm: vi.fn(), testLlm: vi.fn(),
  overview: vi.fn(), users: vi.fn(), createUser: vi.fn(), user: vi.fn(), updateUser: vi.fn(), deletePreview: vi.fn(), deleteUser: vi.fn(),
  workspaces: vi.fn(), workspace: vi.fn(), updateWorkspace: vi.fn(), deleteWorkspace: vi.fn(), purgeWorkspace: vi.fn(),
  assignments: vi.fn(), assign: vi.fn(), revoke: vi.fn(), audit: vi.fn(), settings: vi.fn(), updateSettings: vi.fn(),
  companies: vi.fn(), published: vi.fn(), publishedModel: vi.fn(),
}))
vi.mock('../../api/admin', () => ({ default: api, admin: api }))

import ProtectedRoute from '../../components/common/ProtectedRoute'
import AdminLayout from './AdminLayout'
import Dashboard from './Dashboard'
import { UsersList, UserDetail } from './Users'
import { WorkspaceDetail } from './Workspaces'
import Assignments from './Assignments'
import { AdminSettings } from './AuditAndSettings'
import LlmConfig from './LlmConfig'

const mount = (path, routes) => render(<MemoryRouter initialEntries={[path]}><Routes>{routes}</Routes></MemoryRouter>)
const shell = (children) => <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminLayout /></ProtectedRoute>}>{children}</Route>

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()) })
afterEach(cleanup)

describe('Admin routing', () => {
  it('non-admin roles are sent away from /admin', () => {
    authState = { ...authState, user: { id: 2, role: 'data_analyst' } }
    mount('/admin', <><Route path="/finance/models" element={<div>analyst home</div>} />{shell(<Route index element={<div>secret</div>} />)}</>)
    expect(screen.getByText('analyst home')).toBeTruthy()
    expect(screen.queryByText('secret')).toBeNull()
    authState = { ...authState, user: { id: 1, role: 'admin', display_name: 'Ada', email: 'a@x.io' } }
  })

  it('shows every admin section in the navigation', () => {
    api.overview.mockReturnValue(new Promise(() => {}))
    mount('/admin', shell(<Route index element={<Dashboard />} />))
    for (const n of ['Dashboard', 'User Management', 'Company Management', 'Workspace Management', 'Published Models', 'Model Assignments', 'Audit Logs', 'Admin Settings']) expect(screen.getAllByText(n).length).toBeGreaterThan(0)
  })
})

describe('Dashboard', () => {
  it('renders real counts and warns when the schema is not installed', async () => {
    api.overview.mockResolvedValue({ schema_ready: false, users: { total: 7, active: 6, architects: 3, analysts: 3, admins: 1 }, workspaces: { total: 4, active: 4, published: 2, unpublished_or_draft: 2 },
      analysts: { with_models: 1, unassigned: 2 }, registrations_by_day: [], recent_activity: [], failed_or_pending: [] })
    mount('/admin', <Route path="/admin" element={<Dashboard />} />)
    expect(await screen.findByText('Total users')).toBeTruthy()
    expect(screen.getByText('7')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('admin_panel_schema.sql')
  })
  it('shows an error with retry', async () => {
    api.overview.mockRejectedValue(new Error('boom'))
    mount('/admin', <Route path="/admin" element={<Dashboard />} />)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Try again')).toBeTruthy()
  })
})

describe('Users', () => {
  it('lists users and shows the empty state', async () => {
    api.users.mockResolvedValueOnce({ items: [{ id: 5, name: 'Bo', email: 'bo@x.io', role: 'data_analyst', status: 'active', workspaces: 0, assigned_models: 2 }], total: 1, page: 1, page_size: 25 })
    mount('/u', <Route path="/u" element={<UsersList />} />)
    expect(await screen.findByText('Bo')).toBeTruthy()
    cleanup()
    api.users.mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 25 })
    mount('/u', <Route path="/u" element={<UsersList />} />)
    expect(await screen.findByText('No users match')).toBeTruthy()
  })

  it('creates a user from the dialog', async () => {
    api.users.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 })
    api.createUser.mockResolvedValue({ id: 8 })
    mount('/admin/users', <><Route path="/admin/users" element={<UsersList />} /><Route path="/admin/users/:id" element={<div>new user page</div>} /></>)
    fireEvent.click(await screen.findByText('Create user'))
    expect(screen.getByText('Create').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'New One' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'n@x.io' } })
    fireEvent.change(screen.getByLabelText('Initial password'), { target: { value: 'abcdefg1' } })
    expect(screen.getByLabelText('Initial password').type).toBe('password')
    fireEvent.click(screen.getByLabelText('Show password'))
    expect(screen.getByLabelText('Initial password').type).toBe('text')
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'data_analyst' } })
    fireEvent.click(screen.getByText('Create'))
    await waitFor(() => expect(api.createUser).toHaveBeenCalledWith({ display_name: 'New One', email: 'n@x.io', password: 'abcdefg1', role: 'data_analyst' }))
    expect(await screen.findByText('new user page')).toBeTruthy()
  })

  const detail = { id: 5, name: 'Bo', email: 'bo@x.io', role: 'data_architect', status: 'active', company: null, workspace_list: [{ id: 9, name: 'W1', state: 'published' }], assigned_model_list: [], activity: [] }

  it('changing a role needs confirmation and surfaces the server refusal', async () => {
    api.user.mockResolvedValue(detail)
    api.updateUser.mockRejectedValue({ response: { data: { error: { message: 'This architect still owns workspaces.' } } } })
    mount('/admin/users/5', <Route path="/admin/users/:id" element={<UserDetail />} />)
    fireEvent.change(await screen.findByLabelText('Change role'), { target: { value: 'data_analyst' } })
    expect(api.updateUser).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Confirm'))
    expect((await screen.findAllByText(/still owns workspaces/)).length).toBeGreaterThan(0)
  })

  it('delete requires choosing what happens to workspaces and typing the email', async () => {
    api.user.mockResolvedValue(detail)
    api.users.mockResolvedValue({ items: [{ id: 6, name: 'Cy', email: 'cy@x.io' }], total: 1, page: 1, page_size: 100 })
    api.deletePreview.mockResolvedValue({ workspaces: [{ id: 9, name: 'W1' }], published_models: [{ id: 9 }], analyst_assignments_on_their_models: 3, their_own_assignments: 0, will_happen: ['x'], needs_workspace_decision: true })
    api.deleteUser.mockResolvedValue({ ok: true })
    mount('/admin/users/5', <><Route path="/admin/users" element={<div>users page</div>} /><Route path="/admin/users/:id" element={<UserDetail />} /></>)
    fireEvent.click(await screen.findByText('Delete…'))
    const btn = await screen.findByText('Delete user')
    expect(btn.disabled).toBe(true)
    fireEvent.click(await screen.findByLabelText(/Keep them under my admin account/))
    fireEvent.change(screen.getByLabelText('Confirm email'), { target: { value: 'bo@x.io' } })
    await waitFor(() => expect(screen.getByText('Delete user').disabled).toBe(false))
    fireEvent.click(screen.getByText('Delete user'))
    await waitFor(() => expect(api.deleteUser).toHaveBeenCalledWith(5, expect.objectContaining({ workspace_action: 'keep_with_admin', confirm_email: 'bo@x.io' })))
    expect(await screen.findByText('users page')).toBeTruthy()
  })
})

describe('Workspace deletion', () => {
  const ws = { id: 9, name: 'Acme', company: 'Acme Ltd', owner: 'Own', owner_email: 'o@x.io', owner_id: 2, state: 'deleted', stage: 'Finalized', kg: { kg1: true, kg2: true, kg3: false, kg4: false, final: false },
    architects: [], assigned_analysts: [], workflows: [], graph_versions: [], files: [], activity: [], dependencies: { workflows: 1, graph_versions: 2, files: 3, analyst_assignments: 0 } }
  it('permanent delete only after typing the exact name', async () => {
    api.workspace.mockResolvedValue(ws)
    api.purgeWorkspace.mockResolvedValue({ ok: true })
    mount('/admin/workspaces/9', <><Route path="/admin/workspaces" element={<div>ws list</div>} /><Route path="/admin/workspaces/:id" element={<WorkspaceDetail />} /></>)
    fireEvent.click(await screen.findByText('Delete permanently…'))
    expect(screen.getByText('Delete forever').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Confirm workspace name'), { target: { value: 'Acme' } })
    fireEvent.click(screen.getByText('Delete forever'))
    await waitFor(() => expect(api.purgeWorkspace).toHaveBeenCalledWith('9', { confirm_name: 'Acme' }))
  })
})

describe('Assignments', () => {
  const data = { items: [], total: 0, page: 1, page_size: 25, analysts: [{ id: 3, name: 'Ann', email: 'ann@x.io', models: 0 }], available_models: [{ id: 9, name: 'Acme', company: 'Acme Ltd', analysts: 0 }] }
  it('assigns only published models to chosen analysts', async () => {
    api.assignments.mockResolvedValue(data)
    api.assign.mockResolvedValue({ created: [1], skipped_duplicates: [] })
    mount('/a', <Route path="/a" element={<Assignments />} />)
    const sel = await screen.findByLabelText('Published model')
    expect(screen.getByText('Assign').disabled).toBe(true)
    fireEvent.change(sel, { target: { value: '9' } })
    fireEvent.click(screen.getByLabelText(/Ann/))
    fireEvent.click(screen.getByText('Assign'))
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith({ workspace_id: 9, analyst_ids: [3] }))
    expect(await screen.findByText(/Assigned to 1 analyst/)).toBeTruthy()
  })
  it('removing access asks first', async () => {
    api.assignments.mockResolvedValue({ ...data, items: [{ id: 4, workspace_id: 9, model: 'Acme', analyst: 'Ann', analyst_email: 'ann@x.io', status: 'active', assigned_at: '2026-01-01 10:00:00', assigned_by: 'Ada' }] })
    api.revoke.mockResolvedValue({ ok: true })
    mount('/a', <Route path="/a" element={<Assignments />} />)
    fireEvent.click(await screen.findByText('Remove access'))
    expect(api.revoke).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByText('Remove access').pop())
    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith(4))
  })
})

describe('Settings', () => {
  it('toggles a setting through the API', async () => {
    api.settings.mockResolvedValue({ analyst_assignment_enforced: false, architect_workspace_restriction: false })
    api.updateSettings.mockResolvedValue({ analyst_assignment_enforced: true, architect_workspace_restriction: false })
    mount('/s', <Route path="/s" element={<AdminSettings />} />)
    fireEvent.click(await screen.findByLabelText('Require assignment for Data Analysts'))
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({ analyst_assignment_enforced: true }))
  })
})

describe('LLM connections', () => {
  const one = { id: 1, name: 'Local Ollama', active: false, mode: 'local', provider: 'ollama', model: 'm1', base_url: 'http://h', timeout: 60, api_key_set: true, api_key_masked: 'sk-a…op' }
  const two = { id: 2, name: 'OpenRouter', active: true, mode: 'openrouter', provider: 'openai_compatible', model: 'mistral', base_url: 'https://o/v1', timeout: 180, api_key_set: true, api_key_masked: 'sk-o…a7' }
  const list = (items) => ({ items, modes: ['local', 'openrouter'], providers: ['ollama', 'openai_compatible', 'none'] })

  it('shows each connection from the database with Edit and Delete, and an empty state', async () => {
    api.llmConnections.mockResolvedValueOnce(list([one, two]))
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    expect(await screen.findByText('Local Ollama')).toBeTruthy()
    expect(screen.getAllByLabelText('Edit').length).toBe(2)
    expect(screen.getAllByLabelText('Delete').length).toBe(2)
    expect(screen.queryByText(/sk-live/)).toBeNull()
    cleanup()
    api.llmConnections.mockResolvedValueOnce(list([]))
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    expect(await screen.findByText(/No connections yet/)).toBeTruthy()
  })

  it('adds a connection and the list updates without a reload', async () => {
    api.llmConnections.mockResolvedValue(list([]))
    api.createLlm.mockResolvedValue(list([one]))
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    fireEvent.click(await screen.findByText('+ Add Connection'))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Local Ollama' } })
    expect(screen.getByLabelText('Provider').tagName).toBe('INPUT')   // free text, not a dropdown
    fireEvent.change(screen.getByLabelText('Provider'), { target: { value: 'groq' } })
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'm1' } })
    fireEvent.change(screen.getByLabelText('Base URL'), { target: { value: 'http://h' } })
    fireEvent.click(screen.getByLabelText('Show API key'))
    expect(screen.getByLabelText('API key').type).toBe('text')
    fireEvent.click(screen.getByText('Add'))
    await waitFor(() => expect(api.createLlm).toHaveBeenCalledWith(expect.objectContaining({ name: 'Local Ollama', provider: 'groq', model: 'm1', base_url: 'http://h' })))
    expect(await screen.findByText('Connection added.')).toBeTruthy()
    expect(await screen.findByText('Local Ollama')).toBeTruthy()
    expect(api.llmConnections).toHaveBeenCalledTimes(1) // list came from the create response, no refetch needed
  })

  it('edits, activates and deletes (confirm first; warns when deleting the active one)', async () => {
    api.llmConnections.mockResolvedValue(list([one, two]))
    api.updateLlm.mockResolvedValue(list([{ ...one, model: 'm2' }, two]))
    api.toggleLlm.mockResolvedValue(list([{ ...one, model: 'm2', active: true }, { ...two, active: false }]))
    api.deleteLlm.mockResolvedValue(list([{ ...one, model: 'm2', active: true }]))
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    fireEvent.click((await screen.findAllByLabelText('Edit'))[0])
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'm2' } })
    fireEvent.click(screen.getByText('Save changes'))
    await waitFor(() => expect(api.updateLlm).toHaveBeenCalledWith(1, expect.objectContaining({ model: 'm2', name: 'Local Ollama' })))
    expect(await screen.findByText('m2')).toBeTruthy()
    expect(screen.queryByText('Active')).toBeNull()      // no Active / Inactive text, only switches
    expect(screen.queryByText('Inactive')).toBeNull()
    const sw = await screen.findByLabelText('Use Local Ollama')
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByLabelText('Use OpenRouter').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(sw)
    await waitFor(() => expect(api.toggleLlm).toHaveBeenCalledWith(1, true))
    await waitFor(() => expect(screen.getByLabelText('Use OpenRouter').getAttribute('aria-checked')).toBe('false'))  // others turn off at once
    expect(screen.getByLabelText('Use Local Ollama').getAttribute('aria-checked')).toBe('true')
    fireEvent.click((await screen.findAllByLabelText('Delete'))[1])
    expect(api.deleteLlm).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByText('Delete').pop())
    await waitFor(() => expect(api.deleteLlm).toHaveBeenCalledWith(2))
  })

  it('warns before deleting the active connection', async () => {
    api.llmConnections.mockResolvedValue(list([two]))
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    fireEvent.click(await screen.findByLabelText('Delete'))
    expect(screen.getByText(/runs without an LLM/)).toBeTruthy()
  })

  it('shows a failed connection test with its reason', async () => {
    api.llmConnections.mockResolvedValue(list([one]))
    api.testLlm.mockResolvedValue({ ok: false, error: 'LLM request failed: refused' })
    mount('/l', <Route path="/l" element={<LlmConfig />} />)
    fireEvent.click(await screen.findByLabelText('Test'))
    expect((await screen.findByRole('alert')).textContent).toContain('refused')
  })
})
