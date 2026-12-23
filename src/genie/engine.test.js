// [GENIE | Created 2026-12-08 17:10 IST (+05:30)] context-aware engine: location + page state + actions -> guidance
import { describe, expect, it } from 'vitest'
import { acknowledge, computeGuidance, detectPage } from './engine'

describe('detectPage', () => {
  it('maps routes to screens', () => {
    expect(detectPage('/apps').id).toBe('model-selection')
    expect(detectPage('/finance/models').id).toBe('workspace-selection')
    expect(detectPage('/finance').id).toBe('finance-landing')
    expect(detectPage('/finance/planning-budgeting-forecasting')).toMatchObject({ id: 'domain', mode: 'business' })
    expect(detectPage('/finance/planning-budgeting-forecasting', '?mode=upload')).toMatchObject({ id: 'domain', mode: 'upload' })
    expect(detectPage('/finance/x/finalize').id).toBe('review')
    expect(detectPage('/finance/x/twin').id).toBe('twin')
    expect(detectPage('/login').id).toBe('auth')
  })
})

describe('computeGuidance follows the user through Business Area Selection', () => {
  const page = { id: 'model-selection' }
  it('select -> subscribe -> pick -> Go', () => {
    expect(computeGuidance({ page, pageState: { subscribed: [] } }).step.target).toBe('available-list')
    expect(computeGuidance({ page, pageState: { subscribed: [], selectedAvailable: 'finance' } }).step.target).toBe('subscribe-arrow')
    expect(computeGuidance({ page, pageState: { subscribed: ['finance'] } }).step.target).toBe('subscribed-list')
    expect(computeGuidance({ page, pageState: { subscribed: ['finance'], selectedSubscribed: 'finance' } }).step.target).toBe('go-button')
  })
  it('marks the journey position', () => {
    const j = computeGuidance({ page }).journey
    expect(j[0]).toMatchObject({ id: 'area', status: 'current' })
    const r = computeGuidance({ page: { id: 'review' } }).journey
    expect(r.find((x) => x.id === 'business').status).toBe('done')
    expect(r.find((x) => x.id === 'review').status).toBe('current')
  })
})

describe('computeGuidance on other screens', () => {
  it('workspace: new -> name -> Go', () => {
    const page = { id: 'workspace-selection' }
    expect(computeGuidance({ page, pageState: { myCount: 0, publishedCount: 0 } }).step.target).toBe('new-workspace')
    expect(computeGuidance({ page, pageState: { newModalOpen: true } }).step.target).toBe('new-workspace-name')
    expect(computeGuidance({ page, pageState: { myCount: 2, selected: 'FY27 Plan' } }).step.text).toMatch(/FY27 Plan/)
  })
  it('analyst gets an analyst journey', () => {
    const g = computeGuidance({ page: { id: 'workspace-selection' }, role: 'data_analyst', pageState: { publishedCount: 1 } })
    expect(g.journey.map((j) => j.id)).toEqual(['area', 'workspace', 'insights'])
    expect(g.step.target).toBe('published-models')
  })
  it('business input uses the live chat state', () => {
    const g = computeGuidance({ page: { id: 'domain', mode: 'business' }, pageState: { chatReady: true, openQuestion: 'q', answered: 0, messages: [] } })
    expect(g.step.id).toBe('first-question')
    expect(g.journey.find((j) => j.id === 'business').status).toBe('current')
  })
})

describe('acknowledge reacts to what the user just did', () => {
  const step = { title: 'Click Go', target: 'go-button' }
  it('explains a click on something that is not available yet and points at the right control', () => {
    const r = acknowledge({ type: 'click', target: 'subscribe-arrow', disabled: true }, { step: { title: 'Pick a business area', target: 'available-list' } })
    expect(r.tone).toBe('warn')
    expect(r.text).toMatch(/pick a business area/)
    expect(r.point).toBe('available-list')
  })
  it('confirms progress', () => {
    expect(acknowledge({ type: 'click', target: 'subscribe-arrow' }, { step }).text).toMatch(/Added/)
    expect(acknowledge({ type: 'submit', target: 'chat-input' }, { step }).text).toMatch(/answer/)
    expect(acknowledge({ type: 'upload', count: 2 }, { step }).text).toMatch(/2 files/)
    expect(acknowledge({ type: 'navigate' }, { page: { id: 'review' }, step }).text).toMatch(/Review/)
  })
  it('stays quiet for ordinary clicks', () => {
    expect(acknowledge({ type: 'click', target: undefined, label: 'Zoom in' }, { step })).toBeNull()
  })
})

describe('Genie enforces the Company Profile completion guard', () => {
  const page = { id: 'workspace-selection' }
  it('points an architect with an incomplete profile to the Company Profile, with a link action', () => {
    const g = computeGuidance({ page, role: 'data_architect', pageState: { profileComplete: false, myCount: 2 } })
    expect(g.step.id).toBe('ws-profile')
    expect(g.step.text).toMatch(/complete your Company Profile before creating a new workspace/)
    expect(g.step.actions[0]).toMatchObject({ label: 'Go to Company Profile →', action: 'goToProfile' })
  })
  it('does not nag analysts or complete profiles', () => {
    expect(computeGuidance({ page, role: 'data_analyst', pageState: { profileComplete: false } }).step.id).not.toBe('ws-profile')
    expect(computeGuidance({ page, role: 'data_architect', pageState: { profileComplete: true, myCount: 1 } }).step.id).not.toBe('ws-profile')
  })
  it('replies with the redirect message when a create request is blocked', () => {
    expect(acknowledge({ type: 'blocked' }).text).toBe(
      'You need to complete your Company Profile before creating a new workspace. Redirecting you to your Company Profile now...')
  })
})
