import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const businessValue = vi.fn()
const benchmarks = vi.fn()
vi.mock('../../api', () => ({ analyst: { businessValue: (...a) => businessValue(...a), benchmarks: (...a) => benchmarks(...a) } }))

import BusinessValueSimulation from './BusinessValueSimulation'
import AnalystSidebar from './AnalystSidebar'
import { computeHeadline, defaultDrivers } from '../../lib/valueModel'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  benchmarks.mockResolvedValue({
    source: 'ai',
    benchmarks: [
      { key: 'reconAuto', benchmark: 'Reconciliation & journal automation', value: '70% share of task hours', source: 'Related entities in this workspace: Bank Reconciliation Item.' },
      { key: null, benchmark: 'Close calendar adherence', value: 'target 100%', source: 'Month-End Close Calendar is in the baseline.' },
    ],
    basis_note: 'Figures combine your drivers, these benchmarks and the adoption ramp for Client Co.',
  })
  businessValue.mockResolvedValue({
    org_type: 'consultant', source: 'client_company_profile',
    profile: { company_name: 'Client Co', company_nickname: 'CLI', financials: { drivers: defaultDrivers(), adoption_pct: 60, headline: computeHeadline(defaultDrivers(), 60) } },
  })
})

describe('Business Value Simulation', () => {
  it('the sidebar hides Command center, Receivables, Business Value Simulation and Assumptions for now', () => {
    render(<MemoryRouter><AnalystSidebar onSelectTab={() => {}} collapsed={false} /></MemoryRouter>)
    const labels = screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /Command|Receivables|Assumptions|Business Value/.test(t))
    expect(labels).toEqual([])
  })

  it('loads the saved baseline into the drivers, slider and 5 cards, and supports what-if', async () => {
    render(<BusinessValueSimulation wf="5" />)
    expect(await screen.findByLabelText('Annual revenue (₹ Cr)')).toBeTruthy()
    expect(businessValue).toHaveBeenCalledWith('5')
    expect(screen.getByLabelText('Annual revenue (₹ Cr)').value).toBe('500')
    expect(screen.getByLabelText('Adoption ramp percent').value).toBe('60')
    expect(screen.queryByLabelText(/company nickname/i)).toBeNull() // no profile basics here
    const cards = within(screen.getByTestId('headline-cards'))
    expect(cards.getByText('$345K')).toBeTruthy()
    expect(cards.getByText('12d → 8d')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Compute value' })).toBeTruthy()

    // every Value-by-agent row follows the same inputs; the Total row matches the headline card
    expect(screen.getByRole('heading', { name: 'Value by agent' }).className).toContain('text-emerald-500')
    const vba = within(screen.getByTestId('value-by-agent'))
    for (const h of ['Agent', 'Value line', 'Formula (drivers × benchmark × adoption)', 'Annual value', 'Benchmark source']) expect(vba.getByText(h)).toBeTruthy()
    expect(vba.getAllByText('Invoice Capture & Matching Agent').length).toBe(2)
    expect(vba.getByText('Reconciliation Agent')).toBeTruthy()
    expect(vba.getByText('Close Task Orchestrator')).toBeTruthy()
    expect(vba.getByText('Report Compilation Agent')).toBeTruthy()
    expect(vba.getByText('$144K')).toBeTruthy()
    expect(vba.getByTestId('vba-total').textContent).toBe('$345K')

    fireEvent.change(screen.getByLabelText('Adoption ramp slider'), { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText('Vendor invoices per year'), { target: { value: '120000' } })
    expect(cards.queryByText('$345K')).toBeNull()
    expect(vba.getByTestId('vba-total').textContent).toBe('$856K') // 100% adoption, with 2x invoices
    expect(vba.queryByText('$144K')).toBeNull()

    expect(screen.queryByRole('button', { name: /reset to company baseline/i })).toBeNull() // removed
    // box styling, a visible Total row, and room to scroll past it above the chat bar
    const box = screen.getByTestId('value-by-agent')
    expect(box.className).toContain('rounded-xl')
    expect(box.className).toContain('border')
    expect(box.className).toContain('p-5')
    // full grid: every header, body and Total cell has its own border; header and Total rows are shaded
    const table = box.querySelector('table')
    expect(box.querySelector('.overflow-x-auto, .overflow-auto')).toBeNull() // no inner scrollbar
    expect(table.className).toContain('border-collapse')
    const cells = Array.from(table.querySelectorAll('th, td'))
    expect(cells.length).toBe(5 + 5 * 5 + 3) // header + 5 rows x 5 + Total row (label, value, empty)
    expect(cells.every((c) => c.className.includes('border '))).toBe(true)
    expect(table.querySelector('thead tr').className).toContain('bg-slate-200')
    expect(vba.getByTestId('vba-total').closest('tr').className).toContain('font-semibold')
    expect(table.parentElement.className).toMatch(/rounded-lg.*overflow-hidden|overflow-hidden.*rounded-lg/)
    expect(screen.getByTestId('business-value-simulation').className).toMatch(/overflow-y-auto/)
    expect(screen.getByTestId('business-value-simulation').className).toContain('pb-32')
  })

  it('makes only the 15 value drivers view-only for a Data Analyst; adoption and Compute value stay usable', async () => {
    render(<BusinessValueSimulation wf="5" readOnlyDrivers />)
    const rev = await screen.findByLabelText('Annual revenue (₹ Cr)')
    expect(rev.readOnly).toBe(true)
    expect(rev.className).toContain('cursor-not-allowed')
    expect(screen.getByText('Value drivers (view only)')).toBeTruthy()
    expect(screen.queryByText(/Value drivers \(edit\)/)).toBeNull()
    fireEvent.change(rev, { target: { value: '900' } })
    expect(rev.value).toBe('500') // typing is ignored
    const adoption = screen.getByLabelText('Adoption ramp percent')
    expect(adoption.disabled).toBe(false)
    fireEvent.change(adoption, { target: { value: '80' } })
    expect(adoption.value).toBe('80')
    expect(screen.getByLabelText('Adoption ramp slider').disabled).toBe(false)
    expect(screen.getByRole('button', { name: 'Compute value' }).disabled).toBe(false)
  })

  it('shows a spinner and skeleton rows in the Benchmarks card while loading, then the real rows', async () => {
    let done
    benchmarks.mockReturnValue(new Promise((r) => { done = r }))
    render(<BusinessValueSimulation wf="5" />)
    const loading = await screen.findByTestId('benchmarks-loading')
    expect(within(loading).getByText(/Fetching relevant industry benchmarks/)).toBeTruthy()
    expect(within(loading).getAllByTestId('benchmark-skeleton-row').length).toBe(5)
    for (const h of ['Benchmark', 'Value']) expect(within(loading).getByText(h)).toBeTruthy()
    expect(screen.queryByTestId('basis-discipline')).toBeNull()
    done({ source: 'ai', benchmarks: [{ key: 'reconAuto', benchmark: 'Reconciliation & journal automation', value: '70%', source: 'Full-population screening' }], basis_note: 'Note.' })
    expect(await screen.findByText('Full-population screening')).toBeTruthy()
    expect(screen.queryByTestId('benchmarks-loading')).toBeNull()
    expect(screen.getByTestId('basis-discipline')).toBeTruthy()
  })

  it('keeps the drivers editable for every other role', async () => {
    render(<BusinessValueSimulation wf="5" />)
    const rev = await screen.findByLabelText('Annual revenue (₹ Cr)')
    expect(rev.readOnly).toBe(false)
    expect(screen.getByText('Value drivers (edit)')).toBeTruthy()
  })

  it('explains when no baseline was saved and still allows a what-if', async () => {
    businessValue.mockResolvedValue({ org_type: 'member', source: 'company_profile', profile: null })
    render(<BusinessValueSimulation wf="5" />)
    expect(await screen.findByText(/No financial baseline has been saved/)).toBeTruthy()
    expect(screen.getByLabelText('Annual revenue (₹ Cr)').value).toBe('0')
  })

  it('shows the workspace-generated Benchmarks table and the Basis discipline box under Value by agent', async () => {
    render(<BusinessValueSimulation wf="5" />)
    const section = await screen.findByTestId('benchmarks-used')
    expect(benchmarks).toHaveBeenCalledWith('5')
    expect((await within(section).findByRole('heading')).className).toContain('text-emerald-500')
    expect(within(section).getByText('Benchmarks used (embedded from the finance ontology — verbatim where sourced)')).toBeTruthy()
    for (const h of ['Benchmark', 'Value', 'Source (ontology, sanitized)']) expect(within(section).getByText(h)).toBeTruthy()
    expect(await within(section).findByText('Reconciliation & journal automation')).toBeTruthy()
    expect(within(section).getByText('Month-End Close Calendar is in the baseline.')).toBeTruthy()
    const table = section.querySelector('table')
    expect(section.querySelector('.overflow-x-auto')).toBeNull() // no scrollbar inside the card
    expect(table.className).toContain('border-collapse')
    expect(Array.from(table.querySelectorAll('th, td')).every((c) => c.className.includes('border '))).toBe(true)
    const note = screen.getByTestId('basis-discipline')
    expect(note.textContent).toMatch(/^Basis discipline:/)
    expect(note.className).toContain('rounded-lg')
    expect(note.textContent).toContain('Client Co')
    // order: Value by agent first, then Benchmarks, then the note
    const order = [screen.getByTestId('value-by-agent'), section, note]
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('keeps the simulator usable and offers Retry when benchmarks fail to load', async () => {
    benchmarks.mockRejectedValue(new Error('LLM busy'))
    render(<BusinessValueSimulation wf="5" />)
    expect(await screen.findByText('LLM busy')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.getByLabelText('Annual revenue (₹ Cr)')).toBeTruthy()
  })
})
