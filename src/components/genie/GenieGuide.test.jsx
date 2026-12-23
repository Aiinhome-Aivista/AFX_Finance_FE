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
  it('is closed by default, even on the very first visit, and opens only from the launcher', () => {
    render(<GenieGuide guide={guide} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    click(screen.getByLabelText('Open Genie'))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('stays closed after a returning visit too', () => {
    localStorage.setItem('afx_genie_v1', JSON.stringify({ seen: true }))
    render(<GenieGuide guide={guide} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows only the header, the You are here tracker and Live coaching', () => {
    render(<GenieGuide guide={guide} activity={[{ t: Date.now(), type: 'x' }]} />)
    click(screen.getByLabelText('Open Genie'))
    const panel = screen.getByRole('dialog')
    expect(panel.textContent).toMatch(/Watching:/)
    expect(screen.getByText('You are here')).toBeTruthy()
    expect(screen.getByText('Live coaching')).toBeTruthy()
    for (const gone of [/what to do now/i, /what you.ve done/i, /quick tour/i, /common questions/i, /Take me to the answer box/])
      expect(panel.textContent).not.toMatch(gone)
    expect(panel.querySelectorAll('ol li').length).toBe(guide.journey.length)
    // the only buttons are the close button; the only control besides is the Live coaching checkbox
    expect(Array.from(panel.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'))).toEqual(['Hide Genie panel'])
    expect(panel.querySelector('input[type="checkbox"]')).toBeTruthy()
  })
})
