/**
 * Judging one control in one state against its rest measurement. Pure: takes
 * two measurements, returns faults. Thresholds are WCAG 2.2's.
 */
import { composite, contrast, parseColour, type Rgba } from './contrast.js'
import type { Measurement, Side } from './measure.js'
import type { Fault, State } from './index.js'

export interface Context {
  theme: string
  state: State
  selector: string
  label: string
  rules: { noRepaint: boolean; hoverUnderline: boolean; hoverChange: boolean }
  /** A text field, select or the like: its edge is what shows where it is. */
  field?: boolean
  /** Marked `aria-disabled`: WCAG excepts inactive controls from its contrast minimums. */
  inactive?: boolean
  /** The pointer followed the control to where its hover moved it, and it stayed there. */
  followed?: boolean
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }
const TEXT = 4.5
const LARGE_TEXT = 3
const NON_TEXT = 3
const BROWSER_RING = 'rgb(16,16,16)'

const hex = (c: Rgba): string =>
  '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const two = (n: number): number => Math.round(n * 100) / 100

/** The opaque colour behind the control (its parent's background, composited). */
const behind = (m: Measurement): Rgba => composite(m.behind.map(parseColour), WHITE)

/**
 * A colour as painted: drawn over `under`, then the control's own opacity
 * applied, so it shows through to what is behind the control.
 */
function painted(m: Measurement, colour: Rgba, under: Rgba): Rgba {
  const solid = composite([colour], under)
  const opacity = Number(m.opacity)
  if (!(opacity < 1)) return solid
  return composite([{ ...solid, a: Math.max(0, opacity) }], behind(m))
}

/** The opaque colour behind the control's text: its own fill over what is behind it. */
const fill = (m: Measurement): Rgba => painted(m, parseColour(m.background), behind(m))
/** The fills under the control's text: any of its own, then the control's. */
const fills = (m: Measurement): Rgba[] => [...m.under, m.background].map(parseColour)
/** The opaque colour right behind the text. */
const textFill = (m: Measurement): Rgba => painted(m, composite(fills(m), behind(m)), behind(m))
/** The text colour as painted on its fill. */
const ink = (m: Measurement): Rgba =>
  painted(m, composite([parseColour(m.color)], composite(fills(m), behind(m))), behind(m))

const visibleSide = (s: Side): boolean =>
  s.width > 0 && s.style !== 'none' && s.style !== 'hidden' && parseColour(s.color).a > 0

const outlineShown = (m: Measurement): boolean =>
  m.outline.width > 0 &&
  m.outline.style !== 'none' &&
  m.outline.style !== 'hidden' &&
  parseColour(m.outline.color).a > 0

/**
 * The solid rings a box-shadow draws: no blur, and a spread or an offset, so
 * a person sees a hard edge. A soft shadow is not an indicator on its own.
 */
export function rings(shadow: string): { colour: Rgba; inset: boolean }[] {
  if (shadow === 'none' || shadow.trim() === '') return []
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < shadow.length; i++) {
    const c = shadow[i]
    if (c === '(') depth += 1
    else if (c === ')') depth -= 1
    else if (c === ',' && depth === 0) {
      parts.push(shadow.slice(start, i))
      start = i + 1
    }
  }
  parts.push(shadow.slice(start))
  const found: { colour: Rgba; inset: boolean }[] = []
  for (const part of parts) {
    const colour = /(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{6,8})/i.exec(part)?.[1]
    if (colour === undefined) continue
    const rest = part.replace(colour, ' ')
    const lengths = (rest.match(/-?[\d.]+px/g) ?? []).map((n) => parseFloat(n))
    const [x = 0, y = 0, blur = 0, spread = 0] = lengths
    const parsed = parseColour(colour)
    if (blur === 0 && (spread !== 0 || x !== 0 || y !== 0) && parsed.a > 0) {
      found.push({ colour: parsed, inset: /\binset\b/.test(rest) })
    }
  }
  return found
}

/**
 * How well the focus indicator stands out: the best contrast between any of
 * its layers (the outline, any solid box-shadow rings, and a border that
 * changed from `rest`) and what each one touches, so a dark outline inside a
 * light ring counts on any background. Null when there is none of these.
 */
