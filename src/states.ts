/**
 * Putting controls into states with a real pointer and keyboard (ADR 0001),
 * and measuring them at rest and in each state.
 */
import type { Page } from '@playwright/test'
import { judge, sameBox, type Context } from './judge.js'
import {
  STAMP,
  aimInPage,
  swallowClicksInPage,
  measureInPage,
  settleInPage,
  type Found,
  type Measurement,
  type Outline,
} from './measure.js'
import type { Fault } from './index.js'
import { sample } from './pixels.js'
import { matched } from './report.js'

const SETTLE_MS = 3000

const settle = (page: Page): Promise<void> => page.evaluate(settleInPage, SETTLE_MS)
// What styles cannot tell (a picture or gradient behind the control) is read
// from pixels (ADR 0005).
const measure = async (page: Page, value: string): Promise<Measurement | null> =>
  sample(page, value, ring(page, await page.evaluate(measureInPage, { stamp: STAMP, value })))

// `outline-style: auto` is the browser's own focus ring, and its computed
// colour is not what Firefox and WebKit paint: Firefox draws its accent blue
// with a white ring outside it, WebKit one blue ring. These are the colours
// their Linux builds paint; Chromium's is handled where it is judged.
const AUTO_RING: Record<string, { color: string; outer?: string; native: true }> = {
  firefox: { color: 'rgb(0, 96, 223)', outer: 'rgb(255, 255, 255)', native: true },
  webkit: { color: 'rgb(45, 110, 187)', native: true },
}
const ring = (page: Page, m: Measurement | null): Measurement | null => {
  const painted = AUTO_RING[page.context().browser()?.browserType().name() ?? '']
  if (m === null || painted === undefined) return m
  const fix = (o: Outline): Outline => (o.style === 'auto' ? { ...o, ...painted } : o)
  return {
    ...m,
    outline: fix(m.outline),
    proxies: m.proxies.map((p) => ({ ...p, outline: fix(p.outline) })),
  }
}

/** Notes which `allow` selectors the control a fault is about matches. */
const mark = (control: Found, faults: Fault[]): Fault[] => {
  for (const f of faults) matched.set(f, control.matches)
  return faults
}

const centreOf = (m: Measurement): { x: number; y: number } => ({
  x: m.box.x + m.box.width / 2,
  y: m.box.y + m.box.height / 2,
})

/** A point over no control, for resting the pointer between hovers. */
export async function rest(page: Page, include: string): Promise<void> {
  const away = await page.evaluate(
    (args) => {
      const w = document.documentElement.clientWidth
      const h = document.documentElement.clientHeight
      const points = [
        { x: 1, y: 1 },
        { x: w - 2, y: 1 },
        { x: 1, y: h - 2 },
        { x: w - 2, y: h - 2 },
      ]
      return (
        points.find((p) => !document.elementFromPoint(p.x, p.y)?.closest(args.include)) ?? {
          x: 1,
          y: 1,
        }
      )
    },
    { include },
  )
  await page.mouse.move(away.x, away.y)
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
}

/** What the judge needs to know about a control besides its measurements. */
const about = (control: Found): Pick<Context, 'selector' | 'label' | 'field' | 'inactive'> => ({
  selector: control.selector,
  label: control.label,
  field: control.field,
  inactive: control.inactive,
})

type Aim = NonNullable<Awaited<ReturnType<typeof aimInPage>>>

/**
 * Brings the pointer near a control and measures it at rest, ready to hover
 * or press it. `skip` when it is out of the pointer's reach on purpose
 * (`pointer-events: none`) or off screen; a measurement of null, with the
 * fault to report, when it cannot be found again.
 */
async function approach(
  page: Page,
  control: Found,
  include: string,
  where: Context,
): Promise<'skip' | { before: null; faults: Fault[] } | { before: Measurement; aim: Aim }> {
  if (!control.pointer) return 'skip'
  const aim = await page.evaluate(aimInPage, { stamp: STAMP, value: control.stamp, include })
  const lost = (): { before: null; faults: Fault[] } => ({
    before: null,
    faults: mark(control, judge(placeholder, null, where)),
  })
  if (aim === null) return lost()
  if (!aim.onScreen) return 'skip'
  await page.mouse.move(aim.away.x, aim.away.y)
  await settle(page)
  const before = await measure(page, control.stamp)
  return before === null ? lost() : { before, aim }
}

