/**
 * What the gate reads from a control, and the functions that read it. The
 * functions run inside the page (they are passed to `page.evaluate`), so each
 * one is self-contained: no imports, no closures over this module.
 */

/** The attribute that marks each control while the gate runs, removed afterwards. */
export const STAMP = 'data-playwright-a11y-interactions'

export interface Side {
  width: number
  style: string
  color: string
}

export interface Outline {
  width: number
  style: string
  color: string
  offset: number
  /** A second ring the browser paints outside its own focus ring, if any. */
  outer?: string
  /** True when a browser other than Chromium drew it as its own focus ring. */
  native?: boolean
}

interface Proxy {
  border: Side[]
  outline: Outline
  boxShadow: string
}

export interface Measurement {
  /** Position and size in page coordinates, so scrolling does not move it. */
  box: { x: number; y: number; width: number; height: number }
  /** Whether the control shows text of its own whose contrast can be judged. */
  hasText: boolean
  color: string
  fontSize: number
  fontWeight: number
  underline: boolean
  /** The underline's thickness, colour, style and offset, which a hover can change alone. */
  decoration: string
  /** The control's own background colour. */
  background: string
  /** Fills between the control's text and the control itself, innermost first. */
  under: string[]
  /** Background colours behind the control, nearest first, up to the first opaque one. */
  behind: string[]
  /** Why the colours behind this control can't be known from styles, or null. */
  blocked: string | null
  /** Why neither styles nor pixels can measure it (a filter, text filled by a gradient), or null. */
  unread: string | null
  /** Each run of visible text that is styled apart, the first one first. */
  runs: Run[]
  /** True when `background` and `behind` were read from pixels, not styles (ADR 0005). */
  sampled: boolean
  /** The label's contrast at its worst over what is painted behind it, when sampled. */
  pixels: (PixelRun & { runs?: PixelRun[] }) | null
  border: Side[]
  outline: Outline
  boxShadow: string
  transform: string
  opacity: string
  /** What its pseudo-elements and descendants look like, for spotting a change inside it. */
  inner: string
  /**
   * Whether a hover change is optional: a form field (the pointer itself
   * changes over it) or the current item of a set (`aria-current`,
   * `aria-selected`). Focus must still show.
   */
  quiet: boolean
  /**
   * Where else its focus indicator may be drawn: for a tick box or radio button
   * hidden behind a styled label, the labels and their pseudo-elements.
   */
  proxies: Proxy[]
  /** Whether any text inside it is underlined, the control's own text included. */
  innerUnderline: boolean
  hovered: boolean
  focused: boolean
  pressed: boolean
  /**
   * What hides the control entirely where it now sits (a fixed header or
   * banner over it, or the edge of the window), or null when any of it shows.
   */
  hiddenBy: string | null
  /**
   * Clipped to nothing where it sits (a skip link hidden until focus), with
   * no label that stands in for it.
   */
  clipped: boolean
  /**
   * For a clipped control, what its neighbours and parent look like: a focus
   * shown on a visible stand-in beside it changes this.
   */
  beside: string
}

/** A label's contrast as read from pixels: the worst it gets, and the colours there. */
interface PixelRun {
  ratio: number
  ink: string
  against: string
  large?: boolean
  /** Which run this is: see `Run.key`. */
  key?: string
}

/** One run of text inside a control: a span can set its own colour and sit on its own fill. */
export interface Run {
  color: string
  fontSize: number
  fontWeight: number
  /** Fills between this text and the control itself, innermost first. */
  under: string[]
  /**
   * A number given to the element holding this text when it is first seen,
   * so the same run can be found again in a state that adds or removes
   * another, by styles or by a script.
   */
  key?: string
}

export interface Found {
  stamp: string
  /** False when the pointer cannot reach it (`pointer-events: none`). */
  pointer: boolean
  /** Marked `aria-disabled`: inactive, so WCAG's contrast minimums do not apply to it. */
  inactive: boolean
  /** Which of the caller's `allow` selectors this control matches. */
  matches: string[]
  /** False for a radio button that Tab passes over: its group's stop is another one. */
  tabStop: boolean
  /** A form field: something you type in or choose from, not something you click to act. */
  field: boolean
  selector: string
  label: string
}

