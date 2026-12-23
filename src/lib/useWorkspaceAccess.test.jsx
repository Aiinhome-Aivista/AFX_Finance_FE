import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

import http from '../api/client'
import useWorkspaceAccess, { resetWorkspaceAccess } from './useWorkspaceAccess'
import TelemetryUploadZone from '../components/upload/TelemetryUploadZone'
import { Resolution } from '../components/review/OntologyComparison'
import { ToastProvider } from '../context/ToastContext'

const Probe = () => {
  const a = useWorkspaceAccess()
  return <span data-testid="p">{a.readOnly ? `ro:${a.createdByName}` : 'rw'}</span>
}

beforeEach(() => { resetWorkspaceAccess(); vi.clearAllMocks() })
afterEach(cleanup)

describe('read-only access to another user\'s published workspace', () => {
  it('reports read-only from the server, and stays editable when the server cannot tell', async () => {
    http.get.mockResolvedValue({ data: { read_only: true, created_by_name: 'a5' } })
    render(<Probe />)
    await waitFor(() => expect(screen.getByTestId('p').textContent).toBe('ro:a5'))
    cleanup(); resetWorkspaceAccess()
    http.get.mockRejectedValue(new Error('boom'))
    render(<Probe />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByTestId('p').textContent).toBe('rw')
  })

  it('hides upload and delete, and locks the resolution controls, when read-only', async () => {
    http.get.mockResolvedValue({ data: { read_only: true, created_by_name: 'a5' } })
    render(<ToastProvider><TelemetryUploadZone slug="f1" initialFiles={[{ id: 1, name: 'gl.csv', status: 'processed' }]} /></ToastProvider>)
    expect(await screen.findByTestId('upload-readonly')).toBeTruthy()
    expect(screen.queryByText('Browse Files')).toBeNull()
    expect(screen.queryByTitle('Delete file')).toBeNull()
    cleanup()
    render(<Resolution itemId="i" label="X" saved={null} onSave={vi.fn()} />)
    expect(await screen.findByTestId('resolution-readonly')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accept Business Input' }).disabled).toBe(true)
    expect(screen.getByLabelText('Resolution notes for X').readOnly).toBe(true)
  })

  it('keeps everything editable for the owner / own workspaces', async () => {
    http.get.mockResolvedValue({ data: { read_only: false } })
    render(<ToastProvider><TelemetryUploadZone slug="f1" initialFiles={[]} /></ToastProvider>)
    expect(await screen.findByText('Browse Files')).toBeTruthy()
    expect(screen.queryByTestId('upload-readonly')).toBeNull()
  })
})