/** Hovers each control in turn with the real pointer and judges it. */
export async function checkHover(
  page: Page,
  found: Found[],
  include: string,
  ctx: Omit<Context, 'selector' | 'label' | 'state'>,
): Promise<{ faults: Fault[]; count: number }> {
  const faults: Fault[] = []
  let count = 0
  for (const control of found) {
    const where = { ...ctx, ...about(control), state: 'hover' as const }
    const start = await approach(page, control, include, where)
    if (start === 'skip') continue
    count += 1
    if (start.before === null) {
      faults.push(...start.faults)
      continue
    }
    const { aim, before } = start
    await page.mouse.move(aim.centre.x, aim.centre.y)
    await settle(page)
    let after = await measure(page, control.stamp)
    let followed = false
    if (after !== null && !sameBox(before, after)) {
      // The hover moved it (a lift done with `top` or a margin). Follow it:
      // if it is under the pointer where it now sits and stays there, it is
      // the same control, hovered. If it has gone again, it is not compared.
      const again = await page.evaluate(aimInPage, { stamp: STAMP, value: control.stamp, include })
      if (again?.reached === true) {
        await page.mouse.move(again.centre.x, again.centre.y)
        await settle(page)
        const there = await measure(page, control.stamp)
        // Followed only while the point first aimed at is still inside it
        // (a lift of a few pixels); one that leaves the pointer behind
        // altogether would flicker for a visitor, and is not compared.
        const near =
          Math.abs(centreOf(after).x - centreOf(before).x) < after.box.width / 2 &&
          Math.abs(centreOf(after).y - centreOf(before).y) < after.box.height / 2
        if (near && there !== null && there.hovered && sameBox(after, there)) {
          after = there
          followed = true
        }
      }
    }
    // Nothing covered it, the pointer went to it, and it is not hovered: it
    // left the pointer as it took the hover, then fell back. Some engines
    // show it mid-jump and some back at rest; either way it is not compared.
    if (after !== null && aim.reached && !after.hovered && !followed) after = null
    faults.push(...mark(control, judge(before, after, { ...where, followed })))
    await page.mouse.move(aim.away.x, aim.away.y)
  }
  return { faults, count }
}

/**
 * Presses each control with the real pointer and judges it while the button
 * is down. The click that releasing would cause is swallowed before the page
 * sees it, so nothing is followed, submitted or toggled.
 */
export async function checkActive(
  page: Page,
  found: Found[],
  include: string,
  ctx: Omit<Context, 'selector' | 'label' | 'state'>,
): Promise<{ faults: Fault[]; count: number }> {
  const faults: Fault[] = []
  let count = 0
  for (const control of found) {
    const where = { ...ctx, ...about(control), state: 'active' as const }
    const start = await approach(page, control, include, where)
    if (start === 'skip') continue
    count += 1
    if (start.before === null) {
      faults.push(...start.faults)
      continue
    }
    const { aim, before } = start
    await page.mouse.move(aim.centre.x, aim.centre.y)
    await page.evaluate(swallowClicksInPage, true)
    try {
      await page.mouse.down()
      await settle(page)
      const after = await measure(page, control.stamp)
      faults.push(...mark(control, judge(before, after, where)))
    } finally {
      await page.mouse.up()
      await page.evaluate(swallowClicksInPage, false)
    }
    await page.mouse.move(aim.away.x, aim.away.y)
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      getSelection()?.removeAllRanges()
    })
  }
  return { faults, count }
}

/**
 * Tabs through the page from the top, judging each control as it receives
 * focus, so `:focus-visible` applies as it would for a keyboard user.
 */
