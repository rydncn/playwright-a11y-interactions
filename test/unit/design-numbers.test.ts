/**
 * The ratios the acceptance criteria quote, checked from first principles, so
 * a criterion can't demand a number the fixture's colours don't produce. This
 * is deliberately its own small WCAG 2 calculation, not the library's: the
 * library's contrast module is checked against these numbers, not the other
 * way round.
 */
import { describe, expect, it } from 'vitest'

const channel = (hex: string, i: number): number => {
  const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string): number =>
  0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2)
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
const over = (fg: string, alpha: number, bg: string): string =>
  '#' +
  [0, 1, 2]
    .map((i) => {
      const f = parseInt(fg.slice(1 + i * 2, 3 + i * 2), 16)
      const b = parseInt(bg.slice(1 + i * 2, 3 + i * 2), 16)
      return Math.round(f * alpha + b * (1 - alpha))
        .toString(16)
        .padStart(2, '0')
    })
    .join('')

describe('the numbers in the acceptance criteria', () => {
  it('AC4: #9a9a9a on white is 2.81:1, and #949494 is 3.03:1', () => {
    expect(ratio('#9a9a9a', '#ffffff')).toBeCloseTo(2.81, 2)
    expect(ratio('#949494', '#ffffff')).toBeCloseTo(3.03, 2)
  })

  it('AC5: #f5f5f5 on white is 1.09:1, and #ffe784 on #ffc72c is 1.26:1', () => {
    expect(ratio('#f5f5f5', '#ffffff')).toBeCloseTo(1.09, 2)
    expect(ratio('#ffe784', '#ffc72c')).toBeCloseTo(1.26, 2)
  })

  it('AC6: 15% white over #0f1424 is #333745, and #6b7290 on it is 2.50:1', () => {
    const card = over('#ffffff', 0.15, '#0f1424')
    expect(card).toBe('#333745')
    expect(ratio('#6b7290', card)).toBeCloseTo(2.5, 2)
    expect(ratio('#6b7290', '#ffffff')).toBeCloseTo(4.74, 2)
    expect(ratio('#6b7290', '#0f1424')).toBeCloseTo(3.87, 2)
  })

  it('AC51 and AC59: #eeeeee on white is 1.16:1, and #999999 is 2.85:1', () => {
    expect(ratio('#eeeeee', '#ffffff')).toBeCloseTo(1.16, 2)
    expect(ratio('#999999', '#ffffff')).toBeCloseTo(2.85, 2)
  })

  it('AC67: #595959 at four fifths strength on white is about 4.3:1, and 7:1 at full', () => {
    expect(ratio(over('#595959', 0.8, '#ffffff'), '#ffffff')).toBeCloseTo(4.3, 1)
    expect(ratio('#595959', '#ffffff')).toBeCloseTo(7, 1)
    expect(ratio(over('#1a1a2e', 0.8, '#ffffff'), '#ffffff')).toBeGreaterThan(4.5)
  })

  it('AC68: #aaaaaa on white is 2.32:1, and #cccccc is 1.61:1', () => {
    expect(ratio('#aaaaaa', '#ffffff')).toBeCloseTo(2.32, 2)
    expect(ratio('#cccccc', '#ffffff')).toBeCloseTo(1.61, 2)
  })

  it('AC69: #fafafa against white is 1.04:1, and #c8c8c8 is between 1.5:1 and 3:1', () => {
    expect(ratio('#fafafa', '#ffffff')).toBeCloseTo(1.04, 2)
    expect(ratio('#c8c8c8', '#ffffff')).toBeGreaterThan(1.5)
    expect(ratio('#c8c8c8', '#ffffff')).toBeLessThan(3)
  })

  it('AC10: #4b5268 on #0f1424 is 2.36:1', () => {
    expect(ratio('#4b5268', '#0f1424')).toBeCloseTo(2.36, 2)
  })
})
