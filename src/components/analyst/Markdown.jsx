import { Fragment } from 'react'

// Small, safe Markdown renderer for chat answers: paragraphs, line breaks, **bold**, `- ` bullets and `1. ` numbered lists.
// It builds React elements (never HTML strings), so model output cannot inject markup.
function inline(text, keyBase) {
  return String(text).split(/(\*\*[^*]+\*\*)/g).map((part, i) => (
    /^\*\*[^*]+\*\*$/.test(part) ? <strong key={`${keyBase}-${i}`} className="font-semibold">{part.slice(2, -2)}</strong> : <Fragment key={`${keyBase}-${i}`}>{part}</Fragment>
  ))
}

export function parseBlocks(text) {
  const blocks = []
  let cur = null
  const flush = () => { if (cur) blocks.push(cur); cur = null }
  for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const ul = line.match(/^\s*[-*•]\s+(.*)$/)
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/)
    if (!line.trim()) { flush(); continue }
    const kind = ul ? 'ul' : ol ? 'ol' : 'p'
    const content = ul ? ul[1] : ol ? ol[1] : line.trim()
    if (kind === 'p') {
      if (cur?.kind === 'p') cur.lines.push(content)
      else { flush(); cur = { kind: 'p', lines: [content] } }
    } else if (cur?.kind === kind) cur.items.push(content)
    else { flush(); cur = { kind, items: [content] } }
  }
  flush()
  return blocks
}

export default function Markdown({ text, className = '' }) {
  const blocks = parseBlocks(text)
  return (
    <div className={`space-y-2 ${className}`} data-testid="markdown">
      {blocks.map((b, i) => {
        if (b.kind === 'ul') return <ul key={i} className="list-disc space-y-0.5 pl-5">{b.items.map((t, j) => <li key={j}>{inline(t, `${i}.${j}`)}</li>)}</ul>
        if (b.kind === 'ol') return <ol key={i} className="list-decimal space-y-0.5 pl-5">{b.items.map((t, j) => <li key={j}>{inline(t, `${i}.${j}`)}</li>)}</ol>
        return (
          <p key={i}>
            {b.lines.map((t, j) => <Fragment key={j}>{j > 0 && <br />}{inline(t, `${i}.${j}`)}</Fragment>)}
          </p>
        )
      })}
    </div>
  )
}
