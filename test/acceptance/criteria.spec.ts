/**
 * One test or more per acceptance criterion in docs/design.md, each naming
 * its number. They drive real Chromium, Firefox and WebKit against the fixture pages; nothing is
 * mocked (ADR 0003). Every test asserts on something the gate has to find or
 * count, so none can pass against a gate that checks nothing.
 */
import { expect, test } from '@playwright/test'
import {
  assertStates,
  checkStates,
  type Allowance,
  formatReport,
  type Fault,
  type FaultKind,
  type Report,
} from '../../src/index.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { open } from './fixture.js'

const of = (report: Report, kind: FaultKind): Fault[] =>
  report.faults.filter((f) => f.kind === kind)
const on = (faults: Fault[], selector: string): Fault[] =>
  faults.filter((f) => f.selector === selector)
const count = (report: Report, theme: string, state: string): number =>
  report.checked.find((c) => c.theme === theme && c.state === state)?.count ?? 0

test('AC1: it finds every control a person can point at or tab to', async ({ page }) => {
  await open(page, 'ac1-every-control.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(7)
})

test('AC2: it fails when it checks too few controls', async ({ page }) => {
  await open(page, 'ac2-no-controls.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  const tooFew = of(report, 'too-few')
  expect(tooFew).toHaveLength(1)
  expect(tooFew[0]?.detail).toMatch(/0 .*minimum.* 1/)
})

test('AC3: it never compares two different elements', async ({ page }) => {
  await open(page, 'ac3-inserted-on-hover.html')
  // With noRepaint on, comparing the hovered button with the injected one (whose
  // fill differs) would show up as a repaint on #first.
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { noRepaint: true },
  })
  expect(
    report.faults.filter((f) => f.selector === '#first' && f.kind !== 'not-same-element'),
  ).toEqual([])
  // The injected button's fill must never appear as a change on the hovered one.
  const compared = report.faults.filter((f) => f.kind !== 'not-same-element')
  expect(compared.map((f) => f.detail).join('\n')).not.toMatch(/e8e9f0|232, 233, 240/i)
  expect(on(of(report, 'not-same-element'), '#first').length).toBeLessThanOrEqual(1)
  expect(count(report, 'light', 'hover')).toBeGreaterThanOrEqual(2)
})

