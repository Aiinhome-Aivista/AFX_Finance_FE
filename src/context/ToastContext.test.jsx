import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast } from './ToastContext'

let api
const Grab = () => { api = useToast(); return null }
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('toast de-duplication', () => {
  it('never stacks identical messages, but still shows different ones and re-shows after it closes', () => {
    vi.useFakeTimers()
    render(<ToastProvider><Grab /></ToastProvider>)
    act(() => { for (let i = 0; i < 20; i++) api.error('Something went wrong on the server') })
    expect(screen.getAllByText('Something went wrong on the server').length).toBe(1)
    act(() => { api.error('Another problem'); api.success('Something went wrong on the server') })
    expect(screen.getAllByText('Something went wrong on the server').length).toBe(2) // different type = different toast
    expect(screen.getByText('Another problem')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(8000) })
    expect(screen.queryByText('Another problem')).toBeNull()
    act(() => api.error('Another problem'))
    expect(screen.getAllByText('Another problem').length).toBe(1)
  })
})
