/**
 * Genie engine — context-aware guidance for the whole application.
 *
 * [GENIE | Created 2026-12-08 17:10 IST (+05:30)]
 *
 * Pure functions (no React / DOM) so behaviour is predictable and unit-testable:
 *   detectPage(pathname, search)                 -> which screen the user is on
 *   computeGuidance({ page, role, pageState })   -> journey, the single next step, hint, tips, tour
 *   acknowledge(event, ctx)                      -> a short real-time reaction to what the user just did
 *
 * Targets refer to elements marked data-genie="<target>". Pages publish their live state with useGenieState().
 */
import { buildBusinessInputGuide } from '../lib/genieGuide'

// --------------------------------------------------------------------------------------------- pages
export const PAGES = {
  'model-selection': 'Business Area Selection',
  'workspace-selection': 'Workspace',
  'finance-landing': 'Template',
  domain: 'Business & Data Input',
  review: 'Review',
  twin: 'Knowledge Graph',
  'analyst-dashboard': 'Dashboard',
  fmcg: 'FMCG Workspace',
  other: 'AgentForgeX',
}

export function detectPage(pathname = '/', search = '') {
  const p = pathname.replace(/\/+$/, '') || '/'
  const parts = p.split('/').filter(Boolean)
  if (p === '/login' || p === '/register') return { id: 'auth' }
  if (p === '/apps') return { id: 'model-selection' }
  if (p === '/finance/models') return { id: 'workspace-selection' }
  if (p === '/finance') return { id: 'finance-landing' }
  if (p === '/fmcg' || p === '/supply-chain') return { id: 'fmcg' }
  if (parts[0] === 'finance' && parts[1]) {
    const slug = parts[1]
    const sub = parts[2]
    if (sub === 'finalize') return { id: 'review', slug }
    if (sub === 'twin') return { id: 'twin', slug }
    if (sub === 'dashboard') return { id: 'analyst-dashboard', slug }
    const mode = new URLSearchParams(search).get('mode')
    return { id: 'domain', slug, mode: mode === 'upload' ? 'upload' : mode === 'gap' ? 'gap' : 'business' }
  }
  return { id: 'other' }
}

// --------------------------------------------------------------------------------------------- journey
const ARCHITECT_JOURNEY = [
  { id: 'area', label: 'Area', pages: ['model-selection'] },
  { id: 'workspace', label: 'Workspace', pages: ['workspace-selection'] },
  { id: 'template', label: 'Template', pages: ['finance-landing'] },
  { id: 'business', label: 'Business', pages: ['domain:business'] },
  { id: 'data', label: 'Data', pages: ['domain:upload', 'domain:gap'] },
  { id: 'review', label: 'Review', pages: ['review'] },
  { id: 'twin', label: 'Graph', pages: ['twin'] },
]
const ANALYST_JOURNEY = [
  { id: 'area', label: 'Area', pages: ['model-selection'] },
  { id: 'workspace', label: 'Model', pages: ['workspace-selection'] },
  { id: 'insights', label: 'Insights', pages: ['twin', 'analyst-dashboard'] },
]

export function journeyFor(page, role) {
  const list = role === 'data_analyst' ? ANALYST_JOURNEY : ARCHITECT_JOURNEY
  const key = page.id === 'domain' ? `domain:${page.mode}` : page.id
  const idx = list.findIndex((j) => j.pages.includes(key))
  return list.map((j, i) => ({ id: j.id, label: j.label, status: idx < 0 ? 'todo' : i < idx ? 'done' : i === idx ? 'current' : 'todo' }))
}