test('AC4: text that loses contrast in a state fails, with 3:1 for large text', async ({
  page,
}) => {
  await open(page, 'ac4-text-contrast.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  const text = of(report, 'text-contrast')
  expect(on(text, '#small')).toHaveLength(1)
  expect(on(text, '#small')[0]?.ratio).toBeCloseTo(2.81, 2)
  expect(on(text, '#large')).toHaveLength(0)
  expect(count(report, 'light', 'hover')).toBe(2)
})

test('AC5: an edge that loses contrast in a state fails (1.09:1 and 1.26:1)', async ({ page }) => {
  await open(page, 'ac5-edge-contrast.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  // A control with no label is found by its edge: WCAG 1.4.11 fails.
  expect(report.faults.map((f) => [f.kind, f.selector, f.ratio])).toEqual([
    ['edge-contrast', '#icon', 1.09],
  ])
  // A label still identifies the other two, so theirs is advice.
  expect(report.advice.map((f) => [f.kind, f.selector, f.ratio])).toEqual([
    ['edge-contrast', '#on-white', 1.09],
    ['edge-contrast', '#on-band', 1.26],
  ])
  expect(formatReport(report)).toContain('Advice, not failures (2):')
})

test('AC5: a hover that only underlines passes', async ({ page }) => {
  await open(page, 'ac5-edge-contrast.fixed.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(report.faults).toEqual([])
})

test('AC6: a semi-transparent background is composited, not treated as solid', async ({ page }) => {
  await open(page, 'ac6-composited.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  const text = on(of(report, 'text-contrast'), '#on-card')
  expect(text).toHaveLength(1)
  expect(text[0]?.ratio).toBeCloseTo(2.5, 2)
})

test('AC6: a gradient behind a control is measured from pixels, never passed unread', async ({
  page,
}) => {
  await open(page, 'ac6-composited.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  // In hover, dark text on the dark end of the gradient.
  const onGradient = on(report.faults, '#on-gradient')
  expect(onGradient.map((f) => f.kind)).toEqual(['text-contrast'])
  expect(onGradient[0]?.ratio).toBeLessThan(1.3)
})

test('AC7: a state that shows no visible change fails', async ({ page }) => {
  await open(page, 'ac7-no-change.broken.html')
  // In focus it always fails (WCAG 2.4.7); in hover only as a house rule.
  const plain = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(on(of(plain, 'no-change'), '#nothing').map((f) => f.state)).toEqual(['focus'])
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover', 'focus'],
    rules: { hoverChange: true },
  })
  const none = on(of(report, 'no-change'), '#nothing')
  expect(none.map((f) => f.state).sort()).toEqual(['focus', 'hover'])
})

test('AC8: focus is entered from the keyboard, and its indicator is checked', async ({ page }) => {
  await open(page, 'ac8-focus.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(report.faults.filter((f) => f.selector === '#good')).toEqual([])
  const faint = on(of(report, 'focus-contrast'), '#faint')
  expect(faint[0]?.ratio).toBeCloseTo(1.09, 2)
  expect(on(of(report, 'no-change'), '#none')).toHaveLength(1)
  expect(count(report, 'light', 'focus')).toBe(3)
})

test('AC9: a transition cannot hide a state', async ({ page }) => {
  await open(page, 'ac9-transition.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  const text = on(of(report, 'text-contrast'), '#slow')
  expect(text[0]?.ratio).toBeCloseTo(2.81, 2)
})

test('AC10: every theme is checked, and faults name their theme', async ({ page }) => {
  await open(page, 'ac10-themes.broken.html')
  const report = await checkStates(page, { themes: ['light', 'dark'], states: ['hover'] })
  const text = of(report, 'text-contrast')
  expect(text.map((f) => f.theme)).toEqual(['dark'])
  expect(text[0]?.ratio).toBeCloseTo(2.36, 2)
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(count(report, 'dark', 'hover')).toBe(1)
})

test('AC10: a custom theme is applied and named', async ({ page }) => {
  await open(page, 'ac10-themes.broken.html')
  const high = {
    name: 'high',
    apply: async (p: typeof page) => {
      await p.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'high')
      })
    },
  }
  const report = await checkStates(page, { themes: [high], states: ['hover'] })
  expect(of(report, 'text-contrast').map((f) => f.theme)).toEqual(['high'])
})

test('AC11: house rules are off by default', async ({ page }) => {
  await open(page, 'ac11-house-rules.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC11: house rules report a repaint and a missing underline when on', async ({ page }) => {
  await open(page, 'ac11-house-rules.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { noRepaint: true, hoverUnderline: true },
  })
  expect(on(of(report, 'repaint'), '#darkens')).toHaveLength(1)
  expect(on(of(report, 'no-underline'), '#darkens')).toHaveLength(1)
})

test('AC12: repeated faults are grouped, with a count (the 84 case)', async ({ page }) => {
  await open(page, 'ac12-grouped.broken.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { hoverUnderline: true },
  })
  expect(of(report, 'no-underline')).toHaveLength(84)
  const groups = report.groups.filter((g) => g.kind === 'no-underline')
  expect(groups).toHaveLength(1)
  expect(groups[0]?.selector).toBe('.nav-cta')
  expect(groups[0]?.count).toBe(84)
})

test('AC13: a page with good states passes', async ({ page }) => {
  await open(page, 'ac13-good.html')
  const report = await checkStates(page, {
    themes: ['light', 'dark'],
    states: ['hover', 'focus'],
    rules: { noRepaint: true, hoverUnderline: true },
  })
  expect(report.faults).toEqual([])
  for (const theme of ['light', 'dark'])
    for (const state of ['hover', 'focus']) expect(count(report, theme, state)).toBe(4)
})

test('AC14: it leaves the page as it found it', async ({ page }) => {
  await open(page, 'ac13-good.html')
  const before = await page.content()
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'focus')).toBe(4)
  expect(await page.content()).toBe(before)
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  expect(
    await page
      .locator(':hover')
      .evaluateAll((n) => n.filter((e) => e.matches('a, button, input, summary')).length),
  ).toBe(0)
})

test('AC16: a change inside the control counts as a change, and as an underline', async ({
  page,
}) => {
  await open(page, 'ac16-change-inside.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { hoverUnderline: true },
  })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC17: a skip link is not hovered while off screen, and its focus is checked', async ({
  page,
}) => {
  await open(page, 'ac17-skip-link.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(count(report, 'light', 'focus')).toBe(2)
  // Not refused as moved, though it moves into view on focus; the browser's own
  // focus ring is its change.
  expect(on(report.faults, '#skip')).toEqual([])
})

