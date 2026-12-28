import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import Chart from './MiniCharts'

describe('Chart', () => {
  it.each(['bar', 'horizontal_bar'])('draws one bar per point for a "%s" chart (the chat returns type "bar")', (type) => {
    const { container } = render(
      <div style={{ width: 400, height: 200 }}>
        <Chart chart={{ type, title: 'sum DMBTR by SHKZB', data: [{ label: 'H', value: 1849720009.6 }, { label: 'S', value: 1849720009.6 }] }} />
      </div>,
    )
    expect(container.querySelector('svg')).not.toBeNull()
    expect(container.querySelectorAll('svg rect').length).toBeGreaterThanOrEqual(2)
  })
})
