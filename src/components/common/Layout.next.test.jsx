import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/client', () => ({ default: { get: vi.fn(() => Promise.resolve({ data: {} })) } }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { display_name: 'A', role: 'data_architect' }, isAnalyst: false, logout: vi.fn() }) }))
vi.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'dark', toggle: vi.fn() }) }))
vi.mock('./ChevronTracker', () => ({ default: () => null }))
vi.mock('./DomainJourneyTracker', () => ({ default: () => null }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

import Layout from './Layout'

afterEach(cleanup)
const at = (path, props) => render(<MemoryRouter initialEntries={[path]}><Layout {...props}>x</Layout></MemoryRouter>)

describe('Template step Next button', () => {
  it('shows a Next button on the landing page when asked to, and runs the page handler', () => {
    const onNext = vi.fn()
    at('/finance', { showNext: true, onNext, nextLabel: 'Next' })
    fireEvent.click(screen.getByTestId('header-next-btn'))
    expect(onNext).toHaveBeenCalledTimes(1)
    // it sits immediately before the theme toggle
    const next = screen.getByTestId('header-next-btn')
    expect(next.nextElementSibling.getAttribute('aria-label')).toMatch(/Switch to/)
  })

  it('stays hidden on the landing page by default and for hideNext', () => {
    at('/finance', {})
    expect(screen.queryByTestId('header-next-btn')).toBeNull()
    cleanup()
    at('/finance', { showNext: true, hideNext: true })
    expect(screen.queryByTestId('header-next-btn')).toBeNull()
  })
})