/** Stamps every visible, enabled control matching `include` and describes each. */
export function discoverInPage(args: { include: string; stamp: string; allow: string[] }): Found[] {
  const found: Found[] = []
  // Open shadow roots are searched too; a closed one cannot be.
  const all = (root: Document | ShadowRoot): HTMLElement[] => {
    const here = Array.from(root.querySelectorAll<HTMLElement>(args.include))
    for (const host of Array.from(root.querySelectorAll('*'))) {
      if (host.shadowRoot) here.push(...all(host.shadowRoot))
    }
    return here
  }
  const elements = all(document)
  // With a modal dialog open, nothing outside it can be used.
  const modals = Array.from(
    document.querySelectorAll<HTMLElement>('dialog:modal, [aria-modal="true"]'),
  ).filter((m) => m.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
  const modal = modals[modals.length - 1]
  let n = 0
  for (const el of elements) {
    if (el.matches(':disabled')) continue
    if (el.closest('[inert]')) continue
    if (modal && !modal.contains(el)) continue
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    if (el.getClientRects().length === 0 || rect.width === 0 || rect.height === 0) continue
    if (style.visibility !== 'visible') continue
    // Inside a closed <details> or a content-visibility: hidden subtree.
    if (!el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })) continue
    // Faded out entirely (a dialog waiting to be shown): nobody can see it. A
    // tick box that is transparent over a box drawn on its label stays.
    if (el.parentElement?.checkVisibility({ opacityProperty: true }) === false) continue
    const drawnOnLabel =
      el instanceof HTMLInputElement &&
      (el.type === 'checkbox' || el.type === 'radio') &&
      (el.labels?.length ?? 0) > 0
    if (Number(style.opacity) === 0 && !drawnOnLabel) continue
    const stamp = String(n++)
    el.setAttribute(args.stamp, stamp)
    const classes = Array.from(el.classList)
    const selector = el.id
      ? `#${CSS.escape(el.id)}`
      : classes.length > 0
        ? classes.map((c) => `.${CSS.escape(c)}`).join('')
        : el.tagName.toLowerCase()
    const input = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
    const labelled = input ? (el.labels?.[0]?.innerText ?? '') : ''
    // An element inside an SVG has no innerText.
    const shownText = (el.innerText as string | undefined) ?? el.textContent
    const name =
      el.getAttribute('aria-label') ||
      labelled ||
      (input ? el.value || el.placeholder : shownText) ||
      el.getAttribute('title') ||
      ''
    const label = name.replace(/\s+/g, ' ').trim().slice(0, 40) || el.tagName.toLowerCase()
    // A negative tabindex takes a control out of the Tab order on purpose (a
    // roving tabindex in a set of tabs, a duplicate link hidden from it).
    let tabStop = !(Number(el.getAttribute('tabindex') ?? '0') < 0)
    if (el instanceof HTMLInputElement && el.type === 'radio' && el.name !== '') {
      const group = elements.filter(
        (o): o is HTMLInputElement =>
          o instanceof HTMLInputElement &&
          o.type === 'radio' &&
          o.name === el.name &&
          o.form === el.form &&
          !o.disabled,
      )
      const stop = group.find((o) => o.checked) ?? group[0]
      tabStop = tabStop && stop === el
    }
    const field =
      (el instanceof HTMLInputElement &&
        !['button', 'submit', 'reset', 'image'].includes(el.type)) ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement ||
      el.isContentEditable
    const pointer = style.pointerEvents !== 'none'
    const inactive = el.closest('[aria-disabled="true"]') !== null
    // An allowance names controls with a CSS selector; one that is not valid
    // CSS matches nothing here, and can still match the selector above as text.
    const matches = args.allow.filter((a) => {
      try {
        return el.matches(a)
      } catch {
        return false
      }
    })
    found.push({ stamp, tabStop, pointer, inactive, matches, field, selector, label })
  }
  return found
}

/** Removes every stamp the gate added. */
export function unstampInPage(stamp: string): void {
  delete (window as unknown as { __a11yInteractionsRuns?: unknown }).__a11yInteractionsRuns
  const clear = (root: Document | ShadowRoot): void => {
    for (const el of Array.from(root.querySelectorAll(`[${stamp}]`))) el.removeAttribute(stamp)
    for (const host of Array.from(root.querySelectorAll('*'))) {
      if (host.shadowRoot) clear(host.shadowRoot)
    }
  }
  clear(document)
}

