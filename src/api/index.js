import http from './client'

const d = (r) => r.data

export const auth = {
  register: (b) => http.post('/auth/register', b).then(d),
  login: (b) => http.post('/auth/login', b).then(d),
  logout: () => http.post('/auth/logout').then(d),
  saveCompanyProfile: (body) => http.post('/auth/company-profile', body).then(d),
  me: () => http.get('/auth/me').then(d),
  searchCompanies: (q) => http.get('/company-search', { params: { q } }).then(d),
  // reads the company's official filings/website; slow (it fetches and reads documents), so a long timeout
  // mode 'web' = the same lookup plus the public web-search backup (only runs when the official result is incomplete)
  companyBaseline: (name, website, signal, mode) => http.get('/company-baseline', { params: { name, ...(website ? { website } : {}), ...(mode ? { mode } : {}) }, timeout: 90000, signal }).then(d),
}
export const apps = {
  list: () => http.get('/apps').then(d),
  subscribe: (app) => http.post('/apps/subscribe', { app }).then(d),
  unsubscribe: (app) => http.post('/apps/unsubscribe', { app }).then(d),
  select: (app) => http.post('/apps/select', { app }).then(d),
}
export const domains = {
  list: (q) => http.get('/domains', { params: q ? { q } : {} }).then(d),
  clientProfiles: () => http.get('/workspace/client-profiles').then(d),
  workspaceModels: () => http.get('/workspace/models').then(d),
  customModels: () => http.get('/workspace/custom-models').then(d),
  saveCustomModel: (body) => http.post('/workspace/custom-models/save', body).then(d),
  publishCustomModel: (body) => http.post('/workspace/custom-models/publish', body).then(d),
  deleteCustomModel: (name) => http.delete(`/workspace/custom-models/${encodeURIComponent(name)}`).then(d),
  workspaceJourney: (model) => http.get('/workspace/journey', { params: model ? { model } : {} }).then(d),
  workspaceReview: (model) => http.get('/workspace/review', { params: model ? { model } : {} }).then(d),
  workspaceFinalize: (body) => http.post('/workspace/finalize', body).then(d),
  syncCustomModels: () => Promise.resolve({ saved_models: [], published_models: [] }),
  workspaceDbStatus: (slug, opts = {}) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    const params = {}
    if (opts.wf) params.wf = opts.wf
    if (opts.model) params.model = opts.model
    return http.get(`/domains/${clean}/workspace-db-status`, { params }).then(d)
  },
  get: (slug) => http.get(`/domains/${slug}`).then(d),
  graph: (slug, neighbours = true, fresh = false, wf = null) => {
    const params = { neighbours: neighbours ? 1 : 0 }
    if (fresh) params.fresh = 1
    if (wf) params.wf = wf
    return http.get(`/domains/${slug}/graph`, { params }).then(d)
  },
  blocks: (slug) => http.get(`/domains/${slug}/blocks`).then(d),
  flows: (slug, model) => http.get(`/domains/${slug}/flows`, { params: model ? { model } : {} }).then(d),
  select: (slug) => http.post(`/domains/${slug}/select`).then(d),
  confirmBlocks: (slug, blocks) => http.post(`/domains/${slug}/blocks`, { blocks }).then(d),
  workflow: (slug, wf) => http.get(`/domains/${slug}/workflow`, { params: wf ? { wf } : {} }).then(d),
  reset: (slug) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    return http.post(`/domains/${clean}/reset`).then(d).catch(() => null)
  },
  resetWorkspace: () => http.post('/workspace/reset').then(d).catch(() => null),
}
export const ontology = {
  overviewGraph: (model) => http.get('/ontology/overview-graph', { params: model ? { model } : {} }).then(d),
  flow: (key, domain) => http.get(`/flows/${key}`, { params: domain ? { domain } : {} }).then(d),
  node: (key) => http.get(`/nodes/${key}`).then(d),
  search: (q, domain, scope) => http.get('/search', { params: { q, domain, scope } }).then(d),
}
export const chat = {
  get: (slug, wf = null) => http.get(`/domains/${slug}/conversation`, { params: wf ? { wf } : {} }).then(d),
  start: (slug, fresh = false, wf = null) => {
    const params = {}
    if (fresh) params.fresh = 1
    if (wf) params.wf = wf
    return http.post(`/domains/${slug}/conversation`, null, { params }).then(d)
  },
  answer: (slug, message) => http.post(`/domains/${slug}/conversation/answer`, { message }).then(d),
  message: (slug, message, node_key) => http.post(`/domains/${slug}/conversation/message`, { message, node_key }).then(d),
  askNode: (slug, node_key, question) => http.post(`/domains/${slug}/conversation/ask-node`, { node_key, question }).then(d),
  focus: (slug, node_key) => http.post(`/domains/${slug}/conversation/focus`, { node_key }).then(d),
  propose: (slug) => http.post(`/domains/${slug}/conversation/propose`).then(d),
  decision: (slug, action) => http.post(`/domains/${slug}/conversation/decision`, { action }).then(d),
}
export const graphs = {
  versions: (slug, wf) => http.get(`/domains/${slug}/versions`, { params: wf ? { wf } : {} }).then(d),
  versionGraph: (slug, n, wf) => http.get(`/domains/${slug}/versions/${n}/graph`, { params: wf ? { wf } : {} }).then(d),
  working: (slug) => http.get(`/domains/${slug}/working-graph`).then(d),
  graphHtml: (slug) => http.get(`/domains/${slug}/graph-html`).then(d),
  generateGraph: (slug, body) => http.post(`/domains/${slug}/generate-graph`, body).then(d),
  compare: (slug, from, to, wf) => http.get(`/domains/${slug}/compare`, { params: { from, to, ...(wf ? { wf } : {}) } }).then(d),
  proposals: (slug) => http.get(`/domains/${slug}/proposals`).then(d),
  decide: (slug, id, body) => http.post(`/domains/${slug}/proposals/${id}/decision`, body).then(d),
  finalization: (slug, wf) => http.get(`/domains/${slug}/finalization`, { params: wf ? { wf } : {} }).then(d),
  finalize: (slug, body) => http.post(`/domains/${slug}/finalize`, body).then(d),
  reopen: (slug) => http.post(`/domains/${slug}/reopen`).then(d),
  experience: (slug) => http.get(`/domains/${slug}/experience`).then(d),
}
export const files = {
  list: (slug, opts = {}) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    const params = {}
    if (opts?.stage) params.stage = opts.stage
    if (opts?.fresh) params.fresh = 1
    if (opts?.wf) params.wf = opts.wf
    return http.get(`/domains/${clean}/files`, { params }).then(d)
  },
  get: (id) => http.get(`/files/${id}`).then(d),
  remove: (id) => http.delete(`/files/${id}`).then(d),
  upload: (slug, file, onProgress, stage = 'business_data', opts = {}) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    const fd = new FormData()
    fd.append('file', file)
    fd.append('stage', stage)
    const params = { stage }
    if (opts?.wf) params.wf = opts.wf
    const headers = { 'Content-Type': 'multipart/form-data' }
    if (opts?.wf) headers['X-Workflow-Id'] = String(opts.wf)
    return http.post(`/domains/${clean}/files`, fd, {
      params,
      headers,
      timeout: 5 * 60 * 1000,
      onUploadProgress: (e) => onProgress && e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    }).then(d)
  },
  generate: (slug) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    return http.post(`/domains/${clean}/telemetry/generate`).then(d)
  },
  gapAnalysis: (slug, opts = {}) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    const params = {}
    if (opts.silent) params.silent = 1
    if (opts.wf) params.wf = opts.wf
    return http.get(`/domains/${clean}/telemetry/gap-analysis`, { params }).then(d)
  },
}
export const analyst = {
  chat: (wf, question, history) => http.post(`/published/${wf}/chat`, { question, history }, { timeout: 3 * 60 * 1000 }).then(d),
  benchmarks: (wf, refresh) => http.get(`/published/${wf}/benchmarks`, { params: refresh ? { refresh: 1 } : {}, timeout: 150000 }).then(d),
  kpis: (wf, refresh, asOf) => http.get(`/published/${wf}/kpis`, { params: { ...(refresh ? { refresh: 1 } : {}), ...(asOf ? { as_of: asOf } : {}) }, timeout: 5 * 60 * 1000 }).then(d),
  businessValue: (wf) => http.get(`/published/${wf}/business-value`).then(d),
  dashboard: (wf, refresh) => http.get(`/published/${wf}/dashboard`, { params: refresh ? { refresh: 1 } : {}, timeout: 5 * 60 * 1000 }).then(d),
}
export const evaluation = {
  summary: (slug) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    return http.get(`/domains/${clean}/evaluation`).then(d)
  },
  validate: (slug, prompt) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    return http.post(`/domains/${clean}/evaluation/validate`, { prompt }).then(d)
  },
  runBenchmark: (slug) => {
    const clean = (slug || '').replace(/_/g, '-').replace(/\s+/g, '-').toLowerCase()
    return http.post(`/domains/${clean}/evaluation/run-benchmark`).then(d)
  },
}