test('AC18: a hover that lifts the control is still compared with itself', async ({ page }) => {
  await open(page, 'ac18-lift.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC19: smooth scrolling cannot hide a control below the fold', async ({ page }) => {
  await open(page, 'ac19-below-the-fold.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC20: hidden panels are skipped, a tick box has no text, and opacity is composited', async ({
  page,
}) => {
  await open(page, 'ac20-not-shown.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#tick').filter((f) => f.kind === 'text-contrast')).toEqual([])
  const faded = on(of(report, 'text-contrast'), '#faded')
  expect(faded[0]?.ratio).toBeCloseTo(3.29, 2)
})

test('AC21: a wrapper that changes on hover is a visible change', async ({ page }) => {
  await open(page, 'ac21-wrapper-changes.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(of(report, 'no-change')).toEqual([])
})

test('AC22: focus passing through the body does not end the Tab pass', async ({ page }) => {
  await open(page, 'ac22-focus-moved-first.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(3)
  expect(of(report, 'not-checked')).toEqual([])
})

test('AC23: every hover pass runs before the Tab pass can set off validation', async ({ page }) => {
  await open(page, 'ac23-blur-validation.html')
  const report = await checkStates(page, {
    themes: ['light', 'dark'],
    states: ['focus', 'hover'],
  })
  expect(count(report, 'dark', 'hover')).toBe(1)
  expect(on(report.faults, '#name').filter((f) => f.state === 'hover')).toEqual([])
})

test('AC24: a focus indicator made of rings is judged as a whole', async ({ page }) => {
  await open(page, 'ac24-ring-focus.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(5)
  for (const id of ['#ring', '#field', '#marked', '#bordered']) {
    expect(on(report.faults, id).map((f) => f.kind)).toEqual([])
  }
  expect(on(of(report, 'focus-contrast'), '#faint')).toHaveLength(1)
})

test('AC25: text only a screen reader reads is not judged for contrast', async ({ page }) => {
  await open(page, 'ac25-hidden-text.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#icon')).toEqual([])
  expect(on(report.faults, '#indented')).toEqual([])
  expect(on(of(report, 'text-contrast'), '#pale')).toHaveLength(1)
})

test('AC26: a link that wraps onto two lines is hovered', async ({ page }) => {
  await open(page, 'ac26-wrapped-link.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC27: a thicker underline is a visible change', async ({ page }) => {
  await open(page, 'ac27-thicker-underline.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { hoverChange: true },
  })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(on(of(report, 'no-change'), '#thicker')).toEqual([])
  expect(on(of(report, 'no-change'), '#still')).toHaveLength(1)
})

test('AC28: a control that grows a border on hover is compared with itself', async ({ page }) => {
  await open(page, 'ac28-growing-border.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC29: a skip link hidden until focus is judged by its appearing', async ({ page }) => {
  await open(page, 'ac29-skip-appears.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(5)
  expect(on(report.faults, '#skip')).toEqual([])
  // A clip that hides nothing, and a hidden button whose focus shows on a
  // stand-in beside it, are not "hidden".
  expect(on(report.faults, '#clip-shown')).toEqual([])
  expect(on(report.faults, '#stand-in')).toEqual([])
  expect(on(of(report, 'no-change'), '#plain')).toHaveLength(1)
  // One that takes focus and never shows gives a keyboard user nothing to see.
  expect(on(report.faults, '#never').map((f) => f.kind)).toEqual(['no-change'])
  expect(on(report.faults, '#never')[0]?.detail).toMatch(/stays hidden/)
})

test('AC30: the colour of the text that shows is judged', async ({ page }) => {
  await open(page, 'ac30-text-colour.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(on(report.faults, '#bright')).toEqual([])
  expect(on(of(report, 'text-contrast'), '#dim')).toHaveLength(1)
})

test('AC31: text on a fill of its own is judged on that fill', async ({ page }) => {
  await open(page, 'ac31-inner-fill.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#swept').map((f) => f.kind)).toEqual(['text-contrast'])
  expect(on(report.faults, '#filled')).toEqual([])
  expect(on(of(report, 'text-contrast'), '#murky')).toHaveLength(1)
})

test('AC32: an underline drawn with a gradient is a decoration, not a fill', async ({ page }) => {
  await open(page, 'ac32-gradient-underline.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    rules: { hoverChange: true },
  })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#grows')).toEqual([])
  expect(on(report.faults, '#fixed').map((f) => f.kind)).toEqual(['no-change'])
  expect(on(report.faults, '#washed').map((f) => f.kind)).toEqual(['text-contrast'])
})

for (const name of ['ac33-modal-dialog.html', 'ac33-aria-modal.html']) {
  test(`AC33: with a modal dialog open, only its controls are checked (${name})`, async ({
    page,
  }) => {
    await open(page, name)
    const inside = name === 'ac33-modal-dialog.html' ? 3 : 2
    const report = await checkStates(page, { themes: ['light'] })
    expect(count(report, 'light', 'hover')).toBe(inside)
    expect(count(report, 'light', 'focus')).toBe(inside)
    expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
      ['focus-contrast', '#faint', 'focus'],
    ])
  })
}

test('AC34: controls in open popovers, menus and details are checked, inert ones are not', async ({
  page,
}) => {
  await open(page, 'ac34-open-panels.html')
  const report = await checkStates(page, { themes: ['light'] })
  expect(count(report, 'light', 'hover')).toBe(6)
  expect(count(report, 'light', 'focus')).toBe(6)
  expect(report.faults).toEqual([])
})

test('AC35: fields and the current page need no hover style, but buttons and focus do', async ({
  page,
}) => {
  await open(page, 'ac35-quiet-hover.html')
  const report = await checkStates(page, { themes: ['light'], rules: { hoverChange: true } })
  expect(count(report, 'light', 'hover')).toBe(7)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['no-change', '#other', 'hover'],
    ['no-change', '#still', 'hover'],
    ['no-change', '#bare', 'focus'],
  ])
})

test('AC36: an icon drawn as a background does not stop a control being checked', async ({
  page,
}) => {
  await open(page, 'ac36-icons.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#pick').map((f) => f.kind)).toEqual(['text-contrast'])
  expect(on(report.faults, '#close')).toEqual([])
  // White on mid grey: exactly what the arithmetic gives for those two colours.
  expect(on(report.faults, '#photo').map((f) => [f.kind, f.ratio])).toEqual([
    ['text-contrast', 3.95],
  ])
})

test("AC37: the browser's own focus ring passes on a dark background", async ({ page }) => {
  await open(page, 'ac37-browser-ring.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(1)
  expect(report.faults).toEqual([])
})

test('AC38: in a radio group only the button Tab stops on is checked in focus', async ({
  page,
}) => {
  await open(page, 'ac38-radio-group.html')
  const report = await checkStates(page, { themes: ['light'] })
  expect(count(report, 'light', 'hover')).toBe(6)
  expect(count(report, 'light', 'focus')).toBe(3)
  expect(report.faults).toEqual([])
})

test('AC39: a tick box drawn on its label is judged by what the label shows', async ({ page }) => {
  await open(page, 'ac39-drawn-on-label.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(5)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['focus-contrast', '#faint'],
    ['no-change', '#none'],
    ['no-change', '#undrawn'],
  ])
})

test('AC40: controls inside open shadow roots are found and judged in place', async ({ page }) => {
  await open(page, 'ac40-shadow-dom.html')
  const report = await checkStates(page, { themes: ['light'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(count(report, 'light', 'focus')).toBe(2)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state]).sort()).toEqual([
    ['focus-contrast', '#inner', 'focus'],
    ['text-contrast', '#slotted', 'focus'],
    ['text-contrast', '#slotted', 'hover'],
  ])
})

test('AC41: a fill swept in with a one-colour gradient is judged as that colour', async ({
  page,
}) => {
  await open(page, 'ac41-swept-fill.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(on(report.faults, '#good')).toEqual([])
  expect(on(report.faults, '#lost').map((f) => [f.kind, f.ratio])).toEqual([['text-contrast', 1]])
  expect(on(report.faults, '#half').map((f) => [f.kind, f.ratio])).toEqual([['text-contrast', 1]])
})

test('AC42: the pressed state is judged without clicking anything', async ({ page }) => {
  await open(page, 'ac42-pressed.html')
  const before = page.url()
  const report = await checkStates(page, { themes: ['light'], states: ['active'] })
  expect(count(report, 'light', 'active')).toBe(4)
  expect(report.faults.map((f) => [f.kind, f.selector, f.ratio])).toEqual([
    ['text-contrast', '#pale', 1.8],
  ])
  expect(report.advice.map((f) => [f.kind, f.selector, f.ratio])).toEqual([
    ['edge-contrast', '#pale', 1.8],
  ])
  expect(page.url()).toBe(before)
  expect(await page.evaluate(() => document.body.dataset['clicked'] ?? 'no')).toBe('no')
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
})

test('AC43: a focused control hidden behind a fixed banner fails', async ({ page }) => {
  await open(page, 'ac43-obscured.broken.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(2)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([['focus-obscured', '#low']])
  expect(report.faults[0]?.detail).toMatch(/\.banner/)
})

test('AC43: with scroll padding the focused control stays in view and passes', async ({ page }) => {
  await open(page, 'ac43-obscured.fixed.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(2)
  expect(report.faults).toEqual([])
})

test('AC43: a page that scrolls smoothly is given time to bring the control into view', async ({
  page,
}) => {
  await open(page, 'ac43-smooth-scroll.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(3)
  expect(report.faults).toEqual([])
})

test('AC44: in forced colours a focus ring made of shadow alone disappears', async ({
  page,
  browserName,
}) => {
  await open(page, 'ac44-forced-colours.html')
  const report = await checkStates(page, {
    themes: ['light', 'forced-colors'],
    states: ['focus'],
  })
  expect(count(report, 'light', 'focus')).toBe(4)
  if (browserName === 'webkit') {
    // WebKit has no forced colours to check, and the gate says so.
    expect(count(report, 'forced-colors', 'focus')).toBe(0)
    expect(report.faults.map((f) => [f.kind, f.theme, f.label])).toEqual([
      ['not-checked', 'forced-colors', ''],
    ])
    expect(report.faults[0]?.detail).toMatch(/does not replace the colours/)
    return
  }
  expect(count(report, 'forced-colors', 'focus')).toBe(4)
  expect(report.faults.map((f) => [f.kind, f.selector, f.theme])).toEqual([
    ['no-change', '#shadow', 'forced-colors'],
  ])
  expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(false)
})

test('AC44: in forced colours a hover that only changes colour is not reported', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit has no forced colours; see the test above')
  await open(page, 'ac44-forced-colours.html')
  const report = await checkStates(page, { themes: ['forced-colors'], states: ['hover'] })
  expect(count(report, 'forced-colors', 'hover')).toBe(4)
  expect(report.faults).toEqual([])
})

test('AC45: over a picture or gradient, contrast is read from pixels', async ({ page }) => {
  await open(page, 'ac45-over-pictures.html')
  const report = await checkStates(page, { themes: ['light'] })
  expect(count(report, 'light', 'hover')).toBe(4)
  expect(count(report, 'light', 'focus')).toBe(4)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['focus-contrast', '#lost', 'focus'],
  ])
  // The text hidden for the capture is put back, and nothing is left behind.
  expect(await page.locator('[data-playwright-a11y-interactions-fill]').count()).toBe(0)
  expect(await page.locator('[style]').count()).toBe(0)
})

test('AC46: known faults can be set aside, and a stale allowance is reported', async ({ page }) => {
  await open(page, 'ac4-text-contrast.broken.html')
  const report = await checkStates(page, {
    themes: ['light'],
    states: ['hover'],
    allow: [
      { kind: 'text-contrast', selector: '#small', reason: 'Being redesigned' },
      { kind: 'text-contrast', selector: '#gone', reason: 'Fixed long ago' },
    ],
  })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(report.faults).toEqual([])
  expect(report.groups).toEqual([])
  expect(report.allowed.map((f) => [f.kind, f.selector])).toEqual([['text-contrast', '#small']])
  expect(report.unused.map((a) => a.selector)).toEqual(['#gone'])
})

test('AC47: assertStates throws a readable report, and returns it when all is well', async ({
  page,
}) => {
  await open(page, 'ac4-text-contrast.broken.html')
  const options = { themes: ['light' as const], states: ['hover' as const] }
  await expect(assertStates(page, options)).rejects.toThrow(
    /1 fault in 1 group[\s\S]*text-contrast · light · hover · #small[\s\S]*2\.81:1/,
  )
  // The error ends with an allow list that can be pasted in as it is.
  const message = await assertStates(page, options).then(
    () => '',
    (error: unknown) => (error instanceof Error ? error.message : ''),
  )
  const pasted = /allow: (\[[\s\S]*\])/.exec(message)?.[1] ?? '[]'
  const allow = JSON.parse(
    pasted.replace(/([{,]\s*)(\w+):/g, '$1"$2":').replace(/,(\s*[}\]])/g, '$1'),
  ) as Allowance[]
  expect(allow).toEqual([
    {
      kind: 'text-contrast',
      selector: '#small',
      theme: 'light',
      state: 'hover',
      reason: 'TODO: say why this is set aside',
    },
  ])
  const aside = await assertStates(page, { ...options, allow })
  expect(aside.allowed).toHaveLength(1)
  await open(page, 'ac13-good.html')
  const report = await assertStates(page, options)
  expect(count(report, 'light', 'hover')).toBeGreaterThan(0)
  expect(formatReport(report)).toMatch(/^playwright-a11y-interactions: no faults/)
})

test('AC48: a notice over the page is left alone unless asked', async ({ page }) => {
  await open(page, 'ac48-notices.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(report.dismissed).toEqual([])
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['focus-obscured', '#top'],
    ['focus-obscured', '#low'],
  ])
  expect(await page.locator('#cookies').isVisible()).toBe(true)
})

test('AC48: asked to, the gate closes notices first and says what it closed', async ({ page }) => {
  await open(page, 'ac48-notices.html')
  const cookies = await checkStates(page, { themes: ['light'], states: ['focus'], dismiss: true })
  // A cookie notice is recognised and refused; the newsletter box is not guessed at.
  expect(cookies.dismissed).toEqual([{ notice: '#cookies', clicked: 'Reject all' }])
  expect(await page.evaluate(() => document.body.dataset['cookies'])).toBe('reject')
  expect(cookies.faults.map((f) => [f.kind, f.selector])).toEqual([['focus-obscured', '#top']])

  await open(page, 'ac48-notices.html')
  const both = await checkStates(page, {
    themes: ['light'],
    dismiss: ['#close-offer', '#never-there'],
  })
  expect(both.dismissed).toEqual([
    { notice: '#close-offer', clicked: 'Close' },
    { notice: '#never-there', clicked: null },
    { notice: '#cookies', clicked: 'Reject all' },
  ])
  expect(count(both, 'light', 'hover')).toBe(2)
  expect(count(both, 'light', 'focus')).toBe(2)
  expect(both.faults).toEqual([])
  expect(formatReport(both)).toContain('Closed before checking: #close-offer (Close)')
})

test('AC49: a sticky header that hides focus only going backwards is caught', async ({ page }) => {
  await open(page, 'ac49-sticky-header.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(16)
  const hidden = of(report, 'focus-obscured')
  // Tabbing forwards, every link arrives at the bottom of the window, in view.
  expect(hidden.length).toBeGreaterThanOrEqual(2)
  expect(hidden.every((f) => /Shift\+Tab/.test(f.detail) && /header/.test(f.detail))).toBe(true)
  expect(report.faults.filter((f) => f.kind !== 'focus-obscured')).toEqual([])

  // With scroll padding the browser keeps each link clear of the header.
  await page.evaluate(() => {
    document.documentElement.classList.add('padded')
  })
  const padded = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(padded.faults).toEqual([])
})

test('AC50: text is judged against what is painted behind it, whatever painted it', async ({
  page,
}) => {
  await open(page, 'ac50-painted-behind.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(9)
  expect(of(report, 'not-checked')).toEqual([])
  const text = of(report, 'text-contrast')
  // The last three are fills the pointer passes through (pointer-events: none).
  expect(text.map((f) => f.selector)).toEqual([
    '#pseudo',
    '#child',
    '#sibling',
    '#caption',
    '#child-through',
    '#sibling-through',
    '#nested-through',
  ])
  // White on white, dark on dark: each measured against what is really there.
  expect(on(text, '#pseudo')[0]?.ratio).toBeLessThan(1.2)
  expect(on(text, '#child')[0]?.ratio).toBeLessThan(1.2)
  expect(on(text, '#sibling')[0]?.ratio).toBeLessThan(1.5)
  expect(on(text, '#caption')[0]?.ratio).toBeLessThan(2)
})

test('AC50: a pass-through layer is found beside a control far down a long page', async ({
  page,
}) => {
  await open(page, 'ac50-far-down.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(1)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([['text-contrast', '#far']])
})

test('AC51: every run of text in a control is judged, and the worst reported', async ({ page }) => {
  await open(page, 'ac51-text-runs.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(5)
  const text = of(report, 'text-contrast')
  expect(text.map((f) => f.selector)).toEqual(['#fades', '#over', '#hides', '#hides-over'])
  expect(on(text, '#fades')[0]?.ratio).toBeCloseTo(1.16, 2)
  expect(on(text, '#over')[0]?.ratio).toBeLessThan(1.5)
  // A run that already failed at rest does not hide one that starts failing.
  expect(on(text, '#hides')[0]?.ratio).toBeCloseTo(2.85, 2)
  expect(on(text, '#hides-over')[0]?.ratio).toBeGreaterThan(2.6)
  expect(on(text, '#hides-over')[0]?.ratio).toBeLessThan(3)
  expect(report.faults).toHaveLength(4)
})

test('AC52: a filter is reported as not checked, never passed and never "no change"', async ({
  page,
}) => {
  await open(page, 'ac52-filter.html')
  for (const hoverChange of [false, true]) {
    const report = await checkStates(page, {
      themes: ['light'],
      states: ['hover'],
      rules: { hoverChange },
    })
    // A drop shadow drawn with a filter changes no colour, and is measured as usual.
    expect(count(report, 'light', 'hover')).toBe(5)
    // The same on the span that holds the text: opacity is read from pixels,
    // a filter is not read at all.
    expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
      ['not-checked', '#filtered'],
      ['text-contrast', '#span-opacity'],
      ['not-checked', '#span-filter'],
    ])
    expect(report.faults[0]?.detail).toMatch(/filter/)
  }
})

test('AC53: focus on a control an ancestor clips away is reported as hidden', async ({ page }) => {
  await open(page, 'ac53-clipped.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(5)
  // The wrapped link and the one inside a scrolling box are in view when focused.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['focus-obscured', '#in'],
    ['focus-obscured', '#cut'],
  ])
  expect(report.faults[0]?.detail).toMatch(/\.panel/)
  expect(report.faults[1]?.detail).toMatch(/\.cut/)
})

test('AC54: the Tab pass goes all the way round before giving up', async ({ page }) => {
  await open(page, 'ac54-long-header.html')
  const narrowed = await checkStates(page, {
    themes: ['light'],
    states: ['focus'],
    include: 'main button',
  })
  expect(count(narrowed, 'light', 'focus')).toBe(2)
  expect(narrowed.faults).toEqual([])

  await open(page, 'ac54-frame.html')
  const framed = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(framed, 'light', 'focus')).toBe(1)
  expect(framed.faults).toEqual([])
})

test('AC55: colours in oklch() and display-p3 are measured', async ({ page }) => {
  await open(page, 'ac55-modern-colours.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(of(report, 'not-checked')).toEqual([])
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['text-contrast', '#oklch', 'hover'],
  ])
  expect(report.faults[0]?.ratio).toBeLessThan(1.6)
})

test('AC56: controls taken out of Tab order or pointer reach on purpose are left out', async ({
  page,
}) => {
  await open(page, 'ac56-out-of-order.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  // Hover leaves out the link with pointer-events: none; focus leaves out
  // everything with a negative tabindex.
  expect(count(report, 'light', 'hover')).toBe(6)
  expect(count(report, 'light', 'focus')).toBe(3)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['not-checked', '#div', 'focus'],
  ])
})