/** Whether this outline is the browser's own focus ring, not one the page styled. */
const ownRing = (o: Measurement['outline']): boolean =>
  o.style === 'auto' && (o.native === true || isBrowserRing(o.color))
const isBrowserRing = (colour: string): boolean => colour.replace(/\s/g, '') === BROWSER_RING

export function indicator(
  m: Measurement,
  rest?: Measurement,
): { ratio: number; layer: Rgba; against: Rgba; own: boolean } | null {
  const back = behind(m)
  const inside = fill(m)
  const layers: { colour: Rgba; next: Rgba[] }[] = []
  const shown = (o: Measurement['outline']): boolean =>
    o.width > 0 && o.style !== 'none' && o.style !== 'hidden' && parseColour(o.color).a > 0
  const addOutline = (o: Measurement['outline'], next: Rgba[]): void => {
    if (!shown(o)) return
    layers.push({ colour: composite([parseColour(o.color)], back), next })
    // Chromium draws its default ring (`outline: auto` in its own dark
    // colour) with a white ring outside it, so it shows on any background.
    if (o.style === 'auto' && isBrowserRing(o.color)) layers.push({ colour: WHITE, next })
    // Firefox's own ring has a second colour outside it too (see states.ts).
    if (o.outer !== undefined) layers.push({ colour: parseColour(o.outer), next })
  }
  addOutline(m.outline, [m.outline.offset >= 0 ? back : inside])
  const ringOnly = ownRing(m.outline) ? layers.length : -1
  for (const ring of rings(m.boxShadow)) {
    layers.push({
      colour: composite([ring.colour], ring.inset ? inside : back),
      next: ring.inset ? [inside] : [back, inside],
    })
  }
  for (const [i, side] of m.border.entries()) {
    const was = rest?.border[i]
    if (rest === undefined || !visibleSide(side) || side.color === was?.color) continue
    // A border that changed by a shade nobody could tell apart is not an
    // indicator, however well it stands out from the page.
    const now = painted(m, parseColour(side.color), back)
    if (was !== undefined && visibleSide(was)) {
      const old = painted(rest, parseColour(was.color), back)
      if (Math.max(contrast(now, old), contrast(old, now)) < FAINT) continue
    }
    layers.push({ colour: now, next: [back, inside] })
  }
  // A hidden tick box or radio button shows its focus on its label.
  // Only what changed counts: an outline the stand-in always has is not a
  // sign of focus.
  for (const [p, proxy] of m.proxies.entries()) {
    const before = rest?.proxies[p]
    if (before === undefined || JSON.stringify(before.outline) !== JSON.stringify(proxy.outline)) {
      addOutline(proxy.outline, [back, inside])
    }
    if (before?.boxShadow === proxy.boxShadow) continue
    for (const ring of rings(proxy.boxShadow)) {
      layers.push({ colour: composite([ring.colour], back), next: [back, inside] })
    }
    for (const [i, side] of proxy.border.entries()) {
      const was = rest?.proxies[p]?.border[i]
      if (was === undefined || !visibleSide(side)) continue
      if (side.color === was.color && side.width === was.width) continue
      layers.push({ colour: composite([parseColour(side.color)], back), next: [back, inside] })
    }
  }
  if (layers.length === 0) return null
  // Nothing but the browser's own ring: the page added no indicator of its own.
  const own = ringOnly === layers.length
  let best: { ratio: number; layer: Rgba; against: Rgba; own: boolean } | null = null
  for (const [i, layer] of layers.entries()) {
    const others = layers.filter((_, j) => j !== i).map((l) => l.colour)
    for (const against of [...layer.next, ...others]) {
      const ratio = contrast(layer.colour, against)
      if (best === null || ratio > best.ratio) best = { ratio, layer: layer.colour, against, own }
    }
  }
  return best
}

const isLarge = (m: { fontSize: number; fontWeight: number }): boolean =>
  m.fontSize >= 24 || (m.fontSize >= 18.66 && m.fontWeight >= 700)

