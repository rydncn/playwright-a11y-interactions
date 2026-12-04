import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

const fixtures = join(import.meta.dirname, '..', 'fixtures')

/** Opens a fixture page from disk, as it is: nothing in it is faked (ADR 0003). */
export async function open(page: Page, name: string): Promise<void> {
  await page.goto(pathToFileURL(join(fixtures, name)).href)
}
