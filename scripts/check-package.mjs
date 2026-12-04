#!/usr/bin/env node
// AC63: the package as a user gets it. Builds and packs it, installs the
// tarball into two fresh projects (one with "type": "module", one without,
// which is what Playwright's own starter gives) and runs the README's first
// test in each, in Chromium, against a fixture page. The acceptance tests
// import src, so nothing else checks what is published.
//
// Usage: node scripts/check-package.mjs (after `npm ci` and a browser install)

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(import.meta.dirname, '..')
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit' })

const work = mkdtempSync(join(tmpdir(), 'packed-'))
try {
  run('npm', ['run', 'build'], root)
  run('npm', ['pack', '--pack-destination', work], root)
  const tarball = readdirSync(work).find((f) => f.endsWith('.tgz'))
  if (!tarball) throw new Error('npm pack wrote no tarball')

  const good = pathToFileURL(join(root, 'test', 'fixtures', 'ac13-good.html')).href
  const broken = pathToFileURL(join(root, 'test', 'fixtures', 'ac4-text-contrast.broken.html')).href
  // The README's first test, pointed at a page that passes and one that fails.
  const spec = `import { expect, test } from '@playwright/test'
import { assertStates } from 'playwright-a11y-interactions'

test('hover and focus states hold', async ({ page }) => {
  await page.goto(${JSON.stringify(good)})
  const report = await assertStates(page, { themes: ['light', 'dark'] })
  expect(report.checked.length).toBe(4)
})

test('a broken state fails with a report', async ({ page }) => {
  await page.goto(${JSON.stringify(broken)})
  await expect(assertStates(page)).rejects.toThrow(/text-contrast/)
})
`
  for (const type of ['module', undefined]) {
    const project = join(work, type ?? 'default')
    const modules = join(project, 'node_modules')
    const installed = join(modules, 'playwright-a11y-interactions')
    mkdirSync(installed, { recursive: true })
    run('tar', ['-xzf', join(work, tarball), '-C', installed, '--strip-components=1'], work)
    // Playwright itself is the one already installed here, not downloaded again.
    mkdirSync(join(modules, '@playwright'))
    for (const name of ['@playwright/test', 'playwright', 'playwright-core']) {
      symlinkSync(join(root, 'node_modules', name), join(modules, name), 'dir')
    }
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({ name: 'consumer', private: true, ...(type ? { type } : {}) }),
    )
    writeFileSync(join(project, 'states.spec.ts'), spec)
    console.log(`\n== a project with ${type ? `"type": "${type}"` : 'no "type" field'}`)
    run(
      process.execPath,
      [join(root, 'node_modules', '@playwright', 'test', 'cli.js'), 'test'],
      project,
    )
  }
  console.log('\nThe packed package imports and runs in both kinds of project.')
} finally {
  rmSync(work, { recursive: true, force: true })
}