test('AC57: a control over a gradient below the fold is still read from pixels', async ({
  page,
}) => {
  await open(page, 'ac57-below-fold.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(2)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([['text-contrast', '#pale']])
})

test('AC58: an aria-disabled control is not judged for contrast, but must show focus', async ({
  page,
}) => {
  await open(page, 'ac58-aria-disabled.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'focus')).toBe(4)
  // One of them gets paler still on hover, and is not reported for it.
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['no-change', '#silent', 'focus'],
  ])
})

test('AC59: text not painted in its colour is measured as painted, or not at all', async ({
  page,
}) => {
  await open(page, 'ac59-filled-text.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['not-checked', '#gradient'],
    ['text-contrast', '#filled'],
  ])
  expect(report.faults[0]?.detail).toMatch(/background-clip/)
  expect(report.faults[1]?.ratio).toBeCloseTo(2.85, 2)
})

test('AC60: a hover that shifts the control with layout is followed, not refused', async ({
  page,
}) => {
  await open(page, 'ac60-shifts.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  // Compared with itself where it now sits: the one that fades is caught.
  // One that leaves the pointer behind altogether is not followed.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['text-contrast', '#sinks'],
    ['not-same-element', '#jumps'],
  ])
})

test('AC61: a link inside an inline SVG is judged by its fill', async ({ page }) => {
  await open(page, 'ac61-svg.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(of(report, 'not-same-element')).toEqual([])
  expect(report.faults.filter((f) => f.state === 'hover').map((f) => [f.kind, f.selector])).toEqual(
    [['text-contrast', '#fades']],
  )
})

test('AC62: a page with no doctype is checked like any other', async ({ page }) => {
  await open(page, 'ac62-quirks.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'active'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['text-contrast', '#fades', 'hover'],
    ['text-contrast', '#fades', 'active'],
  ])
})

