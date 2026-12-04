/**
 * AC64: every test the README tells a reader to copy raises Playwright's
 * 30-second timeout, because the gate visits every control and a page of a
 * hundred takes longer than that.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const readme = readFileSync(join(import.meta.dirname, '..', '..', 'README.md'), 'utf8')
const blocks = [...readme.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1] ?? '')

describe('the README', () => {
  it('AC64: every test it shows that runs the gate sets a longer timeout', () => {
    const tests = blocks.filter((b) => /\btest\(/.test(b) && /\b(assert|check)States\(/.test(b))
    expect(tests.length).toBeGreaterThanOrEqual(2)
    for (const block of tests) expect(block).toMatch(/test\.setTimeout\(\d/)
  })

  it('AC64: it says how long to allow', () => {
    expect(readme).toMatch(/## Add it to an existing site[\s\S]*### How long it takes/)
  })
})