export async function checkFocus(
  page: Page,
  found: Found[],
  ctx: Omit<Context, 'selector' | 'label' | 'state'>,
): Promise<{ faults: Fault[]; count: number }> {
  // Each control is brought into view for its rest measurement: what is
  // painted behind it can only be read from pixels that are in the window.
  const before = new Map<string, Measurement | null>()
  for (const control of found) {
    await page.evaluate(
      (args) => {
        const find = (root: Document | ShadowRoot): Element | null => {
          const direct = root.querySelector(`[${args.stamp}="${args.value}"]`)
          if (direct) return direct
          for (const host of Array.from(root.querySelectorAll('*'))) {
            const inner = host.shadowRoot ? find(host.shadowRoot) : null
            if (inner) return inner
          }
          return null
        }
        find(document)?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      },
      { stamp: STAMP, value: control.stamp },
    )
    before.set(control.stamp, await measure(page, control.stamp))
  }
  await page.evaluate(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  })

  // Start the Tab order at the top of the page: focus a temporary marker at
  // the start of the body, Tab once, then remove it.
  const place = (end: boolean): Promise<void> =>
    page.evaluate((atEnd) => {
      const marker = document.createElement('span')
      marker.tabIndex = -1
      marker.setAttribute('data-playwright-a11y-interactions-start', '')
      marker.style.position = 'fixed'
      // Inside an open modal dialog, the rest of the page cannot take focus.
      const modals = Array.from(
        document.querySelectorAll<HTMLElement>('dialog:modal, [aria-modal="true"]'),
      ).filter((m) => m.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
      const within = modals[modals.length - 1] ?? document.body
      if (atEnd) within.append(marker)
      else within.prepend(marker)
      marker.focus({ preventScroll: true })
    }, end)
  const toTop = (): Promise<void> => place(false)
  const unmark = (): Promise<void> =>
    page.evaluate(() =>
      document.querySelector('[data-playwright-a11y-interactions-start]')?.remove(),
    )
  // Removes the marker and says where focus is: the control's stamp if it is
  // one, a number that is the same each time for the same element, and
  // whether it is a frame (whose own stops cannot be told apart from here).
  const focused = (): Promise<{ stamp: string | null; key: number; frame: boolean }> =>
    page.evaluate((name) => {
      document.querySelector('[data-playwright-a11y-interactions-start]')?.remove()
      let active = document.activeElement
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
      const holder = window as unknown as {
        __a11yInteractionsStops?: { seen: WeakMap<Element, number>; next: number }
      }
      const stops = (holder.__a11yInteractionsStops ??= { seen: new WeakMap(), next: 1 })
      let key = 0
      if (active && active !== document.body && active !== document.documentElement) {
        key = stops.seen.get(active) ?? stops.next++
        stops.seen.set(active, key)
      }
      return {
        stamp: active?.getAttribute(name) ?? null,
        key,
        frame: active !== null && ['IFRAME', 'FRAME', 'OBJECT', 'EMBED'].includes(active.tagName),
      }
    }, STAMP)

  /**
   * Presses `key` until every control has had focus or a whole lap of the
   * page brings nothing new, calling `visit` on each control the first time
   * it has focus. A lap ends when focus comes back to a stop it has already
   * been on; stops that are not controls (links outside `include`, the
   * inside of a frame) are passed over however many there are.
   */
  const walk = async (
    key: 'Tab' | 'Shift+Tab',
    start: () => Promise<void>,
    seen: Set<string>,
    visit: (stamp: string) => Promise<void>,
  ): Promise<void> => {
    await start()
    let lap = new Set<number>()
    let fresh = false
    let last = -1
    let inFrame = 0
    let laps = 0
    for (let i = 0; i < 5000 && seen.size < found.length; i++) {
      await page.keyboard.press(key)
      const at = await focused()
      // Inside a frame, focus in this document stays on the frame while Tab
      // moves through what the frame holds.
      if (at.frame && at.key === last && inFrame < 500) {
        inFrame += 1
        continue
      }
      inFrame = 0
      // Firefox does not wrap from the last stop back to the first: Tab
      // stays where it was. That, or a stop seen before, ends the lap.
      const stuck = at.key === last
      if (stuck || lap.has(at.key)) {
        laps += 1
        if (!fresh || laps > 3) break
        lap = new Set()
        fresh = false
        last = -1
        if (stuck) await start()
        continue
      }
      lap.add(at.key)
      last = at.key
      if (at.stamp === null || seen.has(at.stamp)) continue
      seen.add(at.stamp)
      fresh = true
      await settle(page)
      await visit(at.stamp)
    }
    await unmark()
  }

  // Focus can pass through the body (the end of the page, or a script that
  // moves focus first), so reaching it is not the end.
  const reached = new Map<string, Measurement | null>()
  await walk('Tab', toTop, new Set(), async (stamp) => {
    reached.set(stamp, await measure(page, stamp))
  })

  // Then backwards from the end. Tabbing forwards brings each control in at
  // the bottom of the window, clear of a sticky header; Shift+Tab brings it
  // in at the top, under one (WCAG 2.4.11). Only what hides it is read.
  const hiddenBackwards = new Map<string, string | null>()
  const toEnd = async (): Promise<void> => {
    await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    })
    await place(true)
  }
  await walk('Shift+Tab', toEnd, new Set(), async (stamp) => {
    const m = await page.evaluate(measureInPage, { stamp: STAMP, value: stamp })
    hiddenBackwards.set(stamp, m?.hiddenBy ?? null)
  })
  await page.evaluate(() => {
    delete (window as unknown as { __a11yInteractionsStops?: unknown }).__a11yInteractionsStops
  })

  const faults: Fault[] = []
  for (const control of found) {
    const where = {
      ...ctx,
      state: 'focus' as const,
      selector: control.selector,
      label: control.label,
      field: control.field,
      inactive: control.inactive,
    }
    const rest = before.get(control.stamp) ?? null
    if (rest === null) {
      faults.push(...mark(control, judge(placeholder, null, where)))
      continue
    }
    if (!reached.has(control.stamp)) {
      faults.push(...mark(control, judge(rest, { ...rest, focused: false }, where)))
      continue
    }
    const forwards = reached.get(control.stamp) ?? null
    faults.push(...mark(control, judge(rest, forwards, where)))
    const behind = hiddenBackwards.get(control.stamp) ?? null
    if (forwards !== null && forwards.hiddenBy === null && behind !== null) {
      faults.push(
        ...mark(control, [
          {
            kind: 'focus-obscured',
            theme: ctx.theme,
            state: 'focus',
            selector: control.selector,
            label: control.label,
            detail: `When it takes focus going backwards (Shift+Tab) the control is entirely hidden behind ${behind}.`,
          },
        ]),
      )
    }
  }
  return { faults, count: found.length }
}

/** Stands in for a rest measurement that could not be taken; judge never reads it. */
const placeholder: Measurement = {
  box: { x: 0, y: 0, width: 0, height: 0 },
  hasText: false,
  color: 'transparent',
  fontSize: 0,
  fontWeight: 400,
  underline: false,
  decoration: '',
  background: 'transparent',
  under: [],
  behind: [],
  blocked: null,
  unread: null,
  runs: [],
  sampled: false,
  pixels: null,
  border: [],
  outline: { width: 0, style: 'none', color: 'transparent', offset: 0 },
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
