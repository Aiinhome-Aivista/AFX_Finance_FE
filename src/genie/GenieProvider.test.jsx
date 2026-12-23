// @vitest-environment jsdom
// [GENIE | Created 2026-12-08 17:10 IST (+05:30)] app-wide assistant: monitors page + actions, reacts, points the way
import React, { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { GenieProvider, useGenieState } from './GenieProvider'

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 }, role: 'data_architect' }) }))

const store = new Map()
vi.stubGlobal('localStorage', {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
})

/** A miniature Business Area Selection screen that publishes its state like the real one. */
function FakeModelSelection() {
  const [selectedAvailable, setSelectedAvailable] = useState(null)
  const [subscribed, setSubscribed] = useState([])
  useGenieState('model-selection', { subscribed, selectedAvailable, selectedSubscribed: null })
  return (
    <div>
      <section data-genie="available-list">
        <button type="button" onClick={() => setSelectedAvailable('finance')}>Finance</button>
      </section>
      <button type="button" data-genie="subscribe-arrow" disabled={!selectedAvailable} onClick={() => setSubscribed(['finance'])}>
        →
      </button>
      <section data-genie="subscribed-list">{subscribed.join(',')}</section>
    </div>
  )
}

const renderApp = () =>
  render(
    <MemoryRouter initialEntries={['/apps']}>
      <GenieProvider>
        <FakeModelSelection />
      </GenieProvider>
    </MemoryRouter>,
  )

beforeEach(() => {
  store.clear()
  store.set('afx_genie_v1', JSON.stringify({ seen: true })) // start with the panel closed
  sessionStorage.clear?.()
  // jsdom has no layout: make every element "visible"
  Element.prototype.getClientRects = function () { return [{}] }
  Element.prototype.getBoundingClientRect = function () { return { top: 10, left: 10, width: 100, height: 30 } }
  Element.prototype.scrollIntoView = () => {}
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('GenieProvider', () => {
  it('tracks actions, follows the user step by step and reacts in real time', () => {
    renderApp()
    // open the panel: Genie knows the page and the next step
    fireEvent.keyDown(screen.getByLabelText('Open Genie'), { key: 'Enter' })
    expect(screen.getByText('Business Area Selection')).toBeTruthy()
    expect(screen.getByText('You are here')).toBeTruthy()
    expect(screen.queryByText('Pick a business area to work on')).toBeNull() // the step card is no longer in the panel
    fireEvent.keyDown(screen.getByLabelText('Close Genie'), { key: 'Enter' })

    // trying the disabled arrow first -> Genie explains why nothing happened
    fireEvent.pointerDown(screen.getByText('→'))
    expect(screen.getByText(/isn’t available yet/)).toBeTruthy()

    // select Finance -> next step becomes "Move it to your list"
    fireEvent.click(screen.getByText('Finance'))

    // subscribe -> reaction + new step
    fireEvent.click(screen.getByText('→'))
    expect(screen.getByText(/Added to your list/)).toBeTruthy()
  })

  it('does not pop anything up by itself unless Live coaching is turned on', () => {
    vi.useFakeTimers()
    renderApp()
    act(() => {
      vi.advanceTimersByTime(30000)
    })
    expect(screen.queryByText('Next step')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('points at the next control by itself when the user pauses (live coaching turned on)', () => {
    store.set('afx_genie_v1', JSON.stringify({ seen: true, coach: true }))
    vi.useFakeTimers()
    renderApp()
    expect(screen.queryByText('Next step')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText('Next step')).toBeTruthy()
    expect(screen.getAllByText('Pick a business area to work on').length).toBeGreaterThan(0)
    // as soon as the user acts, the pointer gets out of the way
    act(() => {
      fireEvent.pointerDown(document.body)
    })
    expect(screen.queryByText('Next step')).toBeNull()
  })
})
