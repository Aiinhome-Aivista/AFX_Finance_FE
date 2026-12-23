import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import KpiImpactGraph from './KpiImpactGraph'

afterEach(cleanup)
const graph = { nodes: [{ id: 'oar', name: 'OAR', x: 0, y: 0, original: '1M', updated: '2M', affected: true, edited: true }, { id: 'dso', name: 'DSO', x: 200, y: 0, original: '3' }], links: [{ from: 'dso', to: 'oar', label: 'drives' }] }

describe('KpiImpactGraph zoom', () => {
  it('zooms in, out and resets', () => {
    render(<KpiImpactGraph graph={graph} />)
    const level = () => screen.getByTestId('kpi-zoom-level').textContent
    expect(level()).toBe('100%')
    fireEvent.click(screen.getByLabelText('Zoom in'))
    expect(level()).toBe('125%')
    fireEvent.click(screen.getByLabelText('Zoom out'))
    fireEvent.click(screen.getByLabelText('Zoom out'))
    expect(level()).toBe('80%')
    fireEvent.click(screen.getByLabelText('Reset zoom'))
    expect(level()).toBe('100%')
  })
})