// --------------------------------------------------------------------------------------------- per-page rules
function modelSelection(s = {}, role) {
  const subscribed = s.subscribed || []
  const tips = [
    { q: 'What is a business area?', a: 'A ready-made knowledge model for one part of the business, such as Finance or FMCG.', target: 'available-list' },
    { q: 'Why can’t I click Go?', a: 'Go becomes active once you click a business area in “Subscribed Business Areas”.', target: 'go-button' },
    { q: 'How do I remove an area?', a: 'Click it in “Subscribed Business Areas”, then use the ← arrow.', target: 'unsubscribe-arrow' },
  ]
  const tour = [
    { target: 'available-list', title: 'Available business areas', text: 'All the business areas you can work with.' },
    { target: 'subscribe-arrow', title: 'Add it to your list', text: 'Select an area on the left, then click this arrow.' },
    { target: 'subscribed-list', title: 'Your business areas', text: 'Areas you have added. Click one to choose it.' },
    { target: 'go-button', title: 'Open it', text: 'Click Go to open the chosen area.' },
  ]
  let step
  if (s.selectedSubscribed) {
    step = { id: 'ms-go', title: 'Click Go', text: 'You’ve chosen a business area. Click the green Go button to open it.', target: 'go-button', actions: [{ label: 'Show me', target: 'go-button', primary: true }] }
  } else if (role !== 'data_analyst' && s.selectedAvailable && !subscribed.includes(s.selectedAvailable)) {
    step = { id: 'ms-subscribe', title: 'Move it to your list', text: 'Click the → arrow in the middle to add the selected area to “Subscribed Business Areas”.', target: 'subscribe-arrow', actions: [{ label: 'Show me the arrow', target: 'subscribe-arrow', primary: true }] }
  } else if (subscribed.length) {
    step = { id: 'ms-pick', title: 'Choose your business area', text: 'Click a business area (for example Finance) in “Subscribed Business Areas” on the right.', target: 'subscribed-list', actions: [{ label: 'Show me', target: 'subscribed-list', primary: true }] }
  } else {
    step = { id: 'ms-select', title: 'Pick a business area to work on', text: 'Click Finance (or FMCG) in “Available Business Areas” on the left.', target: 'available-list', actions: [{ label: 'Show me', target: 'available-list', primary: true }] }
  }
  return { step, tips, tour }
}

function workspaceSelection(s = {}, role) {
  const tips = [
    { q: 'What is a workspace?', a: 'Your own copy of a model, where your changes are saved. You can have several.', target: 'my-models' },
    { q: 'What is “Published”?', a: 'A finished model that analysts can use. Publish a model with the arrow after you’ve finished it.', target: 'published-models' },
    { q: 'How do I start fresh?', a: s.profileComplete === false ? 'First complete your Company Profile, then click “New Workspace” and give it a name.' : 'Click “New Workspace” and give it a name.', target: 'new-workspace' },
  ]
  const tour = [
    { target: 'new-workspace', title: 'Start something new', text: 'Create a fresh workspace here.' },
    { target: 'my-models', title: 'Your workspaces', text: 'Workspaces you are working on. Click one to choose it.' },
    { target: 'published-models', title: 'Published workspaces', text: 'Finished workspaces that are ready to use.' },
    { target: 'go-button', title: 'Open', text: 'Click Go to open the chosen model.' },
  ]
  let step
  if (role !== 'data_analyst' && s.profileComplete === false && !s.newModalOpen) {
    // Completion guard: no new workspace until the user's own Company Profile is complete (name, nickname, 15 drivers > 0).
    step = { id: 'ws-profile', title: 'Complete your Company Profile first', text: 'You need to complete your Company Profile before creating a new workspace.', actions: [{ label: 'Go to Company Profile →', action: 'goToProfile', primary: true }, { label: 'Create a workspace', action: 'createWorkspace' }] }
  } else if (s.newModalOpen) {
    step = { id: 'ws-name', title: 'Name your workspace', text: 'Type a short name (for example “FY27 Planning”), then click “Create Workspace”.', target: 'new-workspace-name', actions: [{ label: 'Show me', target: 'new-workspace-name', primary: true }] }
  } else if (s.selected) {
    step = { id: 'ws-go', title: 'Click Go', text: `You picked “${s.selected}”. Click Go to open it.`, target: 'go-button', actions: [{ label: 'Show me', target: 'go-button', primary: true }] }
  } else if (role === 'data_analyst') {
    step = { id: 'ws-analyst', title: 'Pick a published workspace', text: 'Click a workspace under “Published Workspaces”, then click Go.', target: 'published-models', actions: [{ label: 'Show me', target: 'published-models', primary: true }] }
  } else if (!s.myCount && !s.publishedCount) {
    step = { id: 'ws-new', title: 'Create your first workspace', text: 'Click “New Workspace” to start building your own model.', target: 'new-workspace', actions: [{ label: 'Show me', target: 'new-workspace', primary: true }, { label: 'Create a workspace', action: 'createWorkspace' }] }
  } else {
    step = { id: 'ws-pick', title: 'Open a model or start a new one', text: 'Click one of your models to continue where you left off, or click “New Workspace”.', target: 'my-models', actions: [{ label: 'Show my workspaces', target: 'my-models', primary: true }, { label: 'Create a workspace', action: 'createWorkspace' }] }
  }
  return { step, tips, tour }
}

