import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../api/kg0', () => ({
  workspace: { comparison: vi.fn(), saveReviewComment: vi.fn(), saveBaseTemplate: vi.fn(), reviewImpact: vi.fn() },
}))

import { workspace } from '../../api/kg0'
import OntologyComparison, { summarize, diffSummary, sideNote } from './OntologyComparison'
import BaseTemplateDialog from './BaseTemplateDialog'

const side = (status, extra) => ({
  status, attributes_added: [], attributes_removed: [], formulas_added: [], formulas_removed: [], data_sources: [], ...extra,
})

const payload = {
  has_business: true,
  has_data: true,
  building: false,
  review_comments: {},
  selected_base_template: null,
  relationships: [],
  items: [{
    id: 'node:budget', key: 'budget', name: 'BudgetMethodology', conflict: true, base: null,
    kg_temp_1: side('changed', { attributes_added: ['owner'] }),
    kg_temp_2: side('changed', { data_sources: [{ file: 'gl.csv', columns: ['amount'] }] }),
  }],
}

afterEach(cleanup)

beforeEach(() => {
  vi.clearAllMocks()
  workspace.comparison.mockResolvedValue(payload)
  workspace.saveReviewComment.mockImplementation(async (b) => ({ item_id: b.item_id, comment: b }))
  workspace.saveBaseTemplate.mockResolvedValue({})
  workspace.reviewImpact.mockResolvedValue({ executive_summary: 's', financial_impact: 'f', ripple_effect: 'r', governance_recommendation: 'g', source: 'ai' })
})