/**
 * The control's best boundary against what is behind it: its border or its
 * fill, whichever stands out more. Null when it has neither.
 */
export function edge(m: Measurement): number | null {
  const back = behind(m)
  const ratios: number[] = []
  for (const side of m.border) {
    if (visibleSide(side)) ratios.push(contrast(painted(m, parseColour(side.color), back), back))
  }
  if (parseColour(m.background).a > 0) ratios.push(contrast(fill(m), back))
  return ratios.length === 0 ? null : Math.max(...ratios)
}

/** Everything a person could see change, as one comparable string. */
function look(m: Measurement): string {
  const outline = outlineShown(m)
    ? `${String(m.outline.width)} ${m.outline.style} ${m.outline.color} ${String(m.outline.offset)}`
    : 'none'
  const border = m.border
    .map((s) => (visibleSide(s) ? `${String(s.width)} ${s.style} ${s.color}` : 'none'))
    .join('|')
  return [
    `${String(m.box.width)}x${String(m.box.height)}`,
    m.color,
    // A fill read from pixels shifts with whatever else was captured.
    m.sampled ? '' : m.background,
    border,
    outline,
    String(m.underline),
    m.underline ? m.decoration : '',
    m.boxShadow,
    m.transform,
    m.opacity,
    m.inner,
  ].join(';')
}

/** One run of a label as it reads: its contrast, what it needs, and the two colours. */
interface Reading {
  ratio: number
  needed: number
  ink: string
  against: string
  /** Which run it is, where the measurement says: the same in every state. */
  key?: string
}

/**
 * How each run of a control's text reads, in order: from pixels where the
 * control was sampled, from styles otherwise. Null when it was sampled but
 * its text could not be read; empty when it shows no text.
 */
function readings(m: Measurement): Reading[] | null {
  if (!m.hasText) return []
  if (m.pixels !== null) {
    return (m.pixels.runs ?? [m.pixels]).map((p) => ({
      ratio: p.ratio,
      needed: (p.large ?? isLarge(m)) ? LARGE_TEXT : TEXT,
      ink: hex(parseColour(p.ink)),
      against: hex(parseColour(p.against)),
      ...(p.key === undefined ? {} : { key: p.key }),
    }))
  }
  if (m.sampled) return null
  return (m.runs.length > 0 ? m.runs : [m]).map((run) => {
    const as = { ...m, ...run }
    return {
      ratio: contrast(ink(as), textFill(as)),
      needed: isLarge(run) ? LARGE_TEXT : TEXT,
      ink: hex(ink(as)),
      against: hex(textFill(as)),
      ...('key' in run ? { key: run.key } : {}),
    }
  })
}

/** Below this ratio between rest and focus, a change of colour alone is not counted as visible. */
const FAINT = 1.5

/** Every shadow in a box-shadow value, as its colour: soft ones too. */
function shadows(shadow: string): Rgba[] {
  if (shadow === 'none' || shadow.trim() === '') return []
  return (shadow.match(/(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{6,8})/gi) ?? []).map(parseColour)
}

/**
 * How far a control's colours moved between two measurements, as the largest
 * contrast between any colour before and the same one after: its fill, its
 * text, and any shadow against what is behind it. Null when anything else
 * changed as well, or either was read from pixels, since no figure can be
 * put on that.
 */
function shift(a: Measurement, b: Measurement): number | null {
  if (a.sampled || b.sampled) return null
  const other = (m: Measurement): string =>
    look({
      ...m,
      color: '',
      background: '',
      boxShadow: '',
      opacity: '',
      border: m.border.map((s) => ({ ...s, color: visibleSide(s) ? 'rgb(0, 0, 0)' : s.color })),
    })
  if (other(a) !== other(b)) return null
  const ratios = [contrast(fill(a), fill(b))]
  for (const [i, side] of b.border.entries()) {
    const was = a.border[i]
    if (was === undefined || !visibleSide(side) || side.color === was.color) continue
    ratios.push(
      contrast(
        painted(a, parseColour(was.color), behind(a)),
        painted(b, parseColour(side.color), behind(b)),
      ),
    )
  }
  if (b.hasText) ratios.push(contrast(ink(a), ink(b)))
  const back = behind(b)
  for (const m of [a, b]) {
    if (m.boxShadow === (m === a ? b : a).boxShadow) continue
    for (const colour of shadows(m.boxShadow))
      ratios.push(contrast(composite([colour], back), back))
  }
  return Math.max(...ratios)
}

