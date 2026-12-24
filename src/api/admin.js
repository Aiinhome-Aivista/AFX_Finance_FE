import http from './client'

const d = (r) => r.data
const clean = (p) => Object.fromEntries(Object.entries(p || {}).filter(([, v]) => v !== '' && v != null))

/** Admin Panel API. Every endpoint is admin-only on the server; the UI never decides authorization. */
export const admin = {
  overview: () => http.get('/admin/overview').then(d),
  users: (p) => http.get('/admin/users', { params: clean(p) }).then(d),
  createUser: (body) => http.post('/admin/users', body).then(d),
  user: (id) => http.get(`/admin/users/${id}`).then(d),
  updateUser: (id, body) => http.patch(`/admin/users/${id}`, body).then(d),
  deletePreview: (id) => http.get(`/admin/users/${id}/delete-preview`).then(d),
  deleteUser: (id, body) => http.delete(`/admin/users/${id}`, { data: body }).then(d),
  companies: (p) => http.get('/admin/companies', { params: clean(p) }).then(d),
  workspaces: (p) => http.get('/admin/workspaces', { params: clean(p) }).then(d),
  workspace: (id) => http.get(`/admin/workspaces/${id}`).then(d),
  updateWorkspace: (id, body) => http.patch(`/admin/workspaces/${id}`, body).then(d),
  deleteWorkspace: (id, body) => http.delete(`/admin/workspaces/${id}`, { data: body }).then(d),
  purgeWorkspace: (id, body) => http.delete(`/admin/workspaces/${id}/permanent`, { data: body }).then(d),
  published: (p) => http.get('/admin/published-models', { params: clean(p) }).then(d),
  publishedModel: (id) => http.get(`/admin/published-models/${id}`).then(d),
  assignments: (p) => http.get('/admin/assignments', { params: clean(p) }).then(d),
  assign: (body) => http.post('/admin/assignments', body).then(d),
  revoke: (id) => http.delete(`/admin/assignments/${id}`).then(d),
  audit: (p) => http.get('/admin/audit-logs', { params: clean(p) }).then(d),
  llmConnections: () => http.get('/admin/llm-connections').then(d),
  createLlm: (body) => http.post('/admin/llm-connections', body).then(d),
  updateLlm: (id, body) => http.put(`/admin/llm-connections/${id}`, body).then(d),
  deleteLlm: (id) => http.delete(`/admin/llm-connections/${id}`).then(d),
  toggleLlm: (id, is_active) => http.patch(`/admin/llm-connections/${id}/toggle`, { is_active }).then(d),
  deactivateLlm: () => http.post('/admin/llm-connections/deactivate').then(d),
  testLlm: (body) => http.post('/admin/llm-connections/test', body, { timeout: 90000 }).then(d),
  settings: () => http.get('/admin/settings').then(d),
  updateSettings: (body) => http.patch('/admin/settings', body).then(d),
}

export default admin
