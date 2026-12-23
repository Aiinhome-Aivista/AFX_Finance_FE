import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = { user: null }
const refreshUser = vi.fn()
const save = vi.fn()

vi.mock('../components/common/Layout', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: state.user, refreshUser }) }))
vi.mock('../api', () => ({ auth: { saveCompanyProfile: (...a) => save(...a) } }))

import CompanyProfile from './CompanyProfile'
import { computeHeadline, defaultDrivers } from '../lib/valueModel'

const open = (onboarding = true, extra = {}) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/company-profile', state: { onboarding, ...extra } }]}>
      <Routes>
        <Route path="/company-profile" element={<CompanyProfile />} />
        <Route path="*" element={<div>ELSEWHERE</div>} />
      </Routes>
    </MemoryRouter>,
  )

const LABELS = { revenueM: 'Annual revenue (₹ Cr)', financeFtes: 'Finance FTEs (total)', fteCostK: 'Fully-loaded cost per FTE (₹K/yr)',
  invoices: 'Vendor invoices per year', costPerInvoice: 'Cost per invoice processed (₹)', errorRate: 'Invoice/transaction error rate (%)',
  errorCost: 'Cost per error/exception (₹)', apFtes: 'AP / P2P FTEs', arFtes: 'AR / collections FTEs', closeFtes: 'Close & reporting FTEs',
  planFtes: 'FP&A / planning FTEs', closeDays: 'Current close duration (working days)', dso: 'Current DSO (days)',
  badDebtPct: 'Bad debt (% of revenue)', waccx: 'WACC (%)' }
LABELS.wacc = LABELS.waccx
const val = (el) => (el.type === 'number' ? Number(el.value) : el.value)

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  state.user = { role: 'data_architect', company_profile: null, is_profile_locked: false }
  save.mockResolvedValue({})
})

