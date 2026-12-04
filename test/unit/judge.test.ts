import { describe, expect, it } from 'vitest'
import { edge, indicator, judge, rings, type Context } from '../../src/judge.js'
import type { Measurement } from '../../src/measure.js'

const side = (color: string, width = 2) => ({ width, style: 'solid', color })

const rest: Measurement = {
  box: { x: 10, y: 10, width: 100, height: 40 },
  hasText: true,
  color: 'rgb(26, 26, 46)',
  fontSize: 16,
  fontWeight: 400,
  underline: false,
  decoration: '1px rgb(26, 26, 46) solid auto',
  background: 'rgba(0, 0, 0, 0)',
  under: [],
  behind: ['rgb(255, 255, 255)'],
  blocked: null,
  unread: null,
  runs: [],
  sampled: false,
  pixels: null,
  border: [1, 2, 3, 4].map(() => side('rgb(26, 26, 46)')),
  outline: { width: 0, style: 'none', color: 'rgb(26, 26, 46)', offset: 0 },
  boxShadow: 'none',
  transform: 'none',
  opacity: '1',
  inner: '',
  quiet: false,
  proxies: [],
  innerUnderline: false,
  hovered: false,
  focused: false,
  pressed: false,
  hiddenBy: null,
  clipped: false,
  beside: '',
}
const hover = (changes: Partial<Measurement>): Measurement => ({
  ...rest,
  hovered: true,
  ...changes,
})
const ctx: Context = {
  theme: 'light',
  state: 'hover',
  selector: '#b',
  label: 'B',
  rules: { noRepaint: false, hoverUnderline: false, hoverChange: true },
}
const kinds = (m: Measurement | null, c = ctx, r = rest) => judge(r, m, c).map((f) => f.kind)

