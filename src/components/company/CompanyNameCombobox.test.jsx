import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CompanyNameCombobox from './CompanyNameCombobox'
import ProfileFields, { useProfileState } from './ProfileFields'

const list = { companies: [{ name: 'Tata Steel Ltd', symbol: 'TATASTEEL', exchange: 'India' }, { name: 'Tata Consultancy Services Limited', symbol: 'TCS.NS', exchange: 'NSE' }] }
const flush = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(300) }) }

function Host({ search, disabled = false, initial = '' }) {
  const [v, setV] = useState(initial)
  return <><CompanyNameCombobox value={v} onChange={setV} search={search} disabled={disabled} /><output data-testid="v">{v}</output></>
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Company name autocomplete', () => {
  it('waits for the typing to pause, then lists official names with ticker and exchange', async () => {
    const search = vi.fn().mockResolvedValue(list)
    render(<Host search={search} />)
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'ta' } }); fireEvent.change(box, { target: { value: 'tata' } })
    expect(search).not.toHaveBeenCalled()
    await flush()
    expect(search).toHaveBeenCalledTimes(1)
    expect(search).toHaveBeenCalledWith('tata')
    expect(screen.getByText('Tata Steel Ltd')).toBeTruthy()
    expect(screen.getByText('TATASTEEL · India')).toBeTruthy()
  })

  it('does not search below 2 characters, and not for a value that was loaded rather than typed', async () => {
    const search = vi.fn().mockResolvedValue(list)
    const { rerender } = render(<Host search={search} initial="Saved Co" />)
    await flush()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 't' } })
    await flush()
    expect(search).not.toHaveBeenCalled()
    rerender(<Host search={search} initial="Saved Co" />)
  })

  it('fills the name on click or Enter, closes, and does not search again for the picked name', async () => {
    const search = vi.fn().mockResolvedValue(list)
    render(<Host search={search} />)
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'tata' } })
    await flush()
    fireEvent.mouseDown(screen.getByText('Tata Consultancy Services Limited'))
    expect(screen.getByTestId('v').textContent).toBe('Tata Consultancy Services Limited')
    expect(screen.queryByRole('listbox')).toBeNull()
    await flush()
    expect(search).toHaveBeenCalledTimes(1)

    fireEvent.change(box, { target: { value: 'tata s' } })
    await flush()
    fireEvent.keyDown(box, { key: 'ArrowDown' }); fireEvent.keyDown(box, { key: 'ArrowDown' }); fireEvent.keyDown(box, { key: 'ArrowUp' })
    expect(box.getAttribute('aria-activedescendant')).toMatch(/opt-0$/)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('v').textContent).toBe('Tata Steel Ltd')
  })

  it('closes on Escape and on a click outside, and keeps a manually typed name', async () => {
    const search = vi.fn().mockResolvedValue(list)
    render(<Host search={search} />)
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'My Private Co' } })
    await flush()
    expect(screen.getByRole('listbox')).toBeTruthy()
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.change(box, { target: { value: 'My Private Co 2' } }); await flush()
    expect(screen.getByRole('listbox')).toBeTruthy()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByTestId('v').textContent).toBe('My Private Co 2')
    fireEvent.keyDown(box, { key: 'Enter' }) // nothing highlighted: Enter never replaces what was typed
    expect(screen.getByTestId('v').textContent).toBe('My Private Co 2')
  })

  it('stays an ordinary box when the lookup fails, and shows a hint for no match', async () => {
    render(<Host search={vi.fn().mockRejectedValue(new Error('down'))} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'acme' } })
    await flush()
    expect(screen.queryByRole('listbox')).toBeNull()
    cleanup()
    render(<Host search={vi.fn().mockResolvedValue({ companies: [] })} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzzz' } })
    await flush()
    expect(screen.getByText(/No match found/)).toBeTruthy()
  })

  it('locked: a disabled box that never searches', async () => {
    const search = vi.fn().mockResolvedValue(list)
    render(<Host search={search} disabled initial="Locked Co" />)
    const box = screen.getByRole('combobox')
    expect(box.disabled).toBe(true)
    fireEvent.change(box, { target: { value: 'tata' } })
    await flush()
    expect(search).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('in the Company Profile form', () => {
  it('picking a company never touches the nickname', async () => {
    vi.mock('../../api', () => ({ auth: { searchCompanies: vi.fn().mockResolvedValue({ companies: [{ name: 'Infosys Limited', symbol: 'INFY', exchange: 'India' }] }) } }))
    function Form() {
      const state = useProfileState({ company_nickname: 'MINE' })
      return <><ProfileFields state={state} showValue={false} /><output data-testid="nick">{state.form.company_nickname}</output><output data-testid="name">{state.form.company_name}</output></>
    }
    render(<Form />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'infosys' } })
    await flush()
    fireEvent.mouseDown(screen.getByText('Infosys Limited'))
    expect(screen.getByTestId('name').textContent).toBe('Infosys Limited')
    expect(screen.getByTestId('nick').textContent).toBe('MINE')
  })
})
