import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { recallScope, rememberScope, stageUrl, useScopeSync, anchorSlug } from './workspaceScope'

const store = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v) }, removeItem: (k) => { delete m[k] }, clear: () => Object.keys(m).forEach((k) => delete m[k]) } }
beforeEach(() => { globalThis.sessionStorage = store(); sessionStorage.setItem('afx_current_workspace', 'Acme Model') })
afterEach(cleanup)

describe('workspace scope', () => {
  it('stage links keep All Models (anchor workflow + scope=all) and never fall back to a first sub-domain', () => {
    rememberScope('Acme Model', 'all')
    sessionStorage.setItem(`afx_active_wf_${anchorSlug()}`, '42')
    for (const st of ['business', 'data', 'review', 'twin']) {
      const u = stageUrl(st, { currentSlug: 'some_other_slug' })
      expect(u).toContain(`/finance/${anchorSlug()}`)
      expect(u).toContain('scope=all')
      expect(u).toContain('model=Acme+Model')
      expect(u).toContain('wf=42')
    }
    expect(stageUrl('data')).toContain('mode=upload')
    expect(stageUrl('review')).toContain('/finalize')
  })

  it('a specific sub-domain is restored exactly, with no scope flag', () => {
    rememberScope('Acme Model', 'cost_profitability_management')
    const u = stageUrl('business', { currentSlug: 'planning_budgeting_forecasting' })
    expect(u.startsWith('/finance/cost_profitability_management')).toBe(true)
    expect(u).not.toContain('scope=all')
  })

  it('without anything remembered the current sub-domain is used', () => {
    expect(stageUrl('review', { currentSlug: 'working_capital_treasury' })).toContain('/finance/working_capital_treasury/finalize')
    expect(stageUrl('business')).toBe('/finance')
  })

  function Probe({ slug }) {
    useScopeSync(slug)
    const l = useLocation()
    return <span data-testid="url">{l.pathname + l.search}</span>
  }

  it('a page whose URL lost scope=all gets it back, and a scope=all URL is remembered', () => {
    rememberScope('Acme Model', 'all')
    const a = render(<MemoryRouter initialEntries={['/finance/x?model=Acme+Model']}><Probe slug="x" /></MemoryRouter>)
    expect(a.getByTestId('url').textContent).toContain('scope=all')
    a.unmount()
    sessionStorage.clear()
    render(<MemoryRouter initialEntries={['/finance/x?model=M2&scope=all']}><Probe slug="x" /></MemoryRouter>)
    expect(recallScope('M2')).toBe('all')
  })

  it('a plain sub-domain visit is remembered as that sub-domain and replaces nothing else', () => {
    render(<MemoryRouter initialEntries={['/finance/cost_profitability_management?model=M3']}><Probe slug="cost_profitability_management" /></MemoryRouter>)
    expect(recallScope('M3')).toBe('cost_profitability_management')
    expect(recallScope('Acme Model')).toBeNull()
  })
})