test('AC71: a run of text that comes or goes in a state does not hide another that fades', async ({
  page,
}) => {
  await open(page, 'ac71-run-count.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(7)
  // Each run is matched with itself at rest by where it is in the control,
  // and a run that was not there at rest is judged as it stands.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['text-contrast', '#reveals'],
    ['text-contrast', '#reveals-over'],
    ['text-contrast', '#arrow-fails'],
    ['text-contrast', '#hides'],
    ['text-contrast', '#arrow-short'],
    ['text-contrast', '#scripted'],
  ])
  // A new run is judged as it stands, not against the worst there was, and
  // an element a script puts in does not pair each run with its neighbour.
  expect(on(report.faults, '#arrow-short')[0]?.ratio).toBeCloseTo(2.85, 2)
  expect(on(report.faults, '#scripted')[0]?.ratio).toBeCloseTo(2.85, 2)
  expect(on(report.faults, '#reveals')[0]?.ratio).toBeCloseTo(2.85, 2)
  expect(on(report.faults, '#reveals-over')[0]?.ratio).toBeLessThan(3)
  expect(on(report.faults, '#arrow-fails')[0]?.ratio).toBeCloseTo(1.61, 2)
})

test('AC65: closing notices never presses a button on anything but a cookie notice', async ({
  page,
}) => {
  await open(page, 'ac65-terms-dialog.html')
  const url = page.url()
  const report = await checkStates(page, { themes: ['light'], states: ['hover'], dismiss: true })
  // The terms dialog is left alone, and a link that would leave the page is not followed.
  expect(report.dismissed).toEqual([
    { notice: '#bar', clicked: null },
    { notice: '#cookies', clicked: 'Reject all' },
    { notice: '#charge', clicked: null },
    { notice: '#booking', clicked: null },
  ])
  expect(await page.title()).toBe('AC65: a dialog about consent that is not a cookie notice')
  expect(page.url()).toBe(url)
  expect(await page.locator('#terms').isVisible()).toBe(true)
  expect(count(report, 'light', 'hover')).toBeGreaterThan(0)
})

