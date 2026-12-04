/**
 * WCAG 2.2 contrast, and the colour arithmetic it needs: reading the colours
 * getComputedStyle returns, and compositing semi-transparent layers (ADR 0004).
 * Pure: nothing here touches a page.
 */

/** A colour in sRGB, channels 0 to 255 and alpha 0 to 1. */
export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

const clampAlpha = (a: number): number => Math.min(1, Math.max(0, a))

function fail(value: string): never {
  throw new Error(`playwright-a11y-interactions cannot read the colour "${value}"`)
}

function numbers(body: string, value: string): number[] {
  const parts = body
    .replace('/', ' ')
    .split(/[\s,]+/)
    .filter((p) => p.length > 0)
  return parts.map((p) => {
    const n = p.endsWith('%') ? Number(p.slice(0, -1)) / 100 : Number(p)
    if (!Number.isFinite(n)) fail(value)
    return n
  })
}

/**
 * Reads `rgb()`, `rgba()`, `color(srgb …)`, hex and `transparent`. Any other
 * form throws, so a colour the gate cannot read is never silently treated as
 * a pass.
 */
export function parseColour(value: string): Rgba {
  const v = value.trim().toLowerCase()
  if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }

  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(v)
  if (hex?.[1] !== undefined) {
    const h = hex[1]
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: hex[2] === undefined ? 1 : parseInt(hex[2], 16) / 255,
    }
  }

  const rgb = /^rgba?\((.*)\)$/.exec(v)
  if (rgb?.[1] !== undefined) {
    const n = numbers(rgb[1], value)
    if (n.length !== 3 && n.length !== 4) fail(value)
    const [r, g, b, a = 1] = n as [number, number, number, number?]
    return { r, g, b, a: clampAlpha(a) }
  }

  const srgb = /^color\(srgb\s+(.*)\)$/.exec(v)
  if (srgb?.[1] !== undefined) {
    const n = numbers(srgb[1], value)
    if (n.length !== 3 && n.length !== 4) fail(value)
    const [r, g, b, a = 1] = n as [number, number, number, number?]
    return { r: r * 255, g: g * 255, b: b * 255, a: clampAlpha(a) }
  }

  return fail(value)
}

/** `top` laid over an opaque `bottom`. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number): number => t * top.a + b * (1 - top.a)
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 }
}

const round = (c: Rgba): Rgba => ({
  r: Math.round(c.r),
  g: Math.round(c.g),
  b: Math.round(c.b),
  a: 1,
})

/**
 * The opaque colour seen through `layers`, ordered from the control outwards,
 * over `base` (the canvas). Layers beyond the first opaque one are hidden by
 * it and ignored. Channels are rounded to whole numbers, as a browser paints.
 */
export function composite(layers: Rgba[], base: Rgba): Rgba {
  const firstOpaque = layers.findIndex((l) => l.a >= 1)
  const opaque = layers[firstOpaque] ?? base
  const above = firstOpaque === -1 ? layers : layers.slice(0, firstOpaque)
  const colour = above.reduceRight<Rgba>((under, layer) => over(layer, under), { ...opaque, a: 1 })
  return round(colour)
}

function luminance(c: Rgba): number {
  const channel = (v: number): number => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
}

/**
 * The WCAG 2.2 contrast ratio of `foreground` on an opaque `background`,
 * unrounded so a ratio just under a threshold still fails it. A
 * semi-transparent foreground is composited over the background first.
 */
export function contrast(foreground: Rgba, background: Rgba): number {
  if (background.a < 1) {
    throw new Error(
      'playwright-a11y-interactions needs an opaque background to measure contrast; composite it first',
    )
  }
  const fg = foreground.a < 1 ? round(over(foreground, background)) : foreground
  const [hi, lo] = [luminance(fg), luminance(background)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
