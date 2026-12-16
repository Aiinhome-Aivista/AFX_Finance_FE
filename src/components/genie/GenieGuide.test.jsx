// @vitest-environment jsdom
// [GENIE | Created 2026-12-08 16:30 IST (+05:30)] Genie widget behaviour
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GenieGuide from './GenieGuide'
import { buildBusinessInputGuide } from '../../lib/genieGuide'

const guide = buildBusinessInputGuide({ mode: 'business', chatReady: true, openQuestion: 'q', answered: 0, messages: [] })

const click = (el) => {
  fireEvent.pointerDown(el, { clientX: 10, clientY: 10, pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: 10, clientY: 10, pointerId: 1 })
}

// jsdom in this setup has no usable localStorage, so provide a simple in-memory one
const store = new Map()
vi.stubGlobal('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
})

beforeEach(() => {
  localStorage.clear()
  HTMLElement.prototype.setPointerCapture = () => {}
})
afterEach(cleanup)

describe('GenieGuide', () => {
  it('opens on first visit with the next step, and runs "do it" actions', () => {
    const onAction = vi.fn()
    render(<GenieGuide guide={guide} onAction={onAction} />)
    expect(screen.getByText('Answer the first question')).toBeTruthy()
    fireEvent.click(screen.getByText('Take me to the answer box'))
    expect(onAction).toHaveBeenCalledWith('focusChat')
  })

  it('stays closed after the first visit and toggles from the launcher', () => {
    localStorage.setItem('afx_genie_v1', JSON.stringify({ seen: true }))
    render(<GenieGuide guide={guide} />)
    expect(screen.queryByText('What to do now')).toBeNull()
    click(screen.getByLabelText('Open Genie'))
    expect(screen.getByText('What to do now')).toBeTruthy()
  })

  it('spotlights the real control for "Show me" and walks the tour', () => {
    const target = document.createElement('textarea')
    target.setAttribute('data-genie', 'chat-input')
    target.getClientRects = () => [{}]
    target.scrollIntoView = () => {}
    document.body.appendChild(target)
    render(<GenieGuide guide={guide} />)

    fireEvent.click(screen.getByText('Take a quick tour of this page'))
    expect(screen.getByText(/Step 1 of/)).toBeTruthy()
    fireEvent.click(screen.getByText('Next'))
    expect(screen.getByText(/Step 2 of/)).toBeTruthy()
    fireEvent.click(screen.getByText('Back'))
    expect(screen.getByText(/Step 1 of/)).toBeTruthy()
    target.remove()
  })
})