test('AC66: a custom theme is undone after each of its passes', async ({ page }) => {
  await open(page, 'ac66-custom-theme.html')
  const report = await checkStates(page, {
    states: ['hover', 'focus'],
    themes: [
      'light',
      {
        name: 'bad',
        apply: async (p) => {
          await p.evaluate(() => {
            document.documentElement.setAttribute('data-theme', 'bad')
          })
        },
      },
    ],
  })
  expect(report.faults.map((f) => [f.kind, f.theme, f.state])).toEqual([
    ['focus-contrast', 'bad', 'focus'],
  ])
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-theme'))).toBe(false)
})

test('AC67: a control inside a faded ancestor is read from pixels', async ({ page }) => {
  await open(page, 'ac67-faded-ancestor.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover'] })
  expect(count(report, 'light', 'hover')).toBe(2)
  // #595959 at four fifths strength on white is about 4.3:1, not the 7:1 its styles say.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([['text-contrast', '#a']])
  expect(report.faults[0]?.ratio).toBeGreaterThan(4)
  expect(report.faults[0]?.ratio).toBeLessThan(4.5)
})

test('AC68: a label that already fails at rest is reported only when a state makes it worse', async ({
  page,
}) => {
  await open(page, 'ac68-pale-at-rest.html')
  const report = await checkStates(page, { themes: ['light'], states: ['hover', 'focus'] })
  expect(count(report, 'light', 'hover')).toBe(3)
  expect(report.faults.map((f) => [f.kind, f.selector, f.state])).toEqual([
    ['text-contrast', '#paler', 'hover'],
  ])
  expect(report.faults[0]?.ratio).toBeCloseTo(1.61, 2)
  expect(report.faults[0]?.detail).toMatch(/2\.32:1 at rest/)
})

