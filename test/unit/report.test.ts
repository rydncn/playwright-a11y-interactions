import { describe, expect, it } from 'vitest'
import { allow, format, group, suggest } from '../../src/report.js'
import type { Fault, Report } from '../../src/index.js'

const fault = (selector: string, kind: Fault['kind'] = 'no-underline'): Fault => ({
  kind,
  theme: 'light',
  state: 'hover',
  selector,
  label: selector,
  detail: '',
})

describe('group', () => {
  it('counts faults by kind, theme, state and selector, keeping the first as the example', () => {
    const faults = [fault('.a'), fault('.a'), fault('.b'), fault('.a', 'repaint'), fault('.a')]
    const groups = group(faults)
    expect(groups.map((g) => [g.kind, g.selector, g.count])).toStrictEqual([
      ['no-underline', '.a', 3],
      ['no-underline', '.b', 1],
      ['repaint', '.a', 1],
    ])
    expect(groups[0]?.example).toBe(faults[0])
  })

  it('is empty for no faults', () => {
    expect(group([])).toStrictEqual([])
  })
})

describe('allow', () => {
  const known = { kind: 'no-underline' as const, selector: '.a', reason: 'Tracked in the backlog' }
  it('sets aside faults that match an allowance, and keeps the rest', () => {
    const faults = [fault('.a'), fault('.b'), fault('.a', 'repaint')]
    const result = allow(faults, [known])
    expect(result.faults.map((f) => [f.kind, f.selector])).toStrictEqual([
      ['no-underline', '.b'],
      ['repaint', '.a'],
    ])
    expect(result.allowed).toStrictEqual([faults[0]])
    expect(result.unused).toStrictEqual([])
  })

  it('matches theme and state only when the allowance names them', () => {
    const dark = { ...known, theme: 'dark' }
    const focus = { ...known, state: 'focus' as const }
    const result = allow([fault('.a')], [dark, focus])
    expect(result.faults).toHaveLength(1)
    expect(result.unused).toStrictEqual([dark, focus])
  })

  it('never sets aside a run that checked too little', () => {
    const tooFew = fault('.a', 'too-few')
    const result = allow([tooFew], [{ kind: 'too-few', selector: '.a', reason: 'no' }])
    expect(result.faults).toStrictEqual([tooFew])
  })
})

describe('format', () => {
  const report = (faults: Fault[]): Report => ({
    url: 'https://example.test/',
    checked: [{ theme: 'light', state: 'hover', count: 12 }],
    faults,
    groups: group(faults),
    allowed: [],
    unused: [],
    dismissed: [],
    advice: [],
  })

  it('says what was checked when nothing failed', () => {
    expect(format(report([]))).toBe(
      'playwright-a11y-interactions: no faults on https://example.test/\nChecked: light hover 12',
    )
  })

  it('lists each group once with its count, an example and what was wrong', () => {
    const one = { ...fault('.a'), label: 'Save', detail: 'Hover shows no underline.' }
    const text = format(report([one, one, { ...fault('.b', 'repaint'), detail: 'Repaints.' }]))
    expect(text).toBe(
      [
        'playwright-a11y-interactions: 3 faults in 2 groups on https://example.test/',
        'Checked: light hover 12',
        '',
        'no-underline · light · hover · .a (×2, e.g. "Save")',
        '  Hover shows no underline.',
        'repaint · light · hover · .b',
        '  Repaints.',
      ].join('\n'),
    )
  })

  it('mentions known faults and allowances that matched nothing', () => {
    const text = format({
      ...report([]),
      allowed: [fault('.a')],
      unused: [{ kind: 'repaint', selector: '.gone', reason: 'Old' }],
    })
    expect(text).toContain('Set aside as known: 1')
    expect(text).toContain('Allowance matched nothing, remove it: repaint · .gone (Old)')
  })

  it('says what was closed before checking, and what could not be', () => {
    const text = format({
      ...report([]),
      dismissed: [
        { notice: '#cookies', clicked: 'Reject all' },
        { notice: '.chat', clicked: null },
      ],
    })
    expect(text).toContain('Closed before checking: #cookies (Reject all)')
    expect(text).toContain('Could not close before checking: .chat')
  })
})

describe('suggest', () => {
  const fault: Fault = {
    kind: 'text-contrast',
    theme: 'dark',
    state: 'hover',
    selector: 'a[href="/x"]',
    label: 'X',
    detail: '',
  }
  const tooFew: Fault = { ...fault, kind: 'too-few', selector: 'a' }
  const of = (faults: Fault[]): Report => ({
    url: 'https://example.test/',
    checked: [],
    faults,
    groups: group(faults),
    allowed: [],
    unused: [],
    dismissed: [],
    advice: [],
  })

  it('writes one allowance per group, with selectors quoted safely', () => {
    const text = suggest(of([fault, fault, tooFew]))
    expect(text.match(/kind:/g)).toHaveLength(1)
    expect(text).toContain('selector: "a[href=\\"/x\\"]", theme: "dark", state: "hover"')
  })

  it('offers nothing when only too-few failed, which cannot be allowed', () => {
    expect(suggest(of([tooFew]))).toBe('')
  })
})
