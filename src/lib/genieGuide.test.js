// [GENIE | Created 2026-12-08 16:30 IST (+05:30)] guide logic is state-driven: same state in -> same guidance out
import { describe, expect, it } from 'vitest'
import { buildBusinessInputGuide, latestEval } from './genieGuide'

const base = { mode: 'business', chatReady: true, domainName: 'F1 Planning', messages: [] }

describe('buildBusinessInputGuide', () => {
  it('asks a new user to answer the first question and points at the chat box', () => {
    const g = buildBusinessInputGuide({ ...base, openQuestion: 'How do you plan?', answered: 0 })
    expect(g.step.id).toBe('first-question')
    expect(g.step.target).toBe('chat-input')
    expect(g.step.actions[0].action).toBe('focusChat')
    expect(g.journey.find((j) => j.id === 'business').status).toBe('current')
    expect(g.tour.length).toBeGreaterThan(3)
  })

  it('counts questions and offers Data Input after a few answers', () => {
    const g = buildBusinessInputGuide({ ...base, openQuestion: 'Next?', answered: 2 })
    expect(g.step.title).toMatch(/Question 3/)
    expect(g.step.actions.some((a) => a.action === 'goDataInput')).toBe(true)
  })

  it('explains a held change from the latest quick check', () => {
    const messages = [
      { role: 'user', content: 'We call it Rolling Forecasts' },
      { role: 'assistant', meta: { model_eval: { verdict: 'fail', summary: { ops_held: 1 } } } },
    ]
    const g = buildBusinessInputGuide({ ...base, openQuestion: 'q', answered: 1, messages })
    expect(g.step.title).toMatch(/wasn’t added/)
    expect(g.step.target).toBe('chat-thread')
  })

  it('ignores an old quick-check result once the user has replied again', () => {
    const messages = [
      { role: 'assistant', meta: { model_eval: { verdict: 'blocked', summary: { ops_held: 1 } } } },
      { role: 'user', content: 'corrected answer' },
    ]
    expect(latestEval(messages)).toBeNull()
  })

  it('prompts the Continue / Proceed decision', () => {
    const g = buildBusinessInputGuide({ ...base, awaitingDecision: true, answered: 4 })
    expect(g.step.target).toBe('session-decision')
  })

  it('sends a finished user to Data Input', () => {
    const g = buildBusinessInputGuide({ ...base, planComplete: true, answered: 5 })
    expect(g.step.id).toBe('business-complete')
    expect(g.journey.find((j) => j.id === 'business').status).toBe('current')
  })

  it('guides uploads, then the gap check, then review', () => {
    const empty = buildBusinessInputGuide({ ...base, mode: 'upload', filesCount: 0, answered: 2 })
    expect(empty.step.target).toBe('upload-zone')
    expect(empty.journey.find((j) => j.id === 'business').status).toBe('done')
    const withFiles = buildBusinessInputGuide({ ...base, mode: 'upload', filesCount: 2 })
    expect(withFiles.step.actions[0].action).toBe('runGap')
    const gap = buildBusinessInputGuide({ ...base, mode: 'gap', gapStats: { discrepancies: 4 } })
    expect(gap.step.text).toMatch(/4 found/)
    expect(gap.step.actions.some((a) => a.action === 'goReview')).toBe(true)
  })

  it('waits while the graph is updating and adds a hint for a selected entity', () => {
    expect(buildBusinessInputGuide({ ...base, loading: true }).step.id).toBe('loading')
    const g = buildBusinessInputGuide({ ...base, openQuestion: 'q', selectedNodeName: 'BudgetMethodology' })
    expect(g.hint).toMatch(/BudgetMethodology/)
  })
})
