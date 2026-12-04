import { describe, expect, it } from 'vitest'
import { composite, contrast, parseColour, type Rgba } from '../../src/contrast.js'

const hex = (h: string): Rgba => parseColour(h)

describe('parseColour', () => {
  it('reads rgb() and rgba(), as getComputedStyle returns them', () => {
    expect(parseColour('rgb(26, 26, 46)')).toStrictEqual({ r: 26, g: 26, b: 46, a: 1 })
    expect(parseColour('rgba(255, 255, 255, 0.15)')).toStrictEqual({
      r: 255,
      g: 255,
      b: 255,
      a: 0.15,
    })
    expect(parseColour('rgba(0, 0, 0, 0)')).toStrictEqual({ r: 0, g: 0, b: 0, a: 0 })
  })

  it('reads the space-separated rgb() form', () => {
    expect(parseColour('rgb(26 26 46 / 0.5)')).toStrictEqual({ r: 26, g: 26, b: 46, a: 0.5 })
  })

  it('reads color(srgb …), which Chromium returns for some colours', () => {
    expect(parseColour('color(srgb 1 0.5 0)')).toStrictEqual({ r: 255, g: 127.5, b: 0, a: 1 })
    expect(parseColour('color(srgb 1 1 1 / 0.15)')).toStrictEqual({
      r: 255,
      g: 255,
      b: 255,
      a: 0.15,
    })
  })

  it('reads hex, which the fixtures and tests use', () => {
    expect(parseColour('#1a1a2e')).toStrictEqual({ r: 26, g: 26, b: 46, a: 1 })
    expect(parseColour('transparent')).toStrictEqual({ r: 0, g: 0, b: 0, a: 0 })
  })

  it('throws on a colour it cannot read, rather than guessing', () => {
    expect(() => parseColour('oklch(0.5 0.1 200)')).toThrow(/oklch/)
    expect(() => parseColour('rgb(1, 2)')).toThrow()
    expect(() => parseColour('')).toThrow()
  })
})

describe('composite', () => {
  it('lays semi-transparent layers over an opaque base, innermost first', () => {
    const result = composite([hex('rgba(255, 255, 255, 0.15)')], hex('#0f1424'))
    expect(result).toStrictEqual(hex('#333745'))
  })

  it('stops at the first opaque layer', () => {
    const result = composite(
      [hex('rgba(0, 0, 0, 0)'), hex('#ffc72c'), hex('#000000')],
      hex('#ffffff'),
    )
    expect(result).toStrictEqual(hex('#ffc72c'))
  })

  it('stacks several layers in order', () => {
    // 50% black over 50% white over red: inner over (outer over base).
    const result = composite(
      [hex('rgba(0, 0, 0, 0.5)'), hex('rgba(255, 255, 255, 0.5)')],
      hex('#ff0000'),
    )
    expect(result).toStrictEqual({ r: 128, g: 64, b: 64, a: 1 })
  })

  it('returns the base when every layer is transparent', () => {
    expect(composite([hex('transparent')], hex('#ffffff'))).toStrictEqual(hex('#ffffff'))
  })
})

describe('contrast', () => {
  it.each([
    ['#9a9a9a', '#ffffff', 2.81],
    ['#949494', '#ffffff', 3.03],
    ['#f5f5f5', '#ffffff', 1.09],
    ['#ffe784', '#ffc72c', 1.26],
    ['#6b7290', '#333745', 2.5],
    ['#4b5268', '#0f1424', 2.36],
    ['#000000', '#ffffff', 21],
  ])('%s on %s is %s:1, to two places', (fg, bg, expected) => {
    expect(contrast(hex(fg), hex(bg))).toBeCloseTo(expected, 2)
  })

  it('is not rounded, so a ratio just under a threshold still fails it', () => {
    // #767676 on white is 4.54:1; #777777 is 4.48:1, which rounds to 4.5 but fails.
    expect(contrast(hex('#777777'), hex('#ffffff'))).toBeLessThan(4.5)
    expect(contrast(hex('#767676'), hex('#ffffff'))).toBeGreaterThan(4.5)
  })

  it('is the same either way round', () => {
    expect(contrast(hex('#ffffff'), hex('#9a9a9a'))).toBe(contrast(hex('#9a9a9a'), hex('#ffffff')))
  })

  it('composites a semi-transparent foreground over the background first', () => {
    // 50% black over white is #808080: 3.95:1 against white.
    expect(contrast(hex('rgba(0, 0, 0, 0.5)'), hex('#ffffff'))).toBeCloseTo(3.95, 2)
  })

  it('refuses a background that is not opaque', () => {
    expect(() => contrast(hex('#000000'), hex('rgba(255, 255, 255, 0.5)'))).toThrow(/opaque/)
  })
})