describe('judge', () => {
  it('passes a hover that only underlines', () => {
    expect(judge(rest, hover({ underline: true }), ctx)).toStrictEqual([])
  })

  it('reports text contrast with the ratio to two places', () => {
    const faults = judge(rest, hover({ color: 'rgb(154, 154, 154)' }), ctx)
    expect(faults).toHaveLength(1)
    expect(faults[0]?.kind).toBe('text-contrast')
    expect(faults[0]?.ratio).toBe(2.81)
    expect(faults[0]?.detail).toMatch(/#9a9a9a on #ffffff.*4\.5:1/)
  })

  it('allows 3:1 for large text, and bold text from 18.66px', () => {
    const grey = { color: 'rgb(148, 148, 148)' }
    expect(kinds(hover({ ...grey, fontSize: 24 }))).toStrictEqual([])
    expect(kinds(hover({ ...grey, fontSize: 19, fontWeight: 700 }))).toStrictEqual([])
    expect(kinds(hover({ ...grey, fontSize: 19, fontWeight: 400 }))).toStrictEqual([
      'text-contrast',
    ])
  })

  it('reports an edge that drops below 3:1, but not one that was never there', () => {
    const faint = {
      background: 'rgb(245, 245, 245)',
      border: [1, 2, 3, 4].map(() => side('rgb(245, 245, 245)')),
    }
    expect(kinds(hover(faint))).toStrictEqual(['edge-contrast'])
    const bare = { ...rest, border: [1, 2, 3, 4].map(() => side('rgb(0, 0, 0)', 0)) }
    expect(kinds(hover({ ...faint, border: bare.border }), ctx, bare)).toStrictEqual([])
  })

  it('reports a faint focus outline, measured against what is behind it', () => {
    const focus = { ...ctx, state: 'focus' as const }
    const outline = { width: 2, style: 'solid', color: 'rgb(245, 245, 245)', offset: 2 }
    const faults = judge(rest, { ...rest, focused: true, outline }, focus)
    expect(faults.map((f) => [f.kind, f.ratio])).toStrictEqual([['focus-contrast', 1.09]])
  })

  it('counts the second colour a browser paints outside its own focus ring', () => {
    const focus = { ...ctx, state: 'focus' as const }
    const faint = { width: 1, style: 'auto', color: 'rgb(245, 245, 245)', offset: 0 }
    expect(kinds({ ...rest, focused: true, outline: faint }, focus)).toStrictEqual([
      'focus-contrast',
    ])
    const ringed = { ...faint, outer: 'rgb(0, 0, 0)' }
    expect(kinds({ ...rest, focused: true, outline: ringed }, focus)).toStrictEqual([])
  })

  it('calls a fading edge advice when a label still identifies the control', () => {
    const faint = {
      background: 'rgb(245, 245, 245)',
      border: [1, 2, 3, 4].map(() => side('rgb(245, 245, 245)')),
    }
    const labelled = judge(rest, hover(faint), ctx)
    expect(labelled.map((f) => [f.kind, f.advice])).toStrictEqual([['edge-contrast', true]])
    expect(labelled[0]?.detail).toMatch(/does not fail/)
    // An icon button has no label, and a field is found by its edge.
    const icon = { ...rest, hasText: false }
    const bare = judge(icon, { ...hover(faint), hasText: false }, ctx)
    expect(bare.map((f) => [f.kind, f.advice])).toStrictEqual([['edge-contrast', undefined]])
    const field = judge(rest, hover(faint), { ...ctx, field: true })
    expect(field.map((f) => [f.kind, f.advice])).toStrictEqual([['edge-contrast', undefined]])
  })

  it('calls a faint focus ring advice when it is the browser\u2019s own', () => {
    const focus = { ...ctx, state: 'focus' as const }
    const dark = { ...rest, behind: ['rgb(20, 22, 26)'], color: 'rgb(255, 255, 255)' }
    const own = { width: 3, style: 'auto', color: 'rgb(30, 40, 60)', offset: 0, native: true }
    const faults = judge(dark, { ...dark, focused: true, outline: own }, focus)
    expect(faults.map((f) => [f.kind, f.advice])).toStrictEqual([['focus-contrast', true]])
    const styled = { width: 3, style: 'solid', color: 'rgb(30, 40, 60)', offset: 0 }
    const theirs = judge(dark, { ...dark, focused: true, outline: styled }, focus)
    expect(theirs.map((f) => [f.kind, f.advice])).toStrictEqual([['focus-contrast', undefined]])
  })

  it('asks for a visible change on hover only as a house rule', () => {
    const off = { ...ctx, rules: { ...ctx.rules, hoverChange: false } }
    expect(kinds(hover({}), off)).toStrictEqual([])
    expect(kinds({ ...rest, focused: true }, { ...off, state: 'focus' })).toStrictEqual([
      'no-change',
    ])
  })

  it('never shows a failing ratio rounded up to the figure it needed', () => {
    // 4.4999:1, which fails and would round to 4.50.
    const near = judge(rest, hover({ color: 'rgb(103, 123, 117)', underline: true }), ctx)
    expect(near.map((f) => [f.kind, f.ratio])).toStrictEqual([['text-contrast', 4.49]])
    expect(near[0]?.detail).toContain('4.49:1')
  })

  it('reports no visible change', () => {
    expect(kinds(hover({}))).toStrictEqual(['no-change'])
  })

  it('applies house rules only when asked', () => {
    const darker = hover({ background: 'rgb(0, 0, 0)', color: 'rgb(255, 255, 255)' })
    const on = { ...ctx, rules: { noRepaint: true, hoverUnderline: true, hoverChange: true } }
    expect(kinds(darker)).toStrictEqual([])
    expect(kinds(darker, on)).toStrictEqual(['repaint', 'no-underline'])
  })

  it('refuses a control that moved or vanished rather than comparing it', () => {
    expect(kinds(null)).toStrictEqual(['not-same-element'])
    expect(kinds(hover({ box: { ...rest.box, y: 60 } }))).toStrictEqual(['not-same-element'])
  })

  it('never passes what it cannot measure', () => {
    expect(kinds(hover({ blocked: 'a gradient' }))).toStrictEqual(['not-checked'])
    expect(kinds({ ...rest, hovered: false })).toStrictEqual(['not-checked'])
    expect(kinds(hover({ color: 'oklch(0.5 0.1 200)' }))).toStrictEqual(['not-checked'])
  })
})

describe('opacity', () => {
  it("composites the control's own opacity over what is behind it", () => {
    // #000000 at half opacity on white paints #808080: 3.95:1.
    const faults = judge(rest, hover({ color: 'rgb(0, 0, 0)', opacity: '0.5' }), ctx)
    expect(faults.map((f) => [f.kind, f.ratio])).toStrictEqual([['text-contrast', 3.95]])
  })
})

describe('edge', () => {
  it('is null with no border and no fill', () => {
    expect(edge({ ...rest, border: [] })).toBeNull()
  })
})

describe('rings', () => {
  it('reads solid rings and leaves out soft shadows', () => {
    const found = rings(
      'rgb(255, 255, 255) 0px 0px 0px 6px, rgba(0, 0, 0, 0.2) 0px 2px 8px 0px, rgb(26, 26, 46) 0px 0px 0px 2px inset',
    )
    expect(found.map((r) => [r.colour.r, r.inset])).toStrictEqual([
      [255, false],
      [26, true],
    ])
    expect(rings('none')).toStrictEqual([])
  })
})

describe('indicator', () => {
  const dark = { ...rest, behind: ['rgb(16, 16, 16)'], focused: true }
  it('counts a dark outline inside a light ring on a dark page', () => {
    const outline = { width: 3, style: 'solid', color: 'rgb(16, 16, 16)', offset: 0 }
    const ring = { ...dark, outline, boxShadow: 'rgb(255, 255, 255) 0px 0px 0px 6px' }
    expect(indicator(ring)?.ratio).toBeGreaterThan(15)
    expect(indicator({ ...dark, outline })?.ratio).toBe(1)
  })
  it('counts a border that changed in focus, and not one that did not', () => {
    const red = [1, 2, 3, 4].map(() => side('rgb(248, 113, 113)'))
    expect(indicator({ ...dark, border: red }, dark)?.ratio).toBeGreaterThan(3)
    expect(indicator(dark, dark)).toBeNull()
  })
  it('is null with no outline and no ring', () => {
    expect(indicator(rest)).toBeNull()
  })
})

describe('a focus indicator of two rings', () => {
  // Neither ring reaches 3:1 against the mid-grey page or the mid-grey fill,
  // but the light ring against the dark one beside it is about 5:1: the pair
  // is what a person sees.
  const grey = 'rgb(128, 128, 128)'
  const twoRings: Measurement = {
    ...rest,
    focused: true,
    background: grey,
    behind: [grey],
    border: [],
    outline: { width: 2, style: 'solid', color: 'rgb(187, 187, 187)', offset: 0 },
    boxShadow: 'rgb(68, 68, 68) 0px 0px 0px 4px',
  }

  it('is measured ring against ring, not only against the page', () => {
    const found = indicator(twoRings, { ...rest, background: grey, behind: [grey], border: [] })
    expect(found?.ratio).toBeGreaterThan(4.5)
    expect(
      judge(
        { ...rest, background: grey, behind: [grey], border: [], color: 'rgb(0, 0, 0)' },
        { ...twoRings, color: 'rgb(0, 0, 0)' },
        {
          ...ctx,
          state: 'focus',
        },
      ).map((f) => f.kind),
    ).toStrictEqual([])
  })

  it('fails when the two rings are alike as well', () => {
    const alike = { ...twoRings, boxShadow: 'rgb(170, 170, 170) 0px 0px 0px 4px' }
    const found = indicator(alike, { ...rest, background: grey, behind: [grey], border: [] })
    expect(found?.ratio).toBeLessThan(3)
  })
})

describe('a label that already fails at rest', () => {
  const pale = { ...rest, color: 'rgb(170, 170, 170)' }
  it('is not reported in a state that leaves it as it was', () => {
    expect(kinds(hover({ color: 'rgb(170, 170, 170)', underline: true }), ctx, pale)).toStrictEqual(
      [],
    )
  })
  it('is reported when the state makes it worse, with both figures', () => {
    const faults = judge(pale, hover({ color: 'rgb(204, 204, 204)' }), ctx)
    expect(faults.map((f) => f.kind)).toStrictEqual(['text-contrast'])
    expect(faults[0]?.detail).toMatch(/1\.61:1.*2\.32:1 at rest/)
  })
  it('is not reported when the state makes it better but still short', () => {
    expect(kinds(hover({ color: 'rgb(153, 153, 153)' }), ctx, pale)).toStrictEqual([])
  })
})

describe('a focus change with no indicator', () => {
  const focus = { ...ctx, state: 'focus' as const }
  const plain = { ...rest, background: 'rgb(255, 255, 255)', border: [] }
  const focused = (changes: Partial<Measurement>): Measurement => ({
    ...plain,
    focused: true,
    ...changes,
  })
  it('fails when the fill, the text or a soft shadow barely changes', () => {
    expect(kinds(focused({ background: 'rgb(250, 250, 250)' }), focus, plain)).toStrictEqual([
      'no-change',
    ])
    expect(kinds(focused({ color: 'rgb(26, 26, 47)' }), focus, plain)).toStrictEqual(['no-change'])
    expect(
      kinds(focused({ boxShadow: 'rgba(0, 0, 0, 0.08) 0px 0px 6px 0px' }), focus, plain),
    ).toStrictEqual(['no-change'])
  })
  it('is advice between the floor and 3:1, and passes above it', () => {
    const weak = judge(plain, focused({ background: 'rgb(200, 200, 200)' }), focus)
    expect(weak.map((f) => [f.kind, f.advice])).toStrictEqual([['focus-contrast', true]])
    expect(
      kinds(focused({ background: 'rgb(26, 26, 46)', color: 'rgb(255, 255, 255)' }), focus, plain),
    ).toStrictEqual([])
  })
  it('passes a change of another kind, which it cannot put a figure on', () => {
    expect(kinds(focused({ underline: true }), focus, plain)).toStrictEqual([])
    expect(kinds(focused({ inner: 'x' }), focus, plain)).toStrictEqual([])
  })
})

describe('runs that come and go', () => {
  const run = (color: string, key: string) => ({
    color,
    fontSize: 16,
    fontWeight: 400,
    under: [],
    key,
  })
  const pale = run('rgb(170, 170, 170)', '0')
  const dark = run('rgb(26, 26, 46)', '1')
  const before = { ...rest, runs: [pale, dark] }

  it('AC71: a run that fades is caught when the state adds another run', () => {
    const after = hover({
      underline: true,
      runs: [pale, run('rgb(153, 153, 153)', '1'), run('rgb(26, 26, 46)', '2')],
    })
    expect(judge(before, after, ctx).map((f) => f.kind)).toStrictEqual(['text-contrast'])
  })

  it('AC71: a run already short at rest is not reported when another run appears', () => {
    const after = hover({ underline: true, runs: [pale, dark, run('rgb(26, 26, 46)', '2')] })
    expect(judge(before, after, ctx)).toStrictEqual([])
  })

  it('AC71: a run that was not there at rest is judged as it stands', () => {
    const after = hover({ underline: true, runs: [pale, dark, run('rgb(204, 204, 204)', '2')] })
    const faults = judge(before, after, ctx)
    expect(faults.map((f) => f.kind)).toStrictEqual(['text-contrast'])
    expect(faults[0]?.ratio).toBe(1.61)
  })

  it('AC29: a control still clipped to nothing in focus shows nothing', () => {
    const focus = { ...ctx, state: 'focus' as const }
    const after = { ...rest, focused: true, clipped: true }
    expect(judge({ ...rest, clipped: true }, after, focus).map((f) => f.kind)).toStrictEqual([
      'no-change',
    ])
  })
  it('AC71: a new run is judged as it stands, not against the worst there was', () => {
    const after = hover({ underline: true, runs: [pale, dark, run('rgb(153, 153, 153)', '2')] })
    const faults = judge(before, after, ctx)
    expect(faults.map((f) => f.kind)).toStrictEqual(['text-contrast'])
    expect(faults[0]?.ratio).toBe(2.85)
  })

  it('AC29: a clipped control whose focus shows beside it is left unjudged', () => {
    const focus = { ...ctx, state: 'focus' as const }
    const after = { ...rest, focused: true, clipped: true, beside: 'ring' }
    expect(judge({ ...rest, clipped: true }, after, focus)).toStrictEqual([])
  })
})