/** Reads one stamped control, or returns null when the stamp has gone. */
export function measureInPage(args: { stamp: string; value: string }): Measurement | null {
  // Stamped controls can sit inside open shadow roots, which a query from the
  // document does not reach.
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
  const style = getComputedStyle(el)
  // The parent as painted: a slotted node sits in its slot, and the top of a
  // shadow root sits in its host.
  const above = (n: Element): Element | null => {
    if (n.assignedSlot) return n.assignedSlot
    if (n.parentElement) return n.parentElement
    const root = n.getRootNode()
    return root instanceof ShadowRoot ? root.host : null
  }

  const layoutBox = (node: HTMLElement): Measurement['box'] => {
    // An element inside an SVG has no offsets: its place on the page instead.
    if (!(node instanceof HTMLElement)) {
      const r = (node as Element).getBoundingClientRect()
      return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }
    }
    let x = 0
    let y = 0
    for (let n: HTMLElement | null = node; n; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft
      y += n.offsetTop
    }
    return { x, y, width: node.offsetWidth, height: node.offsetHeight }
  }

  // Colours the browser reports in another form (oklch(), display-p3, lab())
  // are converted to sRGB by the browser itself, through a canvas. A colour
  // outside sRGB is clamped to the nearest one a canvas can hold.
  let canvas: CanvasRenderingContext2D | null | undefined
  const converted = new Map<string, string>()
  const rgb = (c: string): string => {
    if (c === 'transparent' || /^rgba?\(/.test(c) || /^color\(srgb /.test(c)) return c
    const known = converted.get(c)
    if (known !== undefined) return known
    canvas ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!canvas) return c
    canvas.clearRect(0, 0, 1, 1)
    canvas.fillStyle = '#010203'
    canvas.fillStyle = c
    // Not a colour a canvas understands: left as it is, and reported as unread.
    if (canvas.fillStyle === '#010203') return c
    canvas.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0, a = 255] = canvas.getImageData(0, 0, 1, 1).data
    const out =
      a === 255
        ? `rgb(${String(r)}, ${String(g)}, ${String(b)})`
        : `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${(a / 255).toFixed(3)})`
    converted.set(c, out)
    return out
  }
  // The same for every colour inside a longer value (a shadow, a gradient).
  const rgbIn = (value: string): string =>
    value.replace(/\b(?:oklch|oklab|lab|lch|color)\((?:[^()]|\([^()]*\))*\)/g, (c) => rgb(c))
  const fillOf = (s: CSSStyleDeclaration): string => rgb(s.backgroundColor)

  const opaque = (c: string): boolean =>
    /^rgb\(/.test(c) || (/^color\(/.test(c) && !c.includes('/'))
  const transparent = (c: string): boolean =>
    c === 'transparent' || /^rgba\(.*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c)

  // Splits a comma-separated list of background layers, minding brackets.
  const layers = (value: string): string[] => {
    const out: string[] = []
    let depth = 0
    let start = 0
    for (let i = 0; i < value.length; i++) {
      const c = value[i]
      if (c === '(') depth += 1
      else if (c === ')') depth -= 1
      else if (c === ',' && depth === 0) {
        out.push(value.slice(start, i).trim())
        start = i + 1
      }
    }
    out.push(value.slice(start).trim())
    return out
  }
  // Whether a background image paints behind the text. A layer that does not
  // repeat and is a few pixels thick or has no size (an underline drawn with a
  // gradient) is a decoration: it changes how the control looks, not what its
  // text sits on.
  // The one colour of a gradient whose stops are all the same, or null.
  const oneColour = (image: string): string | null => {
    const inner = /^linear-gradient\((.*)\)$/.exec(image)?.[1]
    if (inner === undefined) return null
    const colours = layers(inner)
      .map((stop) => /(rgba?\([^)]*\)|color\([^)]*\))/.exec(stop)?.[1])
      .filter((c, i) => c !== undefined || i > 0)
    const first = colours[0]
    return first !== undefined && colours.every((c) => c === first) ? first : null
  }
  const FULL = ['auto', 'cover', '100%', '100% 100%', '100% auto', 'auto 100%', 'auto auto']
  /**
   * What an element's background images do to what its text sits on:
   * `blocks` when a picture or a real gradient is behind it, and `fill` when
   * a one-colour gradient covers it (a fill swept in on hover).
   */
  const picture = (
    s: CSSStyleDeclaration,
    width: number,
    height: number,
  ): { blocks: boolean; fill: string | null } => {
    if (s.backgroundImage === 'none') return { blocks: false, fill: null }
    const images = layers(rgbIn(s.backgroundImage))
    const sizes = layers(s.backgroundSize)
    const repeats = layers(s.backgroundRepeat)
    for (const [i, image] of images.entries()) {
      if (image === 'none') continue
      const repeat = repeats[i % repeats.length] ?? 'repeat'
      const sized = sizes[i % sizes.length] ?? 'auto'
      const size = sized.split(/\s+/)
      const [w, h] = size.map((d) => (d.endsWith('px') ? parseFloat(d) : NaN))
      const thin = (w !== undefined && w <= 4) || (h !== undefined && h <= 4)
      // An icon: a small picture placed once, beside the text (a select's
      // arrow, a field's warning mark).
      const both = w !== undefined && h !== undefined && w * h <= 0.25 * width * height
      const narrow = w !== undefined && size.length === 2 && w <= 0.3 * width
      if (repeat === 'no-repeat' && (thin || both || narrow)) continue
      const colour = oneColour(image)
      if (colour === null) return { blocks: true, fill: null }
      if (transparent(colour)) continue
      const covers = repeat !== 'no-repeat' || FULL.includes(sized)
      if (!covers || !opaque(colour)) return { blocks: true, fill: null }
      return { blocks: false, fill: colour }
    }
    return { blocks: false, fill: null }
  }

  const blockedBy = (node: HTMLElement, who: string, own = false): string | null => {
    const s = getComputedStyle(node)
    const opacity = !own
    if (picture(s, node.offsetWidth, node.offsetHeight).blocks)
      return `${who} has a background image or gradient`
    if (s.backdropFilter && s.backdropFilter !== 'none') return `${who} has a backdrop filter`
    if (s.mixBlendMode !== 'normal') return `${who} has a blend mode`
    if (opacity && Number(s.opacity) < 1) return `${who} is partly transparent (opacity)`
    return null
  }

  // The control's own opacity is composited by judge; an ancestor's is not.
  const ownBlock = blockedBy(el, 'the control', true)
  let blocked: string | null = null
  // A fill drawn by a pseudo-element (swept in on hover, say) is painted
  // between the control's background and its text, and no style says where. A
  // line a few pixels thick is a decoration, as it is for a gradient.
  const pseudoFill = (node: Element): boolean => {
    for (const which of ['::before', '::after']) {
      const p = getComputedStyle(node, which)
      if (p.content === 'none' || p.content === 'normal') continue
      if (p.position !== 'absolute' && p.position !== 'fixed') continue
      if (transparent(rgb(p.backgroundColor)) && p.backgroundImage === 'none') continue
      if (parseFloat(p.width) <= 4 || parseFloat(p.height) <= 4) continue
      return true
    }
    return false
  }
  let pseudoPaint = pseudoFill(el)
  const behind: string[] = []
  for (let p = above(el); p; p = above(p)) {
    const s = getComputedStyle(p)
    blocked ??= blockedBy(p as HTMLElement, 'something behind the control')
    pseudoPaint ||= pseudoFill(p)
    const swept = picture(s, (p as HTMLElement).offsetWidth, (p as HTMLElement).offsetHeight).fill
    if (swept !== null) {
      behind.push(swept)
      break
    }
    if (transparent(fillOf(s))) continue
    behind.push(fillOf(s))
    if (opaque(fillOf(s))) break
  }
  // A filter repaints the control, or everything around it, in colours no
  // style reports; the pixel path cannot help, because it takes the text's
  // colour from styles too.
  let unread: string | null = null
  // A drop shadow, and a filter set to do nothing, change no colour.
  const filtered = (p: Element): boolean => {
    const f = getComputedStyle(p)
      .filter.replace(/drop-shadow\((?:[^()]|\([^()]*\))*\)/g, '')
      .replace(/\b(?:brightness|contrast|saturate|opacity)\(1\)/g, '')
      .replace(/\b(?:blur|grayscale|sepia|invert|hue-rotate)\(0(?:px|deg)?\)/g, '')
      .trim()
    return f !== '' && f !== 'none'
  }
  for (let p: Element | null = el; p; p = above(p)) {
    if (filtered(p)) {
      unread = `${p === el ? 'the control' : 'something around the control'} has a filter, which changes its colours as painted`
      break
    }
  }
  // What else might be painted behind the control's text: everything inside
  // it, and the children of each ancestor up to the first opaque one.
  const nearby: Element[] = Array.from(el.querySelectorAll('*')).slice(0, 100)
  let outer: Element | null = null
  for (let p = above(el); p; p = above(p)) {
    nearby.push(...Array.from(p.children).slice(0, 30))
    outer = p
    if (opaque(fillOf(getComputedStyle(p)))) break
  }
  // Layers the pointer passes through, at any depth: one nested inside a
  // wrapper is no child of an ancestor, and is in no stack of what the
  // pointer would hit either.
  // The search goes outwards from the control, so on a long page its limit
  // falls on what is furthest from the control, not on what comes last.
  const through = new Set<Element>()
  for (const n of nearby) {
    if (getComputedStyle(n).pointerEvents === 'none') through.add(n)
  }
  let looked = 0
  let inner: Element = el
  for (let p = above(el); p && looked < 3000; p = above(p)) {
    for (const n of Array.from(p.querySelectorAll('*'))) {
      if (n === inner || inner.contains(n)) continue
      looked += 1
      if (looked > 3000) break
      if (getComputedStyle(n).pointerEvents === 'none') through.add(n)
    }
    inner = p
    if (p === outer) break
  }

  // A legacy `clip` whose rectangle is empty, or a clip-path that cuts
  // everything away: the ways a visually-hidden class is written. A clip
  // that shows a region hides nothing.
  const clippedAway = (s: CSSStyleDeclaration): boolean => {
    const sides = /^rect\(([^)]*)\)/.exec(s.getPropertyValue('clip'))?.[1]?.split(/[\s,]+/)
    if (sides?.length === 4) {
      const [top, right, bottom, left] = sides.map((v) => parseFloat(v))
      // `auto` for a side means that edge of the box, so nothing is cut there.
      if ((right ?? NaN) - (left ?? NaN) <= 1 || (bottom ?? NaN) - (top ?? NaN) <= 1) return true
    }
    return s.clipPath.startsWith('inset(50%')
  }
  // Text clipped to nothing (a screen-reader-only label beside an icon) is
  // read aloud but never seen, so its contrast is not judged.
  const shown = (node: Element): boolean => {
    if (getComputedStyle(node).visibility !== 'visible') return false
    for (let n: Element | null = node; n && n !== above(el); n = above(n)) {
      const s = getComputedStyle(n)
      if (clippedAway(s)) return false
      const box = n.getBoundingClientRect()
      if (s.overflow !== 'visible' && box.width <= 1 && box.height <= 1) return false
    }
    return true
  }
  // Every element holding text a person can see, in order, with where one
  // piece of that text is.
  const visibleText = (): { holder: Element; at: DOMRect }[] => {
    const own = el.getBoundingClientRect()
    const holders: { holder: Element; at: DOMRect }[] = []
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let t = walker.nextNode(); t && holders.length < 20; t = walker.nextNode()) {
      const parent = t.parentElement
      if (!parent || (t.textContent ?? '').trim() === '') continue
      if (holders.some((h) => h.holder === parent)) continue
      const range = document.createRange()
      range.selectNodeContents(t)
      const b = range.getBoundingClientRect()
      // Text pushed outside the control (a text-indent of -5000px) is not seen.
      const inside =
        b.right > own.left && b.left < own.right && b.bottom > own.top && b.top < own.bottom
      if (b.width > 1 && b.height > 1 && inside && shown(parent))
        holders.push({ holder: parent, at: range.getClientRects()[0] ?? b })
    }
    return holders
  }

  // A checkbox's or radio's value ("on") is never shown, and neither is a
  // range's or colour's; a button input's value is its label.
  const noText = ['checkbox', 'radio', 'range', 'color', 'file', 'image', 'hidden']
  const entry =
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  const holders = entry ? [] : visibleText()
  const textHolder = holders[0]?.holder ?? null
  const hasText =
    el instanceof HTMLInputElement
      ? !noText.includes(el.type) && el.value.trim().length > 0
      : el instanceof HTMLTextAreaElement
        ? el.value.trim().length > 0
        : el instanceof HTMLSelectElement || textHolder !== null
  // A picture behind a control with no text of its own (a close button's
  // cross) is its content, not something its text has to be read against.
  if (hasText) blocked = ownBlock ?? blocked

  // Judge the text a person sees: a span inside a link can set its own colour,
  // and sit on a fill of its own. Every run that is styled apart is read.
  const text = textHolder === null ? style : getComputedStyle(textHolder)
  // What the letters are painted in: the text fill colour where one is set,
  // and for text inside an SVG its `fill`.
  const inkOf = (holder: Element): string => {
    const s = getComputedStyle(holder)
    if (holder instanceof SVGElement && !(holder instanceof SVGSVGElement)) {
      if (!/^(rgb|color|oklch|oklab|lab|lch)/.test(s.fill))
        unread ??= 'its text is inside an SVG and is not filled with a plain colour'
      return rgb(s.fill)
    }
    return rgb(s.getPropertyValue('-webkit-text-fill-color') || s.color)
  }
  const runs: Run[] = []
  for (const { holder, at } of holders) {
    const s = getComputedStyle(holder)
    const ink = inkOf(holder)
    const beneath: string[] = []
    for (let n: Element | null = holder; n; n = n === el ? null : above(n)) {
      const c = getComputedStyle(n)
      const clip = c.backgroundClip + c.getPropertyValue('-webkit-background-clip')
      // Letters cut out of a gradient or picture have no one colour.
      if (clip.includes('text') && !opaque(ink))
        unread ??= 'its text is filled by its background (background-clip: text), not by a colour'
      if (n === el) break
      // Fading done on the span that holds the text, not on the control.
      if (filtered(n)) unread ??= 'its text has a filter, which changes its colours as painted'
      if (Number(c.opacity) < 1) blocked ??= 'its text is partly transparent (opacity)'
      if (pseudoFill(n)) pseudoPaint = true
      const drawn = picture(c, (n as HTMLElement).offsetWidth, (n as HTMLElement).offsetHeight)
      if (drawn.blocks) blocked ??= 'its text sits on a background image or gradient'
      if (drawn.fill !== null) beneath.push(drawn.fill)
      if (!transparent(fillOf(c))) beneath.push(fillOf(c))
    }
    const places = ((
      window as unknown as {
        __a11yInteractionsRuns?: { seen: WeakMap<Element, number>; next: number }
      }
    ).__a11yInteractionsRuns ??= { seen: new WeakMap(), next: 1 })
    if (!places.seen.has(holder)) places.seen.set(holder, places.next++)
    runs.push({
      color: ink,
      fontSize: parseFloat(s.fontSize),
      fontWeight: Number(s.fontWeight) || 400,
      under: beneath,
      key: String(places.seen.get(holder)),
    })
    // What is painted under the letters, top first. Anything there that is
    // not the text's own ancestor (a sibling laid behind it, a child that
    // fills the control, a picture) is something no ancestor's style reports.
    const chain = new Set<Element>()
    for (let n: Element | null = holder; n; n = above(n)) chain.add(n)
    const y = at.top + at.height / 2
    // Whether an element puts paint of its own on the page.
    const paints = (node: Element): boolean => {
      if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
      const s2 = getComputedStyle(node)
      const replaced =
        node instanceof SVGElement ||
        ['IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'OBJECT', 'EMBED', 'IFRAME'].includes(node.tagName)
      return replaced || !transparent(fillOf(s2)) || s2.backgroundImage !== 'none'
    }
    for (const x of [at.left + at.width * 0.25, at.left + at.width * 0.75]) {
      if (blocked !== null) break
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue
      const stack = document.elementsFromPoint(x, y)
      // Text the pointer passes through is not in the stack: then everything
      // in it that is not inside the text's own element is looked at.
      const from = stack.indexOf(holder)
      for (const below of stack.slice(from + 1)) {
        if (chain.has(below)) {
          if (opaque(fillOf(getComputedStyle(below)))) break
          continue
        }
        if (holder.contains(below)) continue
        if (paints(below)) {
          blocked = 'something that is not one of its ancestors is painted behind its text'
          break
        }
      }
      // A layer the pointer passes through (`pointer-events: none`, as
      // decorative fills are often written) is not in that stack either:
      // those are found by where they are.
      for (const layer of through) {
        if (blocked !== null) break
        if (chain.has(layer) || holder.contains(layer)) continue
        const r = layer.getBoundingClientRect()
        if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) continue
        if (paints(layer))
          blocked = 'something that is not one of its ancestors is painted behind its text'
      }
    }
  }
  // A fill drawn by the pseudo-element of something beside the text, where
  // that something lies over the text.
  const first = holders[0]?.at
  if (hasText && !pseudoPaint && first) {
    const x = first.left + first.width / 2
    const y = first.top + first.height / 2
    pseudoPaint = nearby.some((n) => {
      const r = n.getBoundingClientRect()
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom && pseudoFill(n)
    })
  }
  if (hasText && pseudoPaint) blocked ??= 'a pseudo-element paints a fill behind its text'
  const under = runs[0]?.under ?? []
  // Hiding the letters to read what is behind them does not work inside an SVG.
  if (blocked !== null && holders.some((h) => h.holder instanceof SVGElement))
    unread ??= 'its text is inside an SVG, over something its styles do not describe'

  const sidesOf = (s: CSSStyleDeclaration): Side[] =>
    ['top', 'right', 'bottom', 'left'].map((name) => ({
      width: parseFloat(s.getPropertyValue(`border-${name}-width`)) || 0,
      style: s.getPropertyValue(`border-${name}-style`),
      color: rgb(s.getPropertyValue(`border-${name}-color`)),
    }))
  const outlineOf = (s: CSSStyleDeclaration): Measurement['outline'] => ({
    width: parseFloat(s.outlineWidth) || 0,
    style: s.outlineStyle,
    color: rgb(s.outlineColor),
    offset: parseFloat(s.outlineOffset) || 0,
  })

  // How the elements beside a control and its parent are drawn, for seeing
  // whether a state of the control shows on one of them.
  const besideOf = (): string =>
    [el.previousElementSibling, el.nextElementSibling, above(el)]
      .map((n) => {
        if (!n) return ''
        const s = getComputedStyle(n)
        return [
          s.outlineStyle,
          s.outlineWidth,
          s.outlineColor,
          s.boxShadow,
          s.borderTopColor,
          s.borderBottomColor,
          s.borderTopWidth,
          s.borderBottomWidth,
          s.backgroundColor,
          s.backgroundImage,
          s.color,
          s.textDecorationLine,
        ].join(' ')
      })
      .join('|')

  // A tick box or radio button that is itself invisible (clipped away, or
  // transparent over a box drawn on its label) shows its states on its label.
  const toggle = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')
  const ownRect = el.getBoundingClientRect()
  const unseen =
    toggle &&
    (Number(style.opacity) === 0 || clippedAway(style) || ownRect.width <= 1 || ownRect.height <= 1)
  const proxies: Proxy[] = []
  const proxyParts: string[] = []
  if (toggle) {
    // The label, and anything inside it other than the tick box itself: a
    // custom box is often a sibling of the hidden input within its label,
    // and draws the focus ring there.
    const standIns = Array.from(el.labels ?? []).flatMap((label) => [
      label,
      ...Array.from(label.querySelectorAll('*')).filter((n) => n !== el && !n.contains(el)),
    ])
    for (const standIn of standIns) {
      for (const which of [null, '::before', '::after']) {
        const s = getComputedStyle(standIn, which)
        if (which !== null && (s.content === 'none' || s.content === 'normal')) continue
        proxies.push({ border: sidesOf(s), outline: outlineOf(s), boxShadow: rgbIn(s.boxShadow) })
        proxyParts.push(
          [
            s.color,
            s.backgroundColor,
            s.borderTopColor,
            s.borderTopWidth,
            s.outlineStyle,
            s.outlineColor,
            s.outlineWidth,
            s.boxShadow,
            s.textDecorationLine,
          ].join(','),
        )
      }
    }
  }
  const field =
    (el instanceof HTMLInputElement && !['button', 'submit', 'reset', 'image'].includes(el.type)) ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  const current = el.getAttribute('aria-current')
  const quiet =
    field ||
    (current !== null && current !== 'false') ||
    el.getAttribute('aria-selected') === 'true'

  const props = (s: CSSStyleDeclaration): string =>
    [
      s.color,
      s.backgroundColor,
      s.backgroundImage,
      s.backgroundSize,
      s.borderTopColor,
      s.borderBottomColor,
      s.textDecorationLine,
      s.textDecorationThickness,
      s.textDecorationColor,
      s.outlineStyle,
      s.outlineColor,
      s.boxShadow,
      s.opacity,
      s.transform,
      s.filter,
      s.visibility,
    ].join(',')
  const parts: string[] = [...proxyParts]
  let innerUnderline = style.textDecorationLine.includes('underline')
  const pseudo = (node: Element): void => {
    for (const which of ['::before', '::after']) {
      const p = getComputedStyle(node, which)
      if (p.content !== 'none' && p.content !== 'normal')
        parts.push(`${which}:${p.content}:${props(p)}`)
    }
  }
  // The control's own background images: a gradient underline that draws in.
  if (style.backgroundImage !== 'none')
    parts.push([style.backgroundImage, style.backgroundSize, style.backgroundPosition].join(' '))
  parts.push(style.filter)
  pseudo(el)
  // A hover style on a wrapper (a card that outlines itself when its link is
  // hovered) is a visible change too: :hover applies to ancestors.
  for (let up = above(el), i = 0; up && i < 2; up = above(up), i++) {
    const u = getComputedStyle(up)
    parts.push(
      [u.backgroundColor, u.borderTopColor, u.borderBottomColor, u.boxShadow, u.outlineStyle].join(
        ',',
      ),
    )
  }
  for (const child of Array.from(el.querySelectorAll('*')).slice(0, 50)) {
    const c = getComputedStyle(child)
    parts.push(props(c))
    pseudo(child)
    if (c.textDecorationLine.includes('underline') && child.textContent.trim() !== '')
      innerUnderline = true
  }

  let active = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement

  // Is any of the control in view? Nine points across it are tried; a point
  // counts as showing unless something unrelated to the control is on top.
  const seenBox = (unseen ? el.labels?.[0] : undefined) ?? el
  const area = seenBox.getBoundingClientRect()
  let hiddenBy: string | null = null
  let showing = false
  for (const fx of [0.1, 0.5, 0.9]) {
    for (const fy of [0.1, 0.5, 0.9]) {
      const x = area.left + area.width * fx
      const y = area.top + area.height * fy
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
        hiddenBy ??= 'the edge of the window'
        continue
      }
      let hit = document.elementFromPoint(x, y)
      while (hit?.shadowRoot) {
        const inner = hit.shadowRoot.elementFromPoint(x, y)
        if (!inner || inner === hit) break
        hit = inner
      }
      let related = hit === null
      for (let n: Element | null = hit; n && !related; n = above(n)) related = n === seenBox
      // Something else is at this point. If an ancestor that clips what
      // overflows it ends before here, this part of the control is cut off
      // (a link inside a panel collapsed to no height).
      if (!related) {
        let cut: Element | null = null
        // A fixed element is not clipped by what it sits inside, and the
        // page itself scrolls rather than clips.
        const free = (n: Element): boolean => getComputedStyle(n).position === 'fixed'
        for (let n = free(seenBox) ? null : above(seenBox); n && !cut; n = above(n)) {
          if (n === document.body || n === document.documentElement) break
          const s = getComputedStyle(n)
          if (free(n)) break
          // What `clip-path` cuts away cannot be hit, so when the thing at
          // this point is outside an ancestor that has one, that ancestor
          // has cut this part of the control off.
          if (s.clipPath !== 'none' && hit && !n.contains(hit)) {
            cut = n
            break
          }
          if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
          const r = n.getBoundingClientRect()
          if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) cut = n
        }
        if (cut) {
          const classes = Array.from(cut.classList)
            .map((c) => `.${c}`)
            .join('')
          const name = cut.id ? `#${cut.id}` : `${cut.tagName.toLowerCase()}${classes}`
          hiddenBy ??= `the edge of ${name}, which clips it`
          continue
        }
      }
      for (let n: Element | null = seenBox; n && !related; n = above(n)) related = n === hit
      if (related) showing = true
      else if (hit) {
        // Name the fixed or sticky thing it belongs to (the header), not
        // whichever of its children happens to be on top (a button in it).
        let cover: Element = hit
        for (let n: Element | null = hit; n; n = above(n)) {
          const position = getComputedStyle(n).position
          if (position === 'fixed' || position === 'sticky') {
            cover = n
            break
          }
        }
        const classes = Array.from(cover.classList)
          .map((c) => `.${c}`)
          .join('')
        hiddenBy ??= cover.id ? `#${cover.id}` : `${cover.tagName.toLowerCase()}${classes}`
      }
    }
  }
  if (showing || area.width === 0 || area.height === 0) hiddenBy = null

  return {
    inner: parts.join('|'),
    innerUnderline,
    // The layout box, which a transform (a hover "lift") does not move.
    box: layoutBox(el),
    hasText,
    color: runs[0]?.color ?? rgb(text.getPropertyValue('-webkit-text-fill-color') || text.color),
    fontSize: parseFloat(text.fontSize),
    fontWeight: Number(text.fontWeight) || 400,
    underline: style.textDecorationLine.includes('underline'),
    decoration: [
      style.textDecorationThickness,
      style.textDecorationColor,
      style.textDecorationStyle,
      style.textUnderlineOffset,
    ].join(' '),
    background: unseen
      ? 'rgba(0, 0, 0, 0)'
      : (picture(style, el.offsetWidth, el.offsetHeight).fill ?? fillOf(style)),
    under,
    behind,
    blocked,
    unread,
    runs,
    sampled: false,
    pixels: null,
    // What an invisible tick box would paint is never seen.
    border: unseen ? [] : sidesOf(style),
    outline: unseen
      ? { width: 0, style: 'none', color: 'transparent', offset: 0 }
      : outlineOf(style),
    boxShadow: unseen ? 'none' : rgbIn(style.boxShadow),
    transform: style.transform,
    opacity: unseen ? '1' : style.opacity,
    quiet,
    proxies,
    // With the element's type in the selector: on a page with no doctype, a
    // bare `:hover` or `:active` matches links only.
    hovered: el.matches(`${CSS.escape(el.localName)}:hover`),
    focused: active === el,
    pressed: el.matches(`${CSS.escape(el.localName)}:active`),
    hiddenBy,
    clipped: !shown(el) && !((el as HTMLInputElement).labels?.length ?? 0),
    beside: shown(el) ? '' : besideOf(),
  }
}

