/** Grouping faults into the report, setting known ones aside, and printing it. Pure. */
import type { Allowance, Fault, Group, Report } from './index.js'

/**
 * The `allow` selectors each fault's control matches as CSS, worked out in
 * the page while the control is found. Kept beside the faults, not on them,
 * so a fault stays plain data.
 */
export const matched = new WeakMap<Fault, string[]>()

/**
 * One group per kind, theme, state and selector, in the order each was first
 * seen, with how many faults it holds and the first as an example.
 */
export function group(faults: Fault[]): Group[] {
  const groups = new Map<string, Group>()
  for (const f of faults) {
    const key = [f.kind, f.theme, f.state, f.selector].join('\u0000')
    const found = groups.get(key)
    if (found) found.count += 1
    else
      groups.set(key, {
        kind: f.kind,
        theme: f.theme,
        state: f.state,
        selector: f.selector,
        count: 1,
        example: f,
      })
  }
  return [...groups.values()]
}

/**
 * Sets aside the faults an allowance names. `too-few` is never set aside: a
 * run that checked too little has not earned a pass. An allowance that
 * matched nothing comes back in `unused`, so the list cannot quietly rot.
 */
export function allow(
  faults: Fault[],
  allowances: Allowance[],
): { faults: Fault[]; allowed: Fault[]; unused: Allowance[] } {
  const used = new Set<Allowance>()
  const kept: Fault[] = []
  const allowed: Fault[] = []
  for (const f of faults) {
    const match =
      f.kind === 'too-few'
        ? undefined
        : allowances.find(
            (a) =>
              a.kind === f.kind &&
              (a.selector === f.selector || matched.get(f)?.includes(a.selector) === true) &&
              (a.theme === undefined || a.theme === f.theme) &&
              (a.state === undefined || a.state === f.state),
          )
    if (match) {
      used.add(match)
      allowed.push(f)
    } else kept.push(f)
  }
  return { faults: kept, allowed, unused: allowances.filter((a) => !used.has(a)) }
}

/**
 * An `allow` option that sets aside every fault in the report, one entry per
 * group, ready to paste into a test. Empty when nothing can be allowed.
 */
export function suggest(report: Report): string {
  const entries = report.groups
    .filter((g) => g.kind !== 'too-few')
    .map(
      (g) =>
        `    { kind: ${JSON.stringify(g.kind)}, selector: ${JSON.stringify(g.selector)}, theme: ${JSON.stringify(g.theme)}, state: ${JSON.stringify(g.state)}, reason: "TODO: say why this is set aside" },`,
    )
  if (entries.length === 0) return ''
  return [
    'To set these aside while you fix them, pass this and give each a reason:',
    '',
    '  allow: [',
    ...entries,
    '  ]',
  ].join('\n')
}

/** The report as text a person can read in a test failure or a log. */
export function format(report: Report): string {
  const checked = report.checked.map((c) => `${c.theme} ${c.state} ${String(c.count)}`).join(', ')
  const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`
  const lines =
    report.faults.length === 0
      ? [`playwright-a11y-interactions: no faults on ${report.url}`, `Checked: ${checked}`]
      : [
          `playwright-a11y-interactions: ${plural(report.faults.length, 'fault')} in ${plural(report.groups.length, 'group')} on ${report.url}`,
          `Checked: ${checked}`,
          '',
        ]
  for (const g of report.groups) {
    const label = g.example.label === '' ? '' : `e.g. "${g.example.label}"`
    const times = g.count > 1 ? `×${String(g.count)}` : ''
    const extra = [times, label].filter((part) => part !== '').join(', ')
    const head = `${g.kind} · ${g.theme} · ${g.state} · ${g.selector}`
    lines.push(g.count > 1 && extra !== '' ? `${head} (${extra})` : head)
    lines.push(`  ${g.example.detail}`)
  }
  if (report.advice.length > 0) {
    lines.push('', `Advice, not failures (${String(report.advice.length)}):`)
    for (const g of group(report.advice)) {
      const times = g.count > 1 ? ` (×${String(g.count)})` : ''
      lines.push(`${g.kind} · ${g.theme} · ${g.state} · ${g.selector}${times}`)
      lines.push(`  ${g.example.detail}`)
    }
  }
  for (const d of report.dismissed) {
    lines.push(
      d.clicked === null
        ? `Could not close before checking: ${d.notice}`
        : `Closed before checking: ${d.notice} (${d.clicked})`,
    )
  }
  if (report.allowed.length > 0) lines.push(`Set aside as known: ${String(report.allowed.length)}`)
  for (const a of report.unused) {
    lines.push(`Allowance matched nothing, remove it: ${a.kind} · ${a.selector} (${a.reason})`)
  }
  return lines.join('\n')
}
