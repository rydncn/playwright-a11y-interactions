/**
 * Measuring from pixels what computed styles cannot tell (ADR 0005): the
 * colours behind a control that sits on a picture, a gradient, a blend or a
 * faded ancestor. Used only for controls the style path reports as blocked.
 */
import type { Page } from '@playwright/test'
import { STAMP, type Measurement } from './measure.js'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Plan {
  /** The part of the window to capture, in CSS pixels. */
  clip: Rect
  /** Where the control's visible text is, relative to `clip`, and what each piece is painted in. */
  text: Piece[]
  /** The control's box, relative to `clip`. */
  box: Rect
}

interface Piece extends Rect {
  /** The text colour as `[r, g, b, a]`, its alpha multiplied by every opacity above it. */
  ink: [number, number, number, number]
  /** Large text, which needs 3:1 rather than 4.5:1. */
  large: boolean
  /** Which element holds this text: see `Run.key` in measure. */
  key: string
  /** Which run of text this piece belongs to, counted from 0 in the order the text comes. */
  run: number
}

/** How far outside the control the surrounding band starts and ends, in CSS pixels. */
const NEAR = 8
const FAR = 12

/**
 * Hides the control's text (so what is behind it can be seen) and says what
 * to capture. Returns null when nothing useful can be captured.
 */
function planInPage(args: {
  stamp: string
  value: string
  near: number
  far: number
}): Plan | null {
  const find = (root: Document | ShadowRoot): HTMLElement | null => {
    const direct = root.querySelector<HTMLElement>(`[${args.stamp}="${args.value}"]`)
    if (direct) return direct
    for (const host of Array.from(root.querySelectorAll('*'))) {
      const inner = host.shadowRoot ? find(host.shadowRoot) : null
      if (inner) return inner
    }
    return null
  }
  const el = find(document)
  if (!el) return null
  const above = (n: Element): Element | null => {
    if (n.assignedSlot) return n.assignedSlot
    if (n.parentElement) return n.parentElement
    const root = n.getRootNode()
    return root instanceof ShadowRoot ? root.host : null
  }

  const own = el.getBoundingClientRect()
  const left = Math.max(0, Math.floor(own.left - args.far))
  const top = Math.max(0, Math.floor(own.top - args.far))
  const right = Math.min(innerWidth, Math.ceil(own.right + args.far))
  const bottom = Math.min(innerHeight, Math.ceil(own.bottom + args.far))
  if (right - left < 2 || bottom - top < 2) return null
  const clip = { x: left, y: top, width: right - left, height: bottom - top }
  const within = (r: DOMRect): Rect => ({
    x: r.left - left,
    y: r.top - top,
    width: r.width,
    height: r.height,
  })

  // What a piece of text is painted in. A colour in another form (oklch(),
  // display-p3) is converted by the browser, through a canvas.
  let canvas: CanvasRenderingContext2D | null | undefined
  const inkOf = (holder: Element): Piece['ink'] | null => {
    const style = getComputedStyle(holder)
    let colour = style.getPropertyValue('-webkit-text-fill-color') || style.color
    if (!/^rgba?\(/.test(colour)) {
      canvas ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      if (!canvas) return null
      canvas.clearRect(0, 0, 1, 1)
      canvas.fillStyle = '#010203'
      canvas.fillStyle = colour
      if (canvas.fillStyle === '#010203') return null
      canvas.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 255] = canvas.getImageData(0, 0, 1, 1).data
      colour = `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(a / 255)})`
    }
    const parts = /^rgba?\(([^)]*)\)$/.exec(colour)?.[1]
    if (parts === undefined) return null
    const n = parts
      .replace('/', ' ')
      .split(/[\s,]+/)
      .filter((p) => p !== '')
      .map(Number)
    const [r = 0, g = 0, b = 0, a = 1] = n
    let alpha = a
    for (let up: Element | null = holder; up; up = above(up)) {
      alpha *= Number(getComputedStyle(up).opacity)
    }
    return [r, g, b, alpha]
  }
  const largeOf = (holder: Element): boolean => {
    const style = getComputedStyle(holder)
    const size = parseFloat(style.fontSize)
    return size >= 24 || (size >= 18.66 && (Number(style.fontWeight) || 400) >= 700)
  }

  const text: Piece[] = []
  const holders: Element[] = []
  const field =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  if (field) {
    // A field's text is drawn inside its padding box; the whole of that is sampled.
    const s = getComputedStyle(el)
    const pad = (v: string): number => parseFloat(v) || 0
    const ink = inkOf(el)
    if (ink === null) return null
    text.push({
      ink,
      large: largeOf(el),
      run: 0,
      key: '',
      x: own.left - left + pad(s.borderLeftWidth) + pad(s.paddingLeft),
      y: own.top - top + pad(s.borderTopWidth) + pad(s.paddingTop),
      width: Math.max(
        0,
        own.width -
          pad(s.borderLeftWidth) -
          pad(s.borderRightWidth) -
          pad(s.paddingLeft) -
          pad(s.paddingRight),
      ),
      height: Math.max(
        0,
        own.height -
          pad(s.borderTopWidth) -
          pad(s.borderBottomWidth) -
          pad(s.paddingTop) -
          pad(s.paddingBottom),
      ),
    })
  } else {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const holder = t.parentElement
      if (!holder || (t.textContent ?? '').trim() === '') continue
      const range = document.createRange()
      range.selectNodeContents(t)
      let ink: Piece['ink'] | null | undefined
      for (const r of Array.from(range.getClientRects())) {
        if (r.width <= 1 || r.height <= 1) continue
        if (r.right <= own.left || r.left >= own.right) continue
        if (r.bottom <= own.top || r.top >= own.bottom) continue
        ink ??= inkOf(holder)
        if (ink === null) return null
        if (!holders.includes(holder)) holders.push(holder)
        const places = ((
          window as unknown as {
            __a11yInteractionsRuns?: { seen: WeakMap<Element, number>; next: number }
          }
        ).__a11yInteractionsRuns ??= { seen: new WeakMap(), next: 1 })
        if (!places.seen.has(holder)) places.seen.set(holder, places.next++)
        text.push({
          ...within(r),
          ink,
          large: largeOf(holder),
          run: holders.indexOf(holder),
          key: String(places.seen.get(holder)),
        })
      }
    }
  }

  // Hide the text without touching anything a state depends on. The marker
  // lets restoreInPage put back exactly what was there.
  const hide = (node: HTMLElement): void => {
    node.setAttribute(
      'data-playwright-a11y-interactions-fill',
      node.style.getPropertyValue('-webkit-text-fill-color') +
        '|' +
        node.style.getPropertyPriority('-webkit-text-fill-color'),
    )
    node.style.setProperty('-webkit-text-fill-color', 'transparent', 'important')
  }
  hide(el)
  for (const child of Array.from(el.querySelectorAll<HTMLElement>('*')).slice(0, 200)) hide(child)

  return { clip, text, box: within(own) }
}

