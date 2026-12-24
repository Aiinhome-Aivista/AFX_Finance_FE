import { useState } from 'react'
import { Eye, EyeOff, Loader2, Pencil, PlugZap, Trash2 } from 'lucide-react'
import admin from '../../api/admin'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import useAsync from '../../components/common/useAsync'
import { apiError, Async, Notice, PageHeader, Table } from './ui'

const iconBtn = 'btn-ghost inline-flex h-8 w-8 items-center justify-center !p-0 disabled:opacity-50'

/** Manage the LLM configurations the server can use. One is active; activating or editing the active one applies immediately (no restart).
 *  Stored API keys are never shown again: only a masked hint. */
export default function LlmConfig() {
  const st = useAsync(() => admin.llmConnections(), [])
  const [dlg, setDlg] = useState(null) // { item? } add / edit form
  const [del, setDel] = useState(null)
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState('')
  const [probe, setProbe] = useState({}) // id -> test result

  const act = async (key, fn, okText) => {
    setBusy(key); setNotice(null)
    try { st.setData(await fn()); setNotice({ text: okText }) } catch (e) { setNotice({ error: true, text: apiError(e) }) }
    setBusy(''); setDel(null)
  }
  const test = async (it) => {
    setBusy(`t${it.id}`)
    try { const r = await admin.testLlm({ id: it.id }); setProbe((p) => ({ ...p, [it.id]: r })) } catch (e) { setProbe((p) => ({ ...p, [it.id]: { ok: false, error: apiError(e) } })) }
    setBusy('')
  }

  return (
    <div>
      <PageHeader title="LLM Connections" hint="Each connection is stored in the database. Switch one ON to use it (all others turn off); changes apply to the running server immediately. .env no longer holds LLM settings.">
        <button className="btn-primary" onClick={() => setDlg({})}>+ Add Connection</button>
      </PageHeader>
      <Notice notice={notice} />
      <Async state={st}>
        {(d) => (
          <>
            {d.items.length === 0 && <p className="card mb-3 p-6 text-center text-sm text-muted">No connections yet. The app runs without an LLM (rule-based fallback) until you add one and make it active.</p>}
            {d.items.length > 0 && <Table rows={d.items} rowClass={(c) => (c.active ? 'bg-brand/5 outline outline-1 -outline-offset-1 outline-brand' : '')} cols={[
              { label: 'Name', render: (c) => <div className="font-medium">{c.name}</div> },
              { label: 'Mode / provider', render: (c) => `${c.mode} · ${c.provider}` },
              { label: 'Model', key: 'model' },
              { label: 'Base URL', render: (c) => <span className="break-all text-xs">{c.base_url || '—'}</span> },
              { label: 'API key', render: (c) => (c.api_key_set ? c.api_key_masked : '—') },
              { label: 'Timeout', render: (c) => `${c.timeout}s` },
              {
                label: '',
                render: (c) => (
                  <button type="button" role="switch" aria-checked={c.active} aria-label={`Use ${c.name}`} disabled={!!busy}
                    onClick={() => act(`a${c.id}`, () => admin.toggleLlm(c.id, !c.active), c.active ? `“${c.name}” turned off.` : `“${c.name}” turned on; the others are off.`)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50 ${c.active ? 'bg-brand' : 'bg-line'}`}>
                    <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${c.active ? 'translate-x-5' : 'translate-x-0.5'}`} />
                  </button>
                ),
              },
              {
                label: 'Actions',
                render: (c) => (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button type="button" title="Test connection" aria-label="Test" className={iconBtn} disabled={!!busy} onClick={() => test(c)}>
                      {busy === `t${c.id}` ? <Loader2 size={16} className="animate-spin" /> : <PlugZap size={16} />}
                    </button>
                    <button type="button" title="Edit connection" aria-label="Edit" className={iconBtn} onClick={() => setDlg({ item: c })}><Pencil size={16} /></button>
                    <button type="button" title="Delete connection" aria-label="Delete" className={`${iconBtn} text-bad hover:text-bad`} onClick={() => setDel(c)}><Trash2 size={16} /></button>
                    {probe[c.id] && (
                      <span role={probe[c.id].ok ? 'status' : 'alert'} className={`text-xs ${probe[c.id].ok ? 'text-ok' : 'text-bad'}`}>
                        {probe[c.id].ok ? `OK · ${probe[c.id].latency_ms} ms` : probe[c.id].error}
                      </span>
                    )}
                  </div>
                ),
              },
            ]} />}
            {dlg && <ConfigForm meta={d} item={dlg.item} onClose={() => setDlg(null)} onSaved={(list, text) => { st.setData(list); setNotice({ text }); setDlg(null) }} />}
          </>
        )}
      </Async>
      <ConfirmDialog open={!!del} danger title="Delete connection?" confirmLabel="Delete" busy={busy.startsWith('d')} onCancel={() => setDel(null)}
        onConfirm={() => act(`d${del.id}`, () => admin.deleteLlm(del.id), `“${del.name}” deleted.`)}>
        “{del?.name}” and its saved API key are permanently deleted from the database.
        {del?.active && <b className="mt-2 block text-bad">This connection is switched ON: after deleting it the app runs without an LLM until you switch another one on.</b>}
      </ConfirmDialog>
    </div>
  )
}