/**
 * Scrolls a stamped control into view and finds a point to rest the pointer
 * on that is over no control. Returns the control's centre and that point in
 * viewport coordinates, or null when the stamp has gone.
 */
export function aimInPage(args: { stamp: string; value: string; include: string }): {
  centre: { x: number; y: number }
  away: { x: number; y: number }
  onScreen: boolean
  /** Whether the control itself is what the pointer would meet at `centre`. */
  reached: boolean
} | null {
  // Stamped controls can sit inside open shadow roots, which a query from the
  // document does not reach.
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
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
  // The parent as painted: a slotted node sits in its slot, and the top of a
  // shadow root sits in its host.
  const above = (n: Element): Element | null => {
    if (n.assignedSlot) return n.assignedSlot
    if (n.parentElement) return n.parentElement
    const root = n.getRootNode()
    return root instanceof ShadowRoot ? root.host : null
  }
  // The innermost element at a point, looking inside open shadow roots.
  const under = (p: { x: number; y: number }): Element | null => {
    let hit = document.elementFromPoint(p.x, p.y)
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(p.x, p.y)
      if (!inner || inner === hit) break
      hit = inner
    }
    return hit
  }
  const rect = el.getBoundingClientRect()
  const w = document.documentElement.clientWidth
  const h = document.documentElement.clientHeight
  const candidates = [
    { x: 1, y: 1 },
    { x: w - 2, y: 1 },
    { x: 1, y: h - 2 },
    { x: w - 2, y: h - 2 },
  ]
  const away = candidates.find((p) => !under(p)?.closest(args.include)) ?? { x: 1, y: 1 }
  // Off the page or clipped to a pixel, as a skip link is until it has focus:
  // nobody can point at it, so it is not hovered.
  const own = getComputedStyle(el)
  const clipped =
    own.clipPath.startsWith('inset(50%') || own.getPropertyValue('clip').startsWith('rect(0')
  const onScreen =
    rect.width > 1 &&
    rect.height > 1 &&
    !clipped &&
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < w &&
    rect.top < h
  // A link that wraps has a box per line, and the middle of its whole box can
  // fall on the words between them: aim at the middle of a line box that the
  // pointer would actually reach.
  const middle = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
  const reachable = Array.from(el.getClientRects())
    .filter((r) => r.width > 1 && r.height > 1)
    .map(middle)
    .find((p) => {
      for (let n = under(p); n; n = above(n)) if (n === el) return true
      return false
    })
  return {
    centre: reachable ?? middle(rect),
    away,
    onScreen,
    reached: reachable !== undefined,
  }
}