// Position only: a hover that grows a border makes the control bigger
// without moving it, while a node inserted before it moves it.
const sameBox = (a: Measurement, b: Measurement): boolean =>
  Math.abs(a.box.x - b.box.x) <= 1 && Math.abs(a.box.y - b.box.y) <= 1

/**
 * An outline drawn exactly over the control's own border in a colour nobody
 * could tell from it (`outline-offset: -2px` over a 2px border of the same
 * colour) paints the same pixels focused and unfocused: it is taken away.
 */
function withoutOverlaidOutline(rest: Measurement, m: Measurement): Measurement {
  const o = m.outline
  if (!outlineShown(m) || o.offset >= 0 || o.width > -o.offset) return m
  const sides = rest.border.filter(visibleSide)
  if (sides.length < 4 || sides.some((s) => s.width < -o.offset)) return m
  const back = behind(m)
  const ring = composite([parseColour(o.color)], back)
  const same = sides.every((s) => {
    const edge = painted(rest, parseColour(s.color), back)
    return Math.max(contrast(ring, edge), contrast(edge, ring)) < FAINT
  })
  return same ? { ...m, outline: rest.outline } : m
}

/**
 * Judges a control in `ctx.state`, given how it looked at rest. `inState` is
 * null when the control could not be found again by its stamp.
 */
export function judge(rest: Measurement, inState: Measurement | null, ctx: Context): Fault[] {
  const seen =
    inState !== null && ctx.state === 'focus' ? withoutOverlaidOutline(rest, inState) : inState
  return judgeSeen(rest, seen, ctx)
}