test('AC69: a focus change too faint to see fails, and a weak one is advice', async ({ page }) => {
  await open(page, 'ac69-faint-focus.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(8)
  // A strong soft glow (#halo) and a clear fill pass.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['no-change', '#fill'],
    ['no-change', '#glow'],
    ['no-change', '#step'],
    ['no-change', '#border-step'],
    ['no-change', '#over-border'],
  ])
  expect(report.faults[0]?.detail).toMatch(/1\.04:1/)
  expect(report.advice.map((f) => [f.kind, f.selector])).toEqual([['focus-contrast', '#mid']])
})

test('AC70: an allowance names controls with a CSS selector', async ({ page }) => {
  await open(page, 'ac70-allow-selector.html')
  const options = { themes: ['light' as const], states: ['hover' as const] }
  const bare = await checkStates(page, options)
  expect(bare.faults.map((f) => f.selector)).toEqual(['.tag.big', '#in-nav'])

  // `.tag` matches both links, though the gate prints neither that way.
  const both = await checkStates(page, {
    ...options,
    allow: [
      { kind: 'text-contrast', selector: '.tag', reason: 'as the README example' },
      { kind: 'text-contrast', selector: '.other', reason: 'matches nothing' },
      { kind: 'text-contrast', selector: 'not [ a selector', reason: 'not CSS' },
    ],
  })
  expect(both.faults).toEqual([])
  expect(both.allowed.map((f) => f.selector)).toEqual(['.tag.big', '#in-nav'])
  expect(both.unused.map((a) => a.selector)).toEqual(['.other', 'not [ a selector'])

  // A narrower selector sets aside only what it matches; the printed one still works.
  const one = await checkStates(page, {
    ...options,
    allow: [{ kind: 'text-contrast', selector: 'nav .tag', reason: 'the nav is being rebuilt' }],
  })
  expect(one.faults.map((f) => f.selector)).toEqual(['.tag.big'])
  const printed = await checkStates(page, {
    ...options,
    allow: [{ kind: 'text-contrast', selector: '.tag.big', reason: 'as printed' }],
  })
  expect(printed.faults.map((f) => f.selector)).toEqual(['#in-nav'])
})