/** Waits for style changes and any finite animations or transitions to finish. */
export async function settleInPage(timeout: number): Promise<void> {
  const frame = () =>
    new Promise<void>((r) => {
      requestAnimationFrame(() => {
        r()
      })
    })
  await frame()
  // Asking for the animations brings styles up to date, so a transition the
  // state has just set off is already in the list.
  const running = document
    .getAnimations()
    .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity)
  if (running.length > 0) {
    await Promise.race([
      Promise.all(running.map((a) => a.finished.catch(() => undefined))),
      new Promise((r) => setTimeout(r, timeout)),
    ])
    await frame()
  }
  // A page that scrolls smoothly is still bringing a focused control into
  // view: wait until it has stopped where it is going.
  const place = (): string => {
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    const box = active?.getBoundingClientRect()
    return [scrollX, scrollY, box?.left, box?.top].join(',')
  }
  const until = performance.now() + timeout
  let last = place()
  let still = 0
  while (still < 2 && performance.now() < until) {
    await frame()
    const now = place()
    still = now === last ? still + 1 : 0
    last = now
  }
}

/**
 * Turns on or off a listener that stops a click before the page sees it, so
 * the gate can hold the pointer down on a control and let go without
 * following a link or pressing a button.
 */
export function swallowClicksInPage(on: boolean): void {
  const key = '__a11yInteractionsSwallow'
  const holder = window as unknown as Record<string, EventListener | undefined>
  const existing = holder[key]
  if (existing) {
    for (const type of ['click', 'auxclick', 'dragstart']) {
      window.removeEventListener(type, existing, true)
    }
    holder[key] = undefined
  }
  if (!on) return
  const swallow: EventListener = (event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  holder[key] = swallow
  for (const type of ['click', 'auxclick', 'dragstart']) {
    window.addEventListener(type, swallow, true)
  }
}