function financeLanding() {
  return {
    step: { id: 'fl-domain', title: 'Choose a finance area to customise', text: 'Click one of the area tabs, for example “F1 Planning, Budgeting & Forecasting”. You’ll then answer a few questions about how your business works.', target: 'domain-tabs', actions: [{ label: 'Show me the tabs', target: 'domain-tabs', primary: true }] },
    tips: [
      { q: 'What am I looking at?', a: 'The standard finance model: every box is a business item and lines show how they connect.', target: 'landing-graph' },
      { q: 'Which area should I pick?', a: 'Start with the area your team works in most, for example Planning or Reporting.', target: 'domain-tabs' },
    ],
    tour: [
      { target: 'stepper', title: 'Your progress', text: 'You’re at “Template”: the standard starting model.' },
      { target: 'domain-tabs', title: 'Finance areas', text: 'Click an area to start customising it.' },
      { target: 'landing-graph', title: 'The standard model', text: 'Click any box to read what it means.' },
    ],
  }
}

function review() {
  return {
    step: { id: 'rv-check', title: 'Check your changes, then continue', text: 'Look over what changed compared with the standard model. If something is wrong, click “Back to Business Input”. When it looks right, click the green Next button.', target: 'next-button', actions: [{ label: 'Show me Next', target: 'next-button', primary: true }, { label: 'How do I edit?', target: 'edit-model' }] },
    tips: [
      { q: 'What do the colours mean?', a: 'They show what you added, changed or removed compared with the standard model.' },
      { q: 'I need to change something', a: 'Click the button to go back to Business Input; your answers are kept.', target: 'edit-model' },
    ],
    tour: [
      { target: 'stepper', title: 'Your progress', text: 'You’re on Review.' },
      { target: 'edit-model', title: 'Go back and edit', text: 'Return to Business Input if anything needs changing.' },
      { target: 'next-button', title: 'Finish', text: 'Continue to finalize your knowledge graph.' },
    ],
  }
}

function twin(role) {
  return {
    step: role === 'data_analyst'
      ? { id: 'tw-analyst', title: 'Explore the insights', text: 'Switch between the tabs to see each area, and click items to see their numbers and connections.', target: 'twin-tabs', actions: [{ label: 'Show me the tabs', target: 'twin-tabs', primary: true }] }
      : { id: 'tw-explore', title: 'Your knowledge graph is ready', text: 'Explore each area using the tabs. Click any item to see how it works with live data.', target: 'twin-tabs', actions: [{ label: 'Show me the tabs', target: 'twin-tabs', primary: true }] },
    tips: [{ q: 'What is a knowledge graph?', a: 'A connected map of your business process, built from your model and your data.' }],
    tour: [{ target: 'twin-tabs', title: 'Areas', text: 'Switch between business areas here.' }],
  }
}