/** Puts back the text that planInPage hid. */
function restoreInPage(): void {
  const undo = (root: Document | ShadowRoot): void => {
    for (const node of Array.from(
      root.querySelectorAll<HTMLElement>('[data-playwright-a11y-interactions-fill]'),
    )) {
      const [value = '', priority = ''] = (
        node.getAttribute('data-playwright-a11y-interactions-fill') ?? '|'
      ).split('|')
      if (value === '') node.style.removeProperty('-webkit-text-fill-color')
      else node.style.setProperty('-webkit-text-fill-color', value, priority)
      node.removeAttribute('data-playwright-a11y-interactions-fill')
      if (node.getAttribute('style') === '') node.removeAttribute('style')
    }
    for (const host of Array.from(root.querySelectorAll('*'))) {
      if (host.shadowRoot) undo(host.shadowRoot)
    }
  }
  undo(document)
}

interface Reading {
  /** The typical colour just outside the control, or null when none of that band is in view. */
  around: string | null
  /** The typical colour inside the control, with its text hidden. */
  inside: string
  /** The label's contrast at its worst, and the colours there; null when it has no text. */
  text: (Run & { runs: Run[] }) | null
}

interface Run {
  ratio: number
  ink: string
  against: string
  large: boolean
  key: string
}

/** Reads a capture taken to `plan`, in the page so no image library is needed. */
async function readInPage(args: {
  png: string
  plan: Plan
  near: number
  far: number
}): Promise<Reading | null> {
  const bytes = Uint8Array.from(atob(args.png), (c) => c.charCodeAt(0))
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(bitmap, 0, 0)
  const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data
  const sx = bitmap.width / args.plan.clip.width
  const sy = bitmap.height / args.plan.clip.height

  const at = (x: number, y: number): [number, number, number] | null => {
    const px = Math.floor(x * sx)
    const py = Math.floor(y * sy)
    if (px < 0 || py < 0 || px >= bitmap.width || py >= bitmap.height) return null
    const i = (py * bitmap.width + px) * 4
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]
  }
  const channel = (v: number): number => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const luminance = (c: [number, number, number]): number =>
    0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2])
  const contrast = (a: [number, number, number], b: [number, number, number]): number => {
    const la = luminance(a)
    const lb = luminance(b)
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
  }
  const rgb = (c: [number, number, number]): string =>
    `rgb(${String(c[0])}, ${String(c[1])}, ${String(c[2])})`
  // The typical colour of a set of pixels: the one with the middle lightness.
  const typical = (pixels: [number, number, number][]): [number, number, number] | null => {
    if (pixels.length === 0) return null
    const sorted = pixels.slice().sort((a, b) => luminance(a) - luminance(b))
    return sorted[Math.floor(sorted.length / 2)] ?? null
  }

  const { box, text } = args.plan
  const inside: [number, number, number][] = []
  for (let y = box.y + 1; y < box.y + box.height - 1; y += 2) {
    for (let x = box.x + 1; x < box.x + box.width - 1; x += 2) {
      const p = at(x, y)
      if (p) inside.push(p)
    }
  }
  const around: [number, number, number][] = []
  for (let y = box.y - args.far; y < box.y + box.height + args.far; y += 2) {
    for (let x = box.x - args.far; x < box.x + box.width + args.far; x += 2) {
      const outside =
        x < box.x - args.near ||
        x >= box.x + box.width + args.near ||
        y < box.y - args.near ||
        y >= box.y + box.height + args.near
      if (!outside) continue
      const p = at(x, y)
      if (p) around.push(p)
    }
  }
  const middle = typical(inside)
  if (!middle) return null
  const surround = typical(around)

  // Each run of text is read on its own (it has its own colour and size), and
  // the one furthest below what it needs is reported.
  let worst: Run | null = null
  const each: Run[] = []
  type Read = { ratio: number; ink: [number, number, number]; back: [number, number, number] }
  const byRun = new Map<number, { large: boolean; key: string; ratios: Read[] }>()
  for (const r of text) {
    const ink = r.ink
    const key = r.run
    const ratios = byRun.get(key)?.ratios ?? []
    byRun.set(key, { large: r.large, key: r.key, ratios })
    // Only the band the letters sit in: a line drawn under the text (an
    // underline, a border, a thin background) is not what it is read against.
    for (let y = r.y + r.height * 0.15; y < r.y + r.height * 0.75; y += 1) {
      for (let x = r.x; x < r.x + r.width; x += 1) {
        const back = at(x, y)
        if (!back) continue
        const a = ink[3]
        const painted: [number, number, number] = [
          Math.round(ink[0] * a + back[0] * (1 - a)),
          Math.round(ink[1] * a + back[1] * (1 - a)),
          Math.round(ink[2] * a + back[2] * (1 - a)),
        ]
        ratios.push({ ratio: contrast(painted, back), ink: painted, back })
      }
    }
  }
  const inOrder = [...byRun.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])
  for (const { large, key, ratios } of inOrder) {
    // The worst the label gets, leaving out the lowest twentieth: a stray
    // pixel of underline or of a neighbour's edge is not what is read against.
    ratios.sort((a, b) => a.ratio - b.ratio)
    const low = ratios[Math.floor(ratios.length * 0.05)]
    if (!low) continue
    const margin = (ratio: number, big: boolean): number => ratio / (big ? 3 : 4.5)
    const run = { ratio: low.ratio, ink: rgb(low.ink), against: rgb(low.back), large, key }
    each.push(run)
    if (worst === null || margin(low.ratio, large) < margin(worst.ratio, worst.large)) worst = run
  }

  return {
    around: surround ? rgb(surround) : null,
    inside: rgb(middle),
    text: worst ? { ...worst, runs: each } : null,
  }
}

/**
 * For a control the style path could not measure, reads what is behind it
 * from a capture of the page as it is now. Returns the measurement unchanged
 * when it was not blocked, or still blocked when the capture cannot help.
 */
export async function sample(
  page: Page,
  value: string,
  m: Measurement | null,
): Promise<Measurement | null> {
  if (m === null || m.blocked === null || m.unread !== null) return m
  const plan = await page.evaluate(planInPage, { stamp: STAMP, value, near: NEAR, far: FAR })
  if (plan === null) return m
  let png: Buffer
  try {
    png = await page.screenshot({ clip: plan.clip, scale: 'css', caret: 'hide' })
  } finally {
    await page.evaluate(restoreInPage)
  }
  const reading = await page.evaluate(readInPage, {
    png: png.toString('base64'),
    plan,
    near: NEAR,
    far: FAR,
  })
  if (reading === null) return m
  if (reading.around === null) return m
  return {
    ...m,
    blocked: null,
    sampled: true,
    // Its own fill is whatever is painted inside it; what is behind it is
    // whatever is painted around it.
    background: reading.inside,
    under: [],
    opacity: '1',
    behind: [reading.around],
    pixels: m.hasText ? reading.text : null,
  }
}
