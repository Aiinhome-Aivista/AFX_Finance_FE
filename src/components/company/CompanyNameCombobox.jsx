import { useEffect, useId, useRef, useState } from 'react'
import { auth } from '../../api'

const DEBOUNCE_MS = 280
const MIN_CHARS = 2
const defaultSearch = (q) => auth.searchCompanies(q) // looked up only when used

/** "Company name" with live suggestions (listed companies). It stays a free-text box: anything typed is accepted, a
 *  suggestion only fills this one field. Disabled/locked means a plain disabled input and no lookups at all. */
export default function CompanyNameCombobox({ value, onChange, disabled, maxLength, placeholder, className, search = defaultSearch, onCommit }) {
  const id = useId()
  const box = useRef(null)
  const typed = useRef(false) // lookups only follow the user's typing, never a value that was loaded or just picked
  const seq = useRef(0)
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [state, setState] = useState('idle') // idle | loading | done

  useEffect(() => {
    if (disabled || !typed.current) return undefined
    const q = String(value || '').trim()
    if (q.length < MIN_CHARS) { setItems([]); setOpen(false); setState('idle'); return undefined }
    const mine = ++seq.current
    setState('loading')
    const t = setTimeout(() => {
      Promise.resolve().then(() => search(q)).then(
        (r) => {
          if (mine !== seq.current) return // a newer keystroke owns the list
          const list = Array.isArray(r?.companies) ? r.companies : []
          setItems(list); setActive(-1); setState('done'); setOpen(true)
        },
        () => { if (mine === seq.current) { setItems([]); setState('done'); setOpen(false) } }, // lookup down: just a normal box
      )
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [value, disabled, search])

  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  const pick = (c) => {
    typed.current = false
    seq.current += 1 // drop any lookup still in flight
    onChange(c.name)
    if (onCommit) onCommit(c.name)
    setOpen(false); setItems([]); setActive(-1); setState('idle')
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { if (open) { e.preventDefault(); setOpen(false) } return }
    if (e.key === 'Tab') { setOpen(false); return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!items.length) return
      e.preventDefault()
      setOpen(true)
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % items.length : (a <= 0 ? items.length - 1 : a - 1)))
      return
    }
    if (e.key === 'Enter' && open && active >= 0 && items[active]) { e.preventDefault(); pick(items[active]) }
  }

  const listId = `${id}-list`
  return (
    <div ref={box} className="relative">
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        className={className}
        value={value || ''}
        onChange={(e) => { typed.current = true; onChange(e.target.value) }}
        onKeyDown={onKeyDown}
        onBlur={() => { if (onCommit && typed.current && String(value || '').trim().length >= 3) { typed.current = false; onCommit(String(value).trim()) } }}
        onFocus={() => { if (items.length && typed.current) setOpen(true) }}
        maxLength={maxLength}
        placeholder={disabled ? '' : placeholder}
        disabled={disabled}
      />
      {open && !disabled && (
        <ul
          id={listId}
          role="listbox"
          data-testid="company-suggestions"
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface py-1 text-sm shadow-2xl"
        >
          {items.map((c, i) => (
            <li
              key={`${c.name}|${c.symbol}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(c) }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 ${i === active ? 'bg-brand/15 text-ink' : 'text-ink hover:bg-surface2'}`}
            >
              <span className="min-w-0 truncate font-medium">{c.name}</span>
              {(c.symbol || c.exchange) && (
                <span className="shrink-0 text-[11px] text-mute">{[c.symbol, c.exchange].filter(Boolean).join(' · ')}</span>
              )}
            </li>
          ))}
          {state === 'done' && items.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-xs text-mute">No match found. You can keep the name you typed.</li>
          )}
        </ul>
      )}
    </div>
  )
}
