import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { streamKg0, workspace } from '../../api/kg0'
import Kg0ThinkingFeed from './Kg0ThinkingFeed'
import useKg0 from './useKg0'
import { needsCompanyProfile } from '../../lib/companyProfile'

function Harness() {
  const kg0 = useKg0('W', { enabled: true, autoStart: true })
  return (
    <MemoryRouter>
      <Kg0ThinkingFeed kg0={kg0} />
      <span data-testid="nodes">{kg0.graph?.nodes.length || 0}</span>
    </MemoryRouter>
  )
}

/** A response body delivered in awkward chunks, splitting one JSON line in two. */
const chunked = (parts) => {
  const queue = parts.map((p) => new TextEncoder().encode(p))
  return { ok: true, body: { getReader: () => ({ read: async () => (queue.length ? { value: queue.shift(), done: false } : { done: true }) }) } }
}

// this test environment has no working localStorage (the auth token is read from it)
beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => 'token' }))
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('KG 0 live thought feed', () => {
  it('parses events split across chunks', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(chunked(['{"type":"thought","te', 'xt":"a"}\n{"type":"ping"}\n'])))
    const seen = []
    await streamKg0('W', undefined, (e) => seen.push(e.type))
    expect(seen).toEqual(['thought', 'ping'])
  })

  it('streams thoughts and then shows the finished graph', async () => {
    vi.spyOn(workspace, 'kg0').mockResolvedValue({ kg_0: null, company_name: 'Acme' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(chunked([
      '{"type":"thought","text":"I have got the details of **Acme**."}\n',
      '{"type":"done","saved":true,"graph":{"company":"Acme","nodes":[{"id":"a"}],"edges":[],"sources":["https://example.com"]}}\n',
    ])))
    render(<Harness />)
    await waitFor(() => expect(screen.getByTestId('nodes').textContent).toBe('1'))
    expect(screen.getByText(/I have got the details/)).toBeTruthy()
    expect(screen.getByText('https://example.com')).toBeTruthy()
  })

  it('asks for the profile only from architects with a blank one', () => {
    expect(needsCompanyProfile({ role: 'data_architect', company_profile: null })).toBe(true)
    expect(needsCompanyProfile({ role: 'data_analyst', company_profile: null })).toBe(false)
    expect(needsCompanyProfile({ role: 'data_architect' })).toBe(false)
  })
})