describe('Step 4 comparison', () => {
  it('shows the company-researched context on the Business Input side instead of "No business input yet"', async () => {
    workspace.comparison.mockResolvedValue({
      ...payload, has_business: true,
      items: [{ ...payload.items[0], kg_temp_1: side('unchanged'), kg_temp_2: side('added', { attributes_added: ['amount'] }), conflict: false }],
      company_research: { company: 'Acme', nodes_added: 9, edges_added: 14, groups: {}, sample: ['Retail', 'Wholesale'] },
    })
    render(<OntologyComparison model="ws" />)
    const ctx = await screen.findByTestId('company-context')
    expect(ctx.textContent).toContain('9 entities')
    expect(ctx.textContent).toContain('Retail, Wholesale')
    expect(screen.queryByText(/No business input yet/i)).toBeNull()
  })

  it('does not show the Business impact section (commented out)', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    expect(screen.queryByText('Business impact')).toBeNull()
    expect(workspace.reviewImpact).not.toHaveBeenCalled()
  })

  it('tells the user what the company research already added (All Models), and stays quiet when there is none', async () => {
    workspace.comparison.mockResolvedValue({ ...payload, company_research: { company: 'Acme', nodes_added: 12, edges_added: 20, groups: { 'Business Segments': 4, 'Company Risks': 3 } } })
    render(<OntologyComparison model="ws" />)
    const note = await screen.findByTestId('company-research')
    expect(note.textContent).toContain('12')
    expect(note.textContent).toContain('20')
    expect(note.textContent).toContain('4 business segments')
    cleanup()
    workspace.comparison.mockResolvedValue({ ...payload, company_research: { nodes_added: 0, edges_added: 0, groups: {} } })
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    expect(screen.queryByTestId('company-research')).toBeNull()
  })

  it('shows both sides without a suggestions panel and saves the resolution', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    expect(screen.getByText('Compare Business Input-based Ontology vs Data Input-based Ontology')).toBeTruthy()
    expect(screen.queryByText(/suggestion/i)).toBeNull()
    expect(screen.getAllByText('owner', { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getAllByText('gl.csv', { exact: false }).length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Accept Data Input' }))
    await waitFor(() => expect(workspace.saveReviewComment).toHaveBeenCalledWith({ model: 'ws', item_id: 'node:budget', choice: 'kg_temp_2', note: '' }))
    const box = screen.getByLabelText('Resolution notes for BudgetMethodology')
    fireEvent.change(box, { target: { value: 'Data is right' } })
    fireEvent.blur(box)
    await waitFor(() => expect(workspace.saveReviewComment).toHaveBeenLastCalledWith({ model: 'ws', item_id: 'node:budget', choice: 'kg_temp_2', note: 'Data is right' }))
  })

  it('never shows internal KG Temp names and styles the accept buttons as buttons', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    expect(document.body.textContent).not.toMatch(/KG Temp/i)
    const biz = screen.getByRole('button', { name: 'Accept Business Input' })
    const dat = screen.getByRole('button', { name: 'Accept Data Input' })
    expect(biz.className).toContain('bg-slate-800')
    expect(biz.className).toContain('border-emerald-500/40')
    expect(biz.className).toContain('cursor-pointer')
    expect(biz.className).toContain('hover:bg-emerald-600/20')
    expect(biz.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(biz)
    expect(biz.getAttribute('aria-pressed')).toBe('true')
    expect(biz.className).toContain('bg-emerald-600')
    expect(biz.textContent).toContain('✓')
    expect(dat.className).toContain('bg-slate-800')
    fireEvent.click(dat)
    expect(dat.className).toContain('bg-sky-600')
    expect(biz.className).toContain('bg-slate-800')
  })

  it('uses spacious cards, taller side panels and a comfortable notes box', async () => {
    const { container } = render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    const article = container.querySelector('article')
    expect(article.className).toContain('p-6')
    expect(article.className).toContain('space-y-5')
    expect(container.querySelector('section').className).toContain('space-y-5')
    expect(screen.getByText('BudgetMethodology').className).toContain('text-base')
    const sides = container.querySelectorAll('article .min-h-\\[120px\\]')
    expect(sides.length).toBe(2)
    sides.forEach((el) => expect(el.className).toContain('p-4'))
    expect(screen.getByLabelText('Resolution notes for BudgetMethodology').className).toContain('min-h-[56px]')
  })

  it.skip('writes business impact automatically, expanded by default, summary first with bold section headers', async () => {
    workspace.reviewImpact.mockResolvedValue({
      executive_summary: 'Budget accuracy improves for the finance team.',
      financial_impact: 'Forecast variance narrows.', ripple_effect: 'Flows into the P&L.',
      governance_recommendation: 'Name a data owner.', source: 'ai',
    })
    const { container } = render(<OntologyComparison model="ws" domain="F1 Planning" />)
    await screen.findByText('BudgetMethodology')
    const details = container.querySelector('article details')
    expect(details.open).toBe(true)
    const summary = await screen.findByText('Budget accuracy improves for the finance team.')
    expect(workspace.reviewImpact).toHaveBeenCalledWith('ws', 'node:budget', 'F1 Planning')
    expect(summary.className).toContain('font-semibold')
    const headers = Array.from(container.querySelectorAll('article details h4')).map((h) => h.textContent)
    expect(headers).toEqual(['Financial & P&L impact', 'Downstream & cross-model ripple effect',
      'Governance & control recommendation'])
    expect(container.querySelector('article details h4').className).toContain('font-bold')
    expect(screen.queryByText(/AI assistant was unavailable/)).toBeNull()
    // can still be collapsed and re-opened without refetching
    details.open = false
    fireEvent(details, new Event('toggle'))
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(workspace.reviewImpact).toHaveBeenCalledTimes(1)
  })

  it.skip('shows an animated spinner next to the analysing text while the impact loads', async () => {
    workspace.reviewImpact.mockReturnValue(new Promise(() => {}))
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    const text = await screen.findByText(/Analysing what this change means/)
    const spinner = screen.getByTestId('impact-spinner')
    expect(spinner.className).toContain('animate-spin')
    expect(spinner.parentElement).toBe(text.parentElement)
  })

  it.skip('says so when the impact was composed without the AI, and can retry after an error', async () => {
    workspace.reviewImpact.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({
      executive_summary: 'Composed summary.', financial_impact: 'f', ripple_effect: 'r',
      governance_recommendation: 'g', source: 'composed',
    })
    render(<OntologyComparison model="ws" />)
    await screen.findByText(/Could not write the impact: boom/)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('Composed summary.')
    expect(screen.getByText(/AI assistant was unavailable/)).toBeTruthy()
  })

  it('explains in plain words why the two inputs differ, from the real diff state', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    const t = screen.getByTestId('diff-summary').textContent
    expect(t).toContain('Both inputs modify this entity in different ways')
    expect(t).toContain('new attributes owner')
    const flags = { has_business: true, has_data: true }
    const it = (b, d) => ({ kg_temp_1: side(b), kg_temp_2: side(d) })
    expect(diffSummary(it('added', 'unchanged'), { ...flags, has_data: false })).toMatch(/newly added in the Business Input, and no Data Input has been provided yet/)
    expect(diffSummary(it('added', 'unchanged'), flags)).toMatch(/Data Input does not include it yet/)
    expect(diffSummary(it('unchanged', 'added'), flags)).toMatch(/only in the Data Input/)
    expect(diffSummary(it('removed', 'unchanged'), flags)).toMatch(/Business Input removes this entity while the Data Input keeps it/)
    expect(diffSummary(it('unchanged', 'unchanged'), flags)).toMatch(/no difference/)
    expect(diffSummary(it('changed', 'unchanged'), flags)).toMatch(/Business Input modifies this entity/)
    expect(diffSummary(it('added', 'unchanged'), flags).match(/[.!?](\s|$)/g).length).toBe(2) // structure + business reason
    expect(diffSummary(it('added', 'unchanged'), flags)).toMatch(/data has not caught up/)
  })

  it('adds a footer note inside each card from that side\'s own diff status', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    expect(screen.getByTestId('side-note-kg_temp_1').textContent).toMatch(/Business side updates “BudgetMethodology”.*owner/)
    expect(screen.getByTestId('side-note-kg_temp_2').textContent).toMatch(/Data side updates “BudgetMethodology”.*gl\.csv/)
    const item = { name: 'Chargeback', kg_temp_1: side('added', { attributes_added: ['chargeReason', 'chargeAmount'] }), kg_temp_2: side('unchanged') }
    const flags = { has_business: true, has_data: true }
    expect(sideNote(item, 'kg_temp_1', flags)).toMatch(/^Business side introduces “Chargeback” with new fields \(chargeReason, chargeAmount\), not present in the current data schema\. .+\.$/)
    expect(sideNote(item, 'kg_temp_2', flags)).toMatch(/^Data side remains on the existing baseline without “Chargeback” mapping or source fields yet\. .*chargeReason, chargeAmount.*mapped/)
    for (const tpl of ['kg_temp_1', 'kg_temp_2']) for (const st of ['added', 'changed', 'removed', 'unchanged'])
      expect(sideNote({ name: 'X', kg_temp_1: side(st), kg_temp_2: side(st) }, tpl, flags).match(/\.(\s|$)/g).length).toBe(2)
    const cls = screen.getByTestId('side-note-kg_temp_1').className
    expect(cls).toContain('text-sm') && expect(cls).not.toContain('italic')
    expect(screen.getByTestId('diff-summary').className).toContain('leading-relaxed')
    expect(sideNote(item, 'kg_temp_2', { ...flags, has_data: false })).toMatch(/No data has been connected yet/)
  })

  it('shows the five summary cards with counts from the differences', async () => {
    render(<OntologyComparison model="ws" />)
    await screen.findByText('BudgetMethodology')
    const cards = within(screen.getByTestId('summary-cards'))
    for (const l of ['entities added', 'entities modified', 'entities removed', 'links added', 'links relabelled'])
      expect(cards.getByText(l)).toBeTruthy()
    const counts = Array.from(screen.getByTestId('summary-cards').children).map((c) => c.children[0].textContent)
    expect(counts).toEqual(['0', '1', '0', '0', '0'])
  })

  it('counts added, modified, removed entities and added or relabelled links', () => {
    const st = (status) => ({ status })
    const items = [
      { kg_temp_1: st('added'), kg_temp_2: st('unchanged') },
      { kg_temp_1: st('added'), kg_temp_2: st('changed') },
      { kg_temp_1: st('unchanged'), kg_temp_2: st('removed') },
    ]
    const rels = [
      { id: 'e1', source_name: 'A', target_name: 'B', label: 'old', kg_temp_1: 'removed', kg_temp_2: null },
      { id: 'e2', source_name: 'A', target_name: 'B', label: 'new', kg_temp_1: 'added', kg_temp_2: null },
      { id: 'e3', source_name: 'C', target_name: 'D', label: 'uses', kg_temp_1: null, kg_temp_2: 'added' },
    ]
    expect(summarize(items, rels)).toEqual({
      entitiesAdded: 2, entitiesModified: 1, entitiesRemoved: 1, linksAdded: 1, linksRelabelled: 1 })
    expect(summarize([], [])).toEqual({
      entitiesAdded: 0, entitiesModified: 0, entitiesRemoved: 0, linksAdded: 0, linksRelabelled: 0 })
  })

  it('does not continue to Step 5 until a template is chosen and saved', async () => {
    const onContinue = vi.fn()
    render(<BaseTemplateDialog open model="ws" onCancel={() => {}} onContinue={onContinue} />)
    await screen.findByText(/Business Input-based template/)
    fireEvent.click(screen.getByText('Save and continue'))
    expect(onContinue).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('radio', { name: /Data Input-based template/ }))
    fireEvent.click(screen.getByText('Save and continue'))
    await waitFor(() => expect(onContinue).toHaveBeenCalled())
    expect(workspace.saveBaseTemplate).toHaveBeenCalledWith('ws', 'kg_temp_2')
  })
})

describe('Data Input explanation', () => {
  it('shows the plain-language data explanation instead of the generic note', async () => {
    const { Side } = await import('./OntologyComparison')
    render(<Side template="kg_temp_2" available note="Data side keeps it."
      change={{ status: 'changed', data_sources: [{ file: 'a.csv', columns: ['DMBTR'] }],
        data_explanation: 'Receivables means money owed. In the table “Open Items” the column “DMBTR” has values such as 1200.50.' }} />)
    expect(screen.getByTestId('data-explanation').textContent).toContain('Open Items')
    expect(screen.queryByTestId('side-note-kg_temp_2')).toBeNull()
  })
})