function ConfigForm({ meta, item, onClose, onSaved }) {
  const editing = !!item
  const [f, setF] = useState({ name: item?.name || '', mode: item?.mode || 'local', provider: item?.provider || '', model: item?.model || '', base_url: item?.base_url || '', timeout: item?.timeout || 180, api_key: '', activate: false })
  const [clearKey, setClearKey] = useState(false)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  const set = (k) => (e) => { setResult(null); setF((s) => ({ ...s, [k]: e.target.value })) }
  const body = () => ({ ...f, timeout: Number(f.timeout), ...(clearKey ? { clear_api_key: true } : {}) })

  const save = async (e) => {
    e.preventDefault(); setBusy('save'); setErr('')
    try { onSaved(editing ? await admin.updateLlm(item.id, body()) : await admin.createLlm(body()), editing ? 'Connection updated.' : 'Connection added.') } catch (x) { setErr(apiError(x)); setBusy('') }
  }
  const test = async () => {
    setBusy('test'); setErr(''); setResult(null)
    try { setResult(await admin.testLlm({ ...body(), ...(editing ? { id: item.id } : {}) })) } catch (x) { setResult({ ok: false, error: apiError(x) }) }
    setBusy('')
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={editing ? 'Edit connection' : 'Add connection'}>
      <form className="card max-h-[92vh] w-full max-w-xl space-y-3 overflow-y-auto p-5" onSubmit={save}>
        <h3 className="text-base font-semibold">{editing ? 'Edit connection' : 'Add connection'}</h3>
        <Field label="Name"><input className="input" value={f.name} onChange={set('name')} aria-label="Name" placeholder="e.g. OpenRouter – Mistral" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Mode"><select className="input" value={f.mode} onChange={set('mode')} aria-label="Mode">{meta.modes.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Provider"><input className="input" value={f.provider} onChange={set('provider')} aria-label="Provider" placeholder="e.g. ollama, openai, anthropic, openrouter, groq" /></Field>
          <Field label="Model"><input className="input" value={f.model} onChange={set('model')} aria-label="Model" /></Field>
          <Field label="Timeout (seconds)"><input className="input" type="number" min="5" max="900" value={f.timeout} onChange={set('timeout')} aria-label="Timeout" /></Field>
        </div>
        <Field label="Base URL"><input className="input" value={f.base_url} onChange={set('base_url')} aria-label="Base URL" placeholder="https://openrouter.ai/api/v1" /></Field>
        <Field label={item?.api_key_set && !clearKey ? `API key (saved: ${item.api_key_masked}; leave blank to keep)` : 'API key'}>
          <div className="relative">
            <input className="input pr-10" type={show ? 'text' : 'password'} autoComplete="new-password" value={f.api_key} onChange={set('api_key')} aria-label="API key" placeholder={item?.api_key_set ? '••••••••' : 'Not set'} />
            <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink" aria-label={show ? 'Hide API key' : 'Show API key'} onClick={() => setShow((v) => !v)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          {item?.api_key_set && <label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={clearKey} onChange={(e) => setClearKey(e.target.checked)} /> Remove the saved key</label>}
        </Field>
        {!editing && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.activate} onChange={(e) => setF((s) => ({ ...s, activate: e.target.checked }))} /> Switch this connection ON now</label>}
        {result && (
          <div role={result.ok ? 'status' : 'alert'} className={`rounded-xl border px-3 py-2 text-sm ${result.ok ? 'border-ok/40 bg-ok/10 text-ok' : 'border-bad/40 bg-bad/10 text-bad'}`}>
            {result.ok ? `Connection OK (${result.provider}, ${result.latency_ms} ms). Model replied: “${result.reply}”` : `Connection failed: ${result.error}`}
          </div>
        )}
        {err && <p role="alert" className="text-xs text-bad">{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={!!busy}>Cancel</button>
          <button type="button" className="btn-ghost" onClick={test} disabled={!!busy}>{busy === 'test' ? 'Testing…' : 'Test connection'}</button>
          <button type="submit" className="btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Add'}</button>
        </div>
      </form>
    </div>
  )
}

const Field = ({ label, children }) => <label className="block text-xs font-medium text-ink">{label}<div className="mt-1 font-normal">{children}</div></label>