describe('CompanyProfile single page', () => {
  it('shows only the two basics, the 15 value drivers and the action buttons', () => {
    open()
    expect(screen.getByLabelText(/company name/i)).toBeTruthy()
    expect(screen.getByLabelText(/company nickname/i)).toBeTruthy()
    expect(screen.getByText(/Financial & Operational Baseline/i)).toBeTruthy()
    const heading = screen.getByText('Value drivers (edit)')
    expect(heading.className).toContain('text-emerald-500')
    expect(screen.getByText(/Enter your organization's baseline figures/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy()
    // removed: adoption ramp, Compute value, the 5 headline cards and the disclaimer
    expect(screen.queryByLabelText('Adoption ramp slider')).toBeNull()
    expect(screen.queryByLabelText('Adoption ramp percent')).toBeNull()
    expect(screen.queryByText(/Adoption ramp/i)).toBeNull()
    expect(screen.queryByTestId('headline-cards')).toBeNull()
    expect(screen.queryByText('Headline value')).toBeNull()
    expect(screen.queryByText(/Total annual value/i)).toBeNull()
    expect(screen.queryByText(/directional industry evidence/i)).toBeNull()
  })

  it('asks only for company name and nickname before the baseline', () => {
    open()
    for (const l of [/^country/i, /industry/i, /website/i, /stock symbol/i, /what does your business do/i])
      expect(screen.queryByLabelText(l)).toBeNull()
  })

  it('shows exactly the 15 reference drivers, all 0, 5 per row', () => {
    open()
    expect(screen.getByText('Value drivers (edit)')).toBeTruthy()
    const labels = ['Annual revenue (₹ Cr)', 'Finance FTEs (total)', 'Fully-loaded cost per FTE (₹K/yr)', 'Vendor invoices per year',
      'Cost per invoice processed (₹)', 'Invoice/transaction error rate (%)', 'Cost per error/exception (₹)', 'AP / P2P FTEs',
      'AR / collections FTEs', 'Close & reporting FTEs', 'FP&A / planning FTEs', 'Current close duration (working days)',
      'Current DSO (days)', 'Bad debt (% of revenue)', 'WACC (%)']
    const defaults = Array(15).fill(0)
    labels.forEach((l, i) => expect(val(screen.getByLabelText(l))).toBe(defaults[i]))
    for (const l of [/COGS/, /Gross margin/, /inventory/i, /payables/i]) expect(screen.queryByLabelText(l)).toBeNull()
    const grid = screen.getByLabelText('Annual revenue (₹ Cr)').closest('div')
    expect(grid.className).toContain('lg:grid-cols-5')
    expect(grid.querySelectorAll('input').length).toBe(15)
  })

  it('saves nickname, drivers and adoption in one request', async () => {
    open()
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Tata Motors' } })
    fireEvent.change(screen.getByLabelText(/company nickname/i), { target: { value: 'TML' } })
    for (const [k, v] of Object.entries(defaultDrivers())) fireEvent.change(screen.getByLabelText(LABELS[k]), { target: { value: String(v) } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    const body = save.mock.calls[0][0]
    expect(body.company_nickname).toBe('TML')
    expect(body.financials.adoption_pct).toBe(60) // default; no longer editable here
    expect(body.financials.drivers.revenueM).toBe(500)
    expect(Object.keys(body.financials.drivers).length).toBe(15)
  })

  it('refuses to save while any field or driver is missing or 0, and says so', async () => {
    open()
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Tata Motors' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/complete all fields/i)
    fireEvent.change(screen.getByLabelText(/company nickname/i), { target: { value: 'TML' } })
    for (const [k, v] of Object.entries(defaultDrivers())) fireEvent.change(screen.getByLabelText(LABELS[k]), { target: { value: String(v) } })
    fireEvent.change(screen.getByLabelText('WACC (%)'), { target: { value: '0' } }) // one driver left at 0
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/complete all fields/i)
    expect(save).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('WACC (%)'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
  })

  it('shows the saved baseline read-only once locked', () => {
    const drivers = { ...defaultDrivers(), revenueM: 800 }
    state.user = {
      role: 'data_architect', is_profile_locked: true,
      company_profile: {
        company_name: 'Acme', company_nickname: 'ACM',
        financials: { drivers, adoption_pct: 80, headline: computeHeadline(drivers, 80) },
      },
    }
    open(false)
    expect(screen.getByLabelText('Annual revenue (₹ Cr)').disabled).toBe(true)
    expect(val(screen.getByLabelText('Annual revenue (₹ Cr)'))).toBe(800)
    expect(val(screen.getByLabelText(/company nickname/i))).toBe('ACM')
  })

  it('explains a locked legacy profile with no baseline', () => {
    // saved before the completeness rule: incomplete, so it is NOT locked and can be finished
    state.user = { role: 'data_architect', is_profile_locked: true, company_profile: { company_name: 'Old', country: 'UK' } }
    open(false)
    expect(screen.queryByText(/No financial baseline was saved/)).toBeNull()
    expect(val(screen.getByLabelText('Annual revenue (₹ Cr)'))).toBe(0)
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
  })

  it('always shows Skip next to Save/Next while editable, and skipping saves nothing', () => {
    for (const onboarding of [true, false]) {
      open(onboarding)
      const skip = screen.getByRole('button', { name: 'Skip' })
      expect(skip).toBeTruthy()
      expect(screen.getByRole('button', { name: onboarding ? 'Next' : 'Save' })).toBeTruthy()
      fireEvent.click(skip)
      expect(sessionStorage.getItem('afx_profile_skipped')).toBe('1')
      cleanup()
    }
    expect(save).not.toHaveBeenCalled()
  })

  it('hides Skip once the profile is locked', () => {
    const drivers = defaultDrivers()
    state.user = {
      role: 'data_architect', is_profile_locked: true,
      company_profile: { company_name: 'Old', company_nickname: 'O', financials: { drivers, adoption_pct: 60, headline: computeHeadline(drivers, 60) } },
    }
    open(false)
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
  })

  it('keeps the redirect banner at the top and returns to the workspace screen after Save', async () => {
    open(false, { notice: 'Please complete your Company Profile first before creating a new workspace.', returnTo: '/finance/models' })
    expect(screen.getByTestId('profile-notice').textContent).toMatch(/complete your Company Profile first/)
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Tata Motors' } })
    fireEvent.change(screen.getByLabelText(/company nickname/i), { target: { value: 'TML' } })
    for (const [k, v] of Object.entries(defaultDrivers())) fireEvent.change(screen.getByLabelText(LABELS[k]), { target: { value: String(v) } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('ELSEWHERE')).toBeTruthy() // navigated back to the workspace screen
  })

  it('lets the user clear a 0, strips leading zeros, and resets a blank box to 0 on blur', () => {
    open()
    const box = screen.getByLabelText('Vendor invoices per year')
    expect(box.value).toBe('0')
    fireEvent.change(box, { target: { value: '' } })
    expect(box.value).toBe('') // not forced back to "0" while typing
    fireEvent.change(box, { target: { value: '0500' } })
    expect(box.value).toBe('500')
    fireEvent.change(box, { target: { value: '' } })
    fireEvent.blur(box)
    expect(box.value).toBe('0')
    fireEvent.change(box, { target: { value: '12.50' } })
    fireEvent.blur(box)
    expect(box.value).toBe('12.5')
    expect(box.className).toContain('appearance:textfield') // spinner arrows hidden
  })

  it('has no range limits on the drivers: only filled and non-zero', async () => {
    open()
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: 'Tata Motors' } })
    fireEvent.change(screen.getByLabelText(/company nickname/i), { target: { value: 'TML' } })
    for (const [k, v] of Object.entries(defaultDrivers())) fireEvent.change(screen.getByLabelText(LABELS[k]), { target: { value: String(v) } })
    fireEvent.change(screen.getByLabelText('WACC (%)'), { target: { value: '250.5' } })
    fireEvent.change(screen.getByLabelText('Vendor invoices per year'), { target: { value: '9999999999999' } })
    for (const l of ['WACC (%)', 'Annual revenue (₹ Cr)']) {
      const el = screen.getByLabelText(l)
      expect(el.getAttribute('step')).toBe('any')
      expect(el.hasAttribute('min')).toBe(false)
      expect(el.hasAttribute('max')).toBe(false)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0][0].financials.drivers.wacc).toBe(250.5)
  })
})
