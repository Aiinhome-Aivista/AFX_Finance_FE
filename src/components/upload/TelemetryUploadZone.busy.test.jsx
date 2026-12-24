import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'

vi.mock('../../api', () => ({ files: { list: vi.fn(async () => ({ files: [] })) } }))
vi.mock('../../lib/useWorkspaceAccess', () => ({ default: () => ({ readOnly: false }) }))
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ push: vi.fn(), success: vi.fn(), error: vi.fn() }) }))

import TelemetryUploadZone from './TelemetryUploadZone'
afterEach(cleanup)

const f = (status) => [{ id: 1, name: 'a.csv', ext: 'csv', status }]

describe('Data Input busy state', () => {
  it('reports busy and shows the loader while a file is processing', () => {
    const onBusyChange = vi.fn()
    render(<TelemetryUploadZone slug="x" initialFiles={f('processing')} onBusyChange={onBusyChange} />)
    expect(onBusyChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByTestId('data-processing-loader')).toBeTruthy()
  })
  it('reports not busy once every file is processed', () => {
    const onBusyChange = vi.fn()
    render(<TelemetryUploadZone slug="x" initialFiles={f('processed')} onBusyChange={onBusyChange} />)
    expect(onBusyChange).toHaveBeenLastCalledWith(false)
    expect(screen.queryByTestId('data-processing-loader')).toBeNull()
  })
})

describe('gap between upload and processing', () => {
  it('stays busy from the first byte until the file shows as processed, never dropping to idle in between', async () => {
    const { files } = await import('../../api')
    files.upload = vi.fn(async () => ({ id: 7 }))
    files.list.mockImplementation(() => new Promise((r) => setTimeout(() => r({ files: [{ id: 7, name: 'a.csv', ext: 'csv', status: 'uploaded' }] }), 120))) // the real refresh takes a moment
    const calls = []
    const { container } = render(<TelemetryUploadZone slug="x" initialFiles={[]} onBusyChange={(b) => calls.push(b)} />)
    const input = container.querySelector('input[type=file]')
    const file = new File(['a,b\n1,2'], 'a.csv', { type: 'text/csv' })
    const { fireEvent, waitFor } = await import('@testing-library/react')
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(files.upload).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 300)) // upload done, refresh landed
    await waitFor(() => expect(screen.getByTestId('data-processing-loader')).toBeTruthy())
    const firstTrue = calls.indexOf(true)
    expect(firstTrue).toBeGreaterThan(-1)
    expect(calls.slice(firstTrue).includes(false)).toBe(false) // no enabled window
  })
})
