import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import JourneyActivityLog from './JourneyActivityLog'

afterEach(cleanup)

const steps = [
  { key: 'template', label: 'Step 1', title: 'Template & Company Research', done: true, company: 'JK Tyre', scope: 'All Models', generated_at: '2026-12-01T10:00:00',
    nodes_added: 2, edges_added: 1, node_names: ['Truck Tyres', 'Radial Tyres'],
    sources: [{ url: 'https://www.jktyre.com/investor/ar.pdf', kind: 'Annual report (PDF)' }] },
  { key: 'business_input', label: 'Step 2', title: 'Business Input', done: true, asked: 3, answered: 1, skipped: 1, waiting: 1,
    questions: [{ question: 'Which segments?', answer: 'Trucks', status: 'answered' }, { question: 'Skipped one?', answer: null, status: 'skipped' }], proposals: [] },
  { key: 'data_input', label: 'Step 3', title: 'Data Input', done: true, files_count: 1, total_bytes: 2048,
    files: [{ id: 1, original_name: 'bsid.csv', size_bytes: 2048, created_at: '2026-12-02T10:00:00', mapped_entities: ['Receivables'] }] },
  { key: 'review', label: 'Step 4', title: 'Review & Conflict Resolution', done: false, differences: 3, entities: 2, relationships: 1, resolved: 1, pending: 2,
    decisions: [{ item: 'Receivables', decision: 'Accepted Data Input', note: 'Matches ledger' }], pending_items: ['Open Items', 'Budget'], template: null },
  { key: 'finalize', label: 'Step 5', title: 'Finalize Knowledge Graph', done: false, files_count: 0, files: [] },
]

describe('JourneyActivityLog', () => {
  it('shows each step with the real details and Step 5 as pending', () => {
    render(<JourneyActivityLog steps={steps} />)
    const link = screen.getByText('https://www.jktyre.com/investor/ar.pdf')
    expect(link.getAttribute('href')).toBe('https://www.jktyre.com/investor/ar.pdf')
    expect(screen.getByTestId('company-node-names').textContent).toContain('Truck Tyres')
    expect(screen.getByText(/2 questions asked · 1 answered/)).toBeTruthy()
    expect(screen.queryByText(/waiting/i)).toBeNull()
    expect(screen.getByText('Skipped one?')).toBeTruthy() // unanswered questions still show, on their own
    expect(screen.getByText('Trucks')).toBeTruthy()
    expect(screen.queryByText(/^(Done|Pending)$/)).toBeNull()
    expect(screen.getByText(/Mapped to: Receivables/)).toBeTruthy()
    expect(screen.getByText(/3 differences found/).textContent).toContain('1 resolved · 2 pending')
    expect(screen.getByText(/Accepted Data Input/)).toBeTruthy()
    expect(screen.getByTestId('journey-step-finalize').textContent).toContain('Pending')
    expect(screen.getByTestId('journey-step-finalize').textContent).toContain('0 files uploaded on the Finalize page')
    expect(screen.getByText(/1 file uploaded on the Data Input page/)).toBeTruthy()
  })
})