function judgeSeen(rest: Measurement, inState: Measurement | null, ctx: Context): Fault[] {
  const where = { theme: ctx.theme, state: ctx.state, selector: ctx.selector, label: ctx.label }
  const fault = (kind: Fault['kind'], detail: string, ratio?: number): Fault =>
    ratio === undefined ? { kind, ...where, detail } : { kind, ...where, detail, ratio }
  // A finding worth knowing that WCAG does not count as a failure.
  const advice = (kind: Fault['kind'], detail: string, ratio: number): Fault => ({
    ...fault(kind, detail, ratio),
    advice: true,
  })
  // A failing ratio is never shown rounded up to the figure it needed.
  const below = (ratio: number, needed: number): number => Math.min(two(ratio), needed - 0.01)

  // Hover is aimed at a position, so a control that moved may not be the one
  // under the pointer. Focus lands on the stamped element itself, which may
  // move legitimately (a skip link comes into view).
  // A press is known to have landed by `:active`, and a button may sink a
  // little under it.
  const moved =
    inState !== null && ctx.state === 'hover' && ctx.followed !== true && !sameBox(rest, inState)
  if (inState === null || moved) {
    return [
      fault(
        'not-same-element',
        `The control was replaced or moved when it entered ${ctx.state}, so it was not compared with itself.`,
      ),
    ]
  }
  const entered =
    ctx.state === 'hover'
      ? inState.hovered
      : ctx.state === 'active'
        ? inState.pressed
        : inState.focused
  if (!entered) {
    const why =
      ctx.state === 'focus'
        ? 'it could not be reached with Tab'
        : 'something covers it, so the pointer could not reach it'
    return [fault('not-checked', `Not checked in ${ctx.state}: ${why}.`)]
  }
  // WCAG 2.4.7: a control that takes focus while still clipped to nothing
  // (a skip link that is never revealed) shows a keyboard user nothing.
  // One whose focus shows on something beside it (a visible stand-in for a
  // hidden button) is left unjudged: what it shows there is not measured.
  if (ctx.state === 'focus' && inState.clipped) {
    if (inState.beside !== rest.beside) return []
    return [
      fault(
        'no-change',
        'It takes focus but stays hidden (clipped to nothing), so nothing shows where focus is.',
      ),
    ]
  }
  // WCAG 2.4.11: a control that takes focus must not be entirely hidden.
  // Nothing else about it can be seen, so nothing else is judged.
  if (ctx.state === 'focus' && inState.hiddenBy !== null) {
    return [
      fault(
        'focus-obscured',
        `When it takes focus the control is entirely hidden behind ${inState.hiddenBy}.`,
      ),
    ]
  }
  const unread = inState.unread ?? rest.unread
  if (unread !== null) {
    return [fault('not-checked', `Not checked in ${ctx.state}: ${unread}.`)]
  }
  if (inState.blocked !== null || rest.blocked !== null) {
    return [
      fault(
        'not-checked',
        `Not checked in ${ctx.state}: ${inState.blocked ?? rest.blocked ?? ''}, so its contrast can't be measured from styles.`,
      ),
    ]
  }

  try {
    const faults: Fault[] = []

    // WCAG 1.4.3 and 1.4.11 except inactive controls; one that still takes
    // focus must still show it.
    const live = ctx.inactive !== true
    if (inState.hasText && live) {
      const now = readings(inState)
      const was = readings(rest)
      // Pixels are not exact, so there worse means by more than a twentieth.
      const slack = inState.sampled || rest.sampled ? 0.05 : 0.001
      const margin = (r: Reading): number => r.ratio / r.needed
      // Each run is compared with itself at rest, so one that was already
      // short does not hide another that starts failing. Runs are matched by
      // the element that holds them, so one that a state adds or removes
      // does not unpair the rest; a run that was not there at rest is judged
      // as it stands. Where runs carry no such mark, they are paired by order
      // when the counts match, and otherwise compared with the worst there was.
      const placed = was !== null && [...was, ...(now ?? [])].every((r) => r.key !== undefined)
      const paired = was !== null && was.length === (now ?? []).length
      const floor = was === null || was.length === 0 ? null : Math.min(...was.map(margin))
      let worst: { run: Reading; from: Reading | null } | null = null
      for (const [n, run] of (now ?? []).entries()) {
        if (run.ratio >= run.needed) continue
        const before = placed
          ? (was.find((r) => r.key === run.key) ?? null)
          : paired
            ? (was[n] ?? null)
            : null
        const base = before !== null ? margin(before) : placed ? null : floor
        // A label that was already short at rest is a rest-state checker's
        // to report; here only when the state makes it worse.
        if (base !== null && base < 1 && margin(run) >= base - slack / run.needed) continue
        if (worst === null || margin(run) < margin(worst.run))
          worst = { run, from: before !== null && before.ratio < before.needed ? before : null }
      }
      if (worst !== null) {
        const { run, from } = worst
        const where = inState.pixels !== null ? ' at its worst over what is painted behind it' : ''
        const down = from === null ? '' : `, down from ${two(from.ratio).toFixed(2)}:1 at rest`
        faults.push(
          fault(
            'text-contrast',
            `In ${ctx.state} the label is ${below(run.ratio, run.needed).toFixed(2)}:1${where} (${run.ink} on ${run.against})${down}; it needs ${String(run.needed)}:1.`,
            below(run.ratio, run.needed),
          ),
        )
      }
    }

    // A control hidden at rest (a skip link clipped to a pixel) is shown by
    // appearing: its text is judged, but there is no indicator to compare.
    const appeared =
      (rest.box.width <= 1 || rest.box.height <= 1) &&
      inState.box.width > 1 &&
      inState.box.height > 1
    // In focus, an indicator that stands out marks the control's edge itself.
    const shown = ctx.state === 'focus' && !appeared ? indicator(inState, rest) : null
    const marked = appeared || (shown !== null && shown.ratio >= NON_TEXT)
    const before = edge(rest)
    const after = edge(inState)
    const faded = before !== null && before >= NON_TEXT && after !== null && after < NON_TEXT
    if (!marked && live && faded) {
      const said = `In ${ctx.state} the control's edge falls to ${below(after, NON_TEXT).toFixed(2)}:1 against ${hex(behind(inState))}`
      // WCAG 1.4.11 asks 3:1 of what is needed to identify a control. A
      // label that can still be read identifies it; without one (an icon,
      // a text field) the edge is all there is.
      if (inState.hasText && ctx.field !== true) {
        faults.push(
          advice(
            'edge-contrast',
            `${said}. Its label still identifies it, so WCAG 1.4.11 does not fail; the shape of the control is harder to see.`,
            below(after, NON_TEXT),
          ),
        )
      } else {
        faults.push(
          fault(
            'edge-contrast',
            `${said}; it needs ${String(NON_TEXT)}:1.`,
            below(after, NON_TEXT),
          ),
        )
      }
    }

    if (shown !== null && !marked) {
      const said = `The focus indicator is ${below(shown.ratio, NON_TEXT).toFixed(2)}:1 at best (${hex(shown.layer)} against ${hex(shown.against)})`
      // WCAG 1.4.11 exempts an indicator the browser draws and the page
      // has not restyled.
      if (shown.own) {
        faults.push(
          advice(
            'focus-contrast',
            `${said}. It is the browser's own focus ring, which WCAG 1.4.11 exempts; a ring of your own at 3:1 would show better here.`,
            below(shown.ratio, NON_TEXT),
          ),
        )
      } else {
        faults.push(
          fault(
            'focus-contrast',
            `${said}; it needs ${String(NON_TEXT)}:1.`,
            below(shown.ratio, NON_TEXT),
          ),
        )
      }
    }

    // A form field or the current item need not change on hover.
    // Pressed feedback is welcome but not required: only what it does to
    // contrast is judged.
    // In forced colours the browser replaces the page's colours, so a hover
    // that changes only colour shows nothing, and the page cannot help it.
    // WCAG asks for a visible change in focus (2.4.7) but not in hover:
    // there it is a house rule, off unless asked for.
    const optional =
      ctx.state === 'active' ||
      (ctx.state === 'hover' &&
        (!ctx.rules.hoverChange || inState.quiet || ctx.theme === 'forced-colors'))
    if (!optional && look(rest) === look(inState)) {
      faults.push(fault('no-change', `Nothing visible changes in ${ctx.state}.`))
    } else if (ctx.state === 'focus' && shown === null && !appeared) {
      // Something changed, but none of it is an outline, a ring or a border.
      // If all of it is a change of fill, text colour or soft shadow, how
      // far it moved can be put as a ratio, and one too small to see is no
      // focus indicator (WCAG 2.4.7 says "visible" and gives no figure:
      // FAINT is this tool's own floor). Any other change is left alone.
      const moved = shift(rest, inState)
      if (moved !== null && moved < FAINT) {
        faults.push(
          fault(
            'no-change',
            `The only change in focus is too faint to see: ${two(moved).toFixed(2)}:1 between how it looks at rest and focused.`,
          ),
        )
      } else if (moved !== null && moved < NON_TEXT) {
        faults.push(
          advice(
            'focus-contrast',
            `The only change in focus is ${below(moved, NON_TEXT).toFixed(2)}:1 between how it looks at rest and focused. WCAG 2.4.7 asks only that it is visible; an outline at 3:1 would show better.`,
            below(moved, NON_TEXT),
          ),
        )
      }
    }

    if (ctx.state === 'hover' && ctx.rules.noRepaint) {
      const repainted =
        rest.background !== inState.background ||
        rest.border.some((s, i) => s.color !== inState.border[i]?.color)
      if (repainted) {
        faults.push(
          fault('repaint', 'Hover repaints the fill or border; the house rule allows no repaint.'),
        )
      }
    }

    if (ctx.state === 'hover' && ctx.rules.hoverUnderline && !inState.innerUnderline) {
      faults.push(fault('no-underline', 'Hover shows no underline; the house rule asks for one.'))
    }

    return faults
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return [fault('not-checked', `Not checked in ${ctx.state}: ${reason}.`)]
  }
}
