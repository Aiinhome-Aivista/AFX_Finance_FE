import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ChatChart from './ChatChart'

const base = { title: 'Total amount by status', x_label: 'Status', y_label: 'Total amount', labels: ['Open', 'Cleared', 'Blocked'], values: [1500000, 500000, 0] }

describe('ChatChart', () => {
  afterEach(cleanup)

  it.each([['bar', 3], ['line', 3], ['pie', 3]])('renders a %s chart with one mark per point', (chart_type, n) => {
    render(<ChatChart chart={{ ...base, chart_type }} />)
    expect(screen.getByTestId('chat-chart').dataset.chartType).toBe(chart_type)
    expect(screen.getAllByTestId('chart-mark')).toHaveLength(n)
    expect(screen.getByText('Total amount by status')).toBeTruthy()
  })

  it('shows formatted values in a bar tooltip', () => {
    render(<ChatChart chart={{ ...base, chart_type: 'bar' }} />)
    fireEvent.mouseEnter(screen.getAllByTestId('chart-mark')[0])
    expect(screen.getByRole('tooltip').textContent).toContain('Open')
    expect(screen.getByRole('tooltip').textContent).toMatch(/1,500,000|15,00,000/)
  })

  it('shows the percentage in a pie tooltip and legend', () => {
    render(<ChatChart chart={{ ...base, chart_type: 'pie' }} />)
    expect(screen.getByText('75.0%')).toBeTruthy()
    fireEvent.mouseEnter(screen.getAllByTestId('chart-mark')[0])
    expect(screen.getByRole('tooltip').textContent).toContain('Share: 75.0%')
  })

  it('renders nothing without a chart or with fewer than two points', () => {
    const { container, rerender } = render(<ChatChart chart={null} />)
    expect(container.innerHTML).toBe('')
    rerender(<ChatChart chart={{ ...base, labels: ['A'], values: [1], chart_type: 'bar' }} />)
    expect(container.innerHTML).toBe('')
  })
})
