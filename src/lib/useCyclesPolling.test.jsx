// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, act } from '@testing-library/react'
import useCyclesPolling from './useCyclesPolling'

afterEach(() => { cleanup(); vi.useRealTimers() })

function Probe({ status, fetcher, onData }) {
  useCyclesPolling(status, fetcher, onData, { everyMs: 1000 })
  return null
}

describe('useCyclesPolling', () => {
  it('asks again while the server says pending and hands over each answer', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockResolvedValue({ cycles_status: 'pending', flows: [] })
    const onData = vi.fn()
    render(<Probe status="pending" fetcher={fetcher} onData={onData} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(3100) })
    expect(fetcher).toHaveBeenCalledTimes(3)
    expect(onData).toHaveBeenCalledWith({ cycles_status: 'pending', flows: [] })
  })
  it('does not poll when ready or when there is nothing to tailor', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockResolvedValue({})
    render(<><Probe status="ready" fetcher={fetcher} /><Probe status="none" fetcher={fetcher} /><Probe status={undefined} fetcher={fetcher} /></>)
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('stops once the status is no longer pending', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockResolvedValue({})
    const { rerender } = render(<Probe status="pending" fetcher={fetcher} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(1100) })
    rerender(<Probe status="ready" fetcher={fetcher} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