test('AC72: a tick box whose focus ring is drawn inside its label is judged by that ring', async ({
  page,
}) => {
  await open(page, 'ac72-ring-inside-label.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(4)
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([
    ['no-change', '#none'],
    ['focus-contrast', '#faint'],
    ['no-change', '#always'],
  ])
})

test('AC73: two focus layers that stand out only from each other pass', async ({ page }) => {
  await open(page, 'ac73-layers-against-each-other.html')
  const report = await checkStates(page, { themes: ['light'], states: ['focus'] })
  expect(count(report, 'light', 'focus')).toBe(2)
  // #555555 is 2.86:1 on #a0a0a0 and white is 2.61:1, but the two are 7.46:1
  // against each other, which is what a person sees.
  expect(report.faults.map((f) => [f.kind, f.selector])).toEqual([['focus-contrast', '#alone']])
  expect(on(report.faults, '#alone')[0]?.ratio).toBeCloseTo(2.86, 1)
})

test("AC15: the README's first example fails with the output the README shows", async ({
  page,
}) => {
  const readme = readFileSync(join(import.meta.dirname, '..', '..', 'README.md'), 'utf8')
  const css = /Given a page with this button:\n\n```css\n([\s\S]*?)```/.exec(readme)?.[1]
  const shown = /the test fails, and says why:\n\n```text\nError: ([\s\S]*?)\n```/.exec(readme)?.[1]
  expect(css).toBeDefined()
  expect(shown).toBeDefined()
  await page.setContent(
    `<!doctype html><style>${css ?? ''}</style><button class="button">Save</button>`,
  )
  const error = await assertStates(page, { themes: ['light', 'dark'] }).then(
    () => null,
    (e: unknown) => (e instanceof Error ? e.message : String(e)),
  )
  expect(error?.replace(page.url(), 'http://localhost:3000/')).toBe(shown)
})
