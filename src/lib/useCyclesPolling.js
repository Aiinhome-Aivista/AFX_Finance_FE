import { useEffect, useRef } from 'react'

/** The server writes the company-specific wording of the Operational Cycles in the background (cycles_status === 'pending').
 *  Ask again every few seconds until it is ready, without touching the rest of the page.
 *  fetcher() -> Promise<response>; onData(response) receives each answer. */
export default function useCyclesPolling(status, fetcher, onData, { everyMs = 5000, max = 60 } = {}) {
  const count = useRef(0)
  useEffect(() => {
    if (status !== 'pending') { count.current = 0; return undefined }
    const t = setInterval(() => {
      count.current += 1
      if (count.current > max) { clearInterval(t); return }
      Promise.resolve(fetcher()).then((r) => onData && onData(r)).catch(() => {})
    }, everyMs)
    return () => clearInterval(t)
  }, [status, fetcher, onData, everyMs, max])
}
