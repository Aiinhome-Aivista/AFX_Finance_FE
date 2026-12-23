import { useCallback, useEffect, useRef, useState } from 'react'
import { streamKg0, workspace as workspaceApi } from '../../api/kg0'

const EMPTY = { status: 'idle', thoughts: [], nodes: [], edges: [], graph: null, companyName: null, error: '' }

/**
 * State of a workspace's KG 0: loads the saved graph, or researches it while collecting the live thought feed.
 * status: idle | loading | ready (can generate) | streaming | done | error
 */
export default function useKg0(model, { enabled, autoStart }) {
  const [state, setState] = useState(EMPTY)
  const abortRef = useRef(null)

  const generate = useCallback(async () => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const update = (fn) => { if (!ctrl.signal.aborted) setState(fn) }
    update((s) => ({ ...s, status: 'streaming', thoughts: [], nodes: [], edges: [], graph: null, error: '' }))
    try {
      let finished = false
      await streamKg0(model, ctrl.signal, (ev) => {
        if (ev.type === 'thought') update((s) => ({ ...s, thoughts: [...s.thoughts, ev.text] }))
        else if (ev.type === 'nodes') update((s) => ({ ...s, nodes: [...s.nodes, ...ev.nodes], edges: [...s.edges, ...ev.edges] }))
        else if (ev.type === 'done') { finished = true; update((s) => ({ ...s, status: 'done', graph: ev.graph })) }
        else if (ev.type === 'error') throw new Error(ev.message)
      })
      if (!finished) throw new Error('The connection closed before research finished.')
    } catch (e) {
      update((s) => ({ ...s, status: 'error', error: e.message || 'Research failed.' }))
    }
  }, [model])

  useEffect(() => {
    setState(EMPTY)
    if (!enabled || !model) return undefined
    let alive = true
    setState({ ...EMPTY, status: 'loading' })
    workspaceApi
      .kg0(model)
      .then((r) => {
        if (!alive) return
        setState({ ...EMPTY, status: r.kg_0 ? 'done' : 'ready', graph: r.kg_0, companyName: r.company_name })
        if (!r.kg_0 && r.company_name && autoStart) generate()
      })
      .catch(() => { if (alive) setState(EMPTY) }) // unknown workspace / older backend: behave as before
    return () => {
      alive = false
      abortRef.current?.abort()
    }
    // autoStart is read once per workspace on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, enabled, generate])

  return { ...state, generate }
}
