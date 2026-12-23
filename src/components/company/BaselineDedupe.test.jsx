import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'

const call = vi.fn()
vi.mock('../../api', () => ({ auth: { companyBaseline: (...a) => call(...a) } }))
import BaselineSuggestion, { lookup } from './BaselineSuggestion'

afterEach(() => { cleanup(); call.mockReset() })

describe('one baseline request at a time', () => {
  it('shares one request for the same company, even when React runs the effect twice (StrictMode)', async () => {
    call.mockImplementation(() => new Promise((r) => setTimeout(() => r({ status: 'no_data', years: [] }), 20)))
    render(<StrictMode><BaselineSuggestion name="JK Tyre & Industries Ltd" onUse={() => {}} onClose={() => {}} /></StrictMode>)
    await screen.findByText(/couldn't verify/i)
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('asking for another company cancels the one in flight', async () => {
    const signals = []
    call.mockImplementation((n, w, signal) => { signals.push(signal); return new Promise(() => {}) })
    lookup('Acme').catch(() => {}); lookup('acme').catch(() => {}); lookup('Beta').catch(() => {})
    await new Promise((r) => setTimeout(r, 0))
    expect(call).toHaveBeenCalledTimes(2)
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)
  })
})
