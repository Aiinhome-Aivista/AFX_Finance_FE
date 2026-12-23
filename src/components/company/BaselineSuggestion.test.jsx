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
})
