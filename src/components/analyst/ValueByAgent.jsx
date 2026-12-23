import { ADOPTION_MAX, ADOPTION_MIN, DEFAULT_ADOPTION, fmMoney, valueByAgent } from '../../lib/valueModel'

export const CELL = 'border border-slate-300 dark:border-slate-700/80'

/** "Value by agent": every row is drivers × benchmark × adoption, recomputed on each render from the live inputs. */
export default function ValueByAgent({ drivers, adoption }) {
  const a = adoption !== '' && adoption >= ADOPTION_MIN && adoption <= ADOPTION_MAX ? adoption : DEFAULT_ADOPTION
  const { rows, total } = valueByAgent(drivers, a)
  return (
    <section className="rounded-xl border border-slate-300 bg-slate-50 p-5 dark:border-slate-700/70 dark:bg-slate-900/60" aria-labelledby="vba-h" data-testid="value-by-agent">
      <h3 id="vba-h" className="text-base font-bold text-emerald-500">Value by agent</h3>
      <div className="mt-3 overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700">
          <table className="-m-px w-[calc(100%+2px)] border-collapse break-words text-left text-xs">
            <thead>
              <tr className="bg-slate-200 dark:bg-slate-800/90 text-[10.5px] uppercase tracking-wide text-mute">
                <th className={`${CELL} px-4 py-3 font-semibold`}>Agent</th>
                <th className={`${CELL} px-4 py-3 font-semibold`}>Value line</th>
                <th className={`${CELL} px-4 py-3 font-semibold`}>Formula (drivers × benchmark × adoption)</th>
                <th className={`${CELL} px-4 py-3 text-right font-semibold`}>Annual value</th>
                <th className={`${CELL} px-4 py-3 font-semibold`}>Benchmark source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className="align-top">
                  <td className={`${CELL} px-4 py-3 font-medium text-ink`}>{r.agent}</td>
                  <td className={`${CELL} px-4 py-3 text-ink`}>{r.line}</td>
                  <td className={`${CELL} px-4 py-3 text-mute`}>{r.formula}</td>
                  <td className={`${CELL} px-4 py-3 text-right font-bold text-ink whitespace-nowrap`}>{fmMoney(r.value)}</td>
                  <td className={`${CELL} px-4 py-3 text-mute`}>{r.source}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-200/70 font-semibold dark:bg-slate-800/60">
                <td colSpan={3} className={`${CELL} px-4 py-3 text-right text-sm font-bold text-ink`}>Total</td>
                <td className={`${CELL} px-4 py-3 text-right text-sm font-bold text-ink whitespace-nowrap`} data-testid="vba-total">{fmMoney(total)}</td>
                <td className={CELL} />
              </tr>
            </tfoot>
          </table>
      </div>
    </section>
  )
}