// --------------------------------------------------------------------------------------------- main entry
export function computeGuidance({ page, role = 'data_architect', pageState } = {}) {
  page = page || { id: 'other' }
  let g
  if (page.id === 'domain') {
    g = buildBusinessInputGuide({ ...(pageState || {}), mode: pageState?.mode || page.mode })
  } else if (page.id === 'model-selection') g = modelSelection(pageState, role)
  else if (page.id === 'workspace-selection') g = workspaceSelection(pageState, role)
  else if (page.id === 'finance-landing') g = financeLanding(pageState)
  else if (page.id === 'review') g = review(pageState)
  else if (page.id === 'twin' || page.id === 'analyst-dashboard') g = twin(role)
  else if (page.id === 'fmcg') {
    g = { step: { id: 'fmcg', title: 'FMCG is being prepared', text: 'The FMCG models aren’t ready yet. You can go back and open Finance in the meantime.', actions: [] }, tips: [], tour: [] }
  } else {
    g = { step: { id: 'other', title: 'I’m here to help', text: 'Open the menu to choose a model and I’ll guide you step by step.', actions: [] }, tips: [], tour: [] }
  }
  return {
    pageLabel: PAGES[page.id] || 'AgentForgeX',
    hint: null,
    tips: [],
    tour: [],
    ...g,
    journey: journeyFor(page, role),
  }
}

// --------------------------------------------------------------------------------------------- reactions
/**
 * React to one tracked user action. Returns { text, tone } or null.
 * event: { type: 'click'|'submit'|'upload'|'navigate'|'typing', target?, label?, disabled? }
 * ctx:   { page, step } — the guidance *before* the action (so a wrong/disabled click can be explained)
 */
export function acknowledge(event, ctx = {}) {
  if (!event) return null
  const step = ctx.step
  const label = (event.label || '').trim()
  if (event.type === 'click' && event.disabled) {
    return { tone: 'warn', text: `That isn’t available yet. ${step ? `First: ${step.title.toLowerCase()}.` : ''}`.trim(), point: step?.target }
  }
  switch (event.type) {
    case 'blocked':
      return { tone: 'warn', text: 'You need to complete your Company Profile before creating a new workspace. Redirecting you to your Company Profile now...' }
    case 'navigate':
      return { tone: 'info', text: `You’re now on ${PAGES[ctx.page?.id] || 'a new page'}. ${step ? `Next: ${step.title}.` : ''}`.trim() }
    case 'submit':
      if (event.target === 'chat-input') return { tone: 'ok', text: 'Got your answer — I’m checking it and updating the graph.' }
      if (event.target === 'new-workspace-name') return { tone: 'ok', text: 'Creating your workspace…' }
      return { tone: 'ok', text: 'Sent.' }
    case 'upload':
      return { tone: 'ok', text: `Uploading ${event.count || 1} file${event.count === 1 ? '' : 's'}… I’ll point you to the next step when it’s ready.` }
    case 'click':
      if (event.target === 'subscribe-arrow') return { tone: 'ok', text: 'Added to your list! Now click it under “Subscribed Business Areas”.' }
      if (event.target === 'unsubscribe-arrow') return { tone: 'info', text: 'Removed from your list.' }
      if (event.target === 'go-button') return { tone: 'ok', text: 'Opening…' }
      if (event.target === 'new-workspace') return { tone: 'ok', text: 'Give your new workspace a name.' }
      if (event.target === 'skip') return { tone: 'info', text: 'Skipped — no problem. Here comes the next question.' }
      if (event.target?.startsWith?.('domain-tab-')) return { tone: 'ok', text: `Opening ${label || 'that area'}… you’ll answer a few questions next.` }
      if (event.target === 'specs-tab') return { tone: 'info', text: 'These are the details of the item you selected.' }
      if (event.target === 'next-button') return { tone: 'ok', text: 'Moving to the next stage…' }
      return null
    default:
      return null
  }
}
