import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import BaselineSuggestion from './BaselineSuggestion'

afterEach(cleanup)
const DATA = {
  company: 'Acme Ltd', status: 'found', sources: ['https://www.acme.com/ar.pdf'],
  years: [
    { label: 'FY 2024-25', currency: 'INR', money_unit: '₹ Cr', drivers: {
      revenueM: { value: 16384, converted: false, original: { value: 16384, unit: 'crore', currency: 'INR' }, source_url: 'https://www.acme.com/ar.pdf' } } },
    { label: 'FY 2023-24', currency: 'USD', money_unit: 'USD million', drivers: { revenueM: { value: 11200, converted: false, original: { value: 11200, unit: 'million', currency: 'USD' }, source_url: 'https://www.acme.com/ir' }, dso: { value: 41, converted: false, sourceType: 'official', derived: true, quote: 'q', original: null }, financeFtes: { value: 40, sourceType: 'benchmark', basis: 'scaled', original: null } } },
  ],
}

describe('BaselineSuggestion', () => {
  it('shows the loader, then years, converted value with the reported figure, source, and applies only on confirm', async () => {
    const onUse = vi.fn(), onClose = vi.fn()
    render(<BaselineSuggestion name="Acme Ltd" fetcher={() => Promise.resolve(DATA)} onUse={onUse} onClose={onClose} />)
    expect(screen.getByText(/check official filings and website data/i)).toBeTruthy()
    await screen.findByTestId('baseline-card')
    expect(screen.getByText('₹16,384 Cr')).toBeTruthy()
    expect(screen.queryByText(/reported as|Converted/)).toBeNull()
    expect(screen.getByText(/View official source/).getAttribute('href')).toBe('https://www.acme.com/ar.pdf')
    expect(onUse).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', { name: 'FY 2023-24' }))
    expect(screen.getByText('41')).toBeTruthy()
    expect(screen.getByText('Verified official figures')).toBeTruthy()
    expect(screen.getByText('Revenue-scaled benchmarks')).toBeTruthy()
    expect(document.querySelector('[data-source-type="benchmark"]').textContent).toContain('40')
    fireEvent.click(screen.getByText('Use FY 2023-24 Data'))
    expect(onUse).toHaveBeenCalledWith({ revenueM: '11200', financeFtes: '40', dso: '41' })
    expect(onClose).toHaveBeenCalled()
  })

  it('Skip changes nothing; no data and failures say so and fall back to manual entry', async () => {
    const onUse = vi.fn(), onClose = vi.fn()
    const { unmount } = render(<BaselineSuggestion name="Acme" fetcher={() => Promise.resolve(DATA)} onUse={onUse} onClose={onClose} />)
    fireEvent.click(await screen.findByText('Skip'))
    expect(onUse).not.toHaveBeenCalled(); expect(onClose).toHaveBeenCalled()
    unmount()
    render(<BaselineSuggestion name="Nope" fetcher={() => Promise.resolve({ status: 'no_data', years: [] })} onUse={onUse} onClose={onClose} />)
    await waitFor(() => expect(screen.getByText(/couldn't verify any figures/i)).toBeTruthy())
    cleanup()
    render(<BaselineSuggestion name="Err" fetcher={() => Promise.reject(new Error('x'))} onUse={onUse} onClose={onClose} />)
    await waitFor(() => expect(screen.getByText(/not available right now/i)).toBeTruthy())
  })

  it('switches to the web-search backup when the official result is incomplete, says so, and merges the result', async () => {
    const primary = { company: 'Acme', status: 'no_official_site', years: [], needs_web_fallback: true }
    const merged = { company: 'Acme', status: 'found', years: [{ label: 'FY 2024-25', currency: 'INR', drivers: {
      revenueM: { value: 104500, sourceType: 'web', source_url: 'https://data.example.org/acme', quote: 'q' },
      dso: { value: 50, sourceType: 'benchmark', basis: 'scaled' } } }], fallback: { used: true, status: 'found' }, needs_web_fallback: false }
    let release
    const fetcher = vi.fn((n, mode) => (mode === 'web' ? new Promise((r) => { release = () => r(merged) }) : Promise.resolve(primary)))
    render(<BaselineSuggestion name="Acme" fetcher={fetcher} onUse={vi.fn()} onClose={vi.fn()} />)
    await screen.findByTestId('baseline-fallback')
    expect(screen.getByTestId('baseline-fallback').textContent).toContain('Official website data incomplete — searching public web sources for Acme')
    release()
    await screen.findByTestId('baseline-card')
    expect(screen.getByText('Public web sources')).toBeTruthy()
    expect(screen.getByText('₹1,04,500 Cr')).toBeTruthy()
    expect(screen.getByText(/View web source/).getAttribute('href')).toBe('https://data.example.org/acme')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('does not search the web when the official result is complete; if both fail it says so and keeps manual entry', async () => {
    const fetcher = vi.fn(() => Promise.resolve(DATA))
    render(<BaselineSuggestion name="Acme" fetcher={fetcher} onUse={vi.fn()} onClose={vi.fn()} />)
    await screen.findByTestId('baseline-card')
    expect(fetcher).toHaveBeenCalledTimes(1)
    cleanup()
    const both = vi.fn((n, mode) => Promise.resolve(mode === 'web'
      ? { status: 'no_data', years: [], fallback: { used: true, status: 'no_pages' } }
      : { status: 'no_data', years: [], needs_web_fallback: true }))
    render(<BaselineSuggestion name="Nope" fetcher={both} onUse={vi.fn()} onClose={vi.fn()} />)
    await waitFor(() => expect(screen.getByText(/official website or in public web sources/i)).toBeTruthy())
    expect(screen.getByText(/enter the figures manually/i)).toBeTruthy()
    cleanup()
    const failing = vi.fn((n, mode) => (mode === 'web' ? Promise.reject(new Error('x')) : Promise.resolve({ status: 'no_data', years: [], needs_web_fallback: true })))
    render(<BaselineSuggestion name="Err" fetcher={failing} onUse={vi.fn()} onClose={vi.fn()} />)
    await waitFor(() => expect(screen.getByText(/couldn't verify any figures/i)).toBeTruthy())  // the primary result is kept
  })
})
