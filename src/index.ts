import type { Page } from '@playwright/test'
import { STAMP, discoverInPage, settleInPage, unstampInPage } from './measure.js'
import { allow, format, group, suggest } from './report.js'
import { dismissInPage, type Dismissed } from './dismiss.js'

export type { Dismissed } from './dismiss.js'
import { checkActive, checkFocus, checkHover, rest } from './states.js'

/** A state the gate can put a control into. */
export type State = 'hover' | 'focus' | 'active'

/** A theme: a name, and how to switch the page into it. */
export type Theme =
  'light' | 'dark' | 'forced-colors' | { name: string; apply: (page: Page) => Promise<void> }

export type FaultKind =
  | 'text-contrast'
  | 'edge-contrast'
  | 'focus-contrast'
  | 'focus-obscured'
  | 'no-change'
  | 'not-same-element'
  | 'repaint'
  | 'no-underline'
  | 'too-few'
  | 'not-checked'

export interface Fault {
  kind: FaultKind
  theme: string
  state: State
  /** A selector that finds the control again: its id, or its tag and classes. */
  selector: string
  /** The control's accessible name or text, cut to 40 characters. */
  label: string
  /** What was wrong, in a sentence a person can act on. */
  detail: string
  /** Set on advice: worth knowing, but not a WCAG failure, and it fails nothing. */
  advice?: true
  /** The contrast measured, for the contrast kinds, to two decimal places. */
  ratio?: number
}

export interface Group {
  kind: FaultKind
  theme: string
  state: State
  selector: string
  count: number
  example: Fault
}

/**
 * A fault that is known about and should not fail the run for now. It matches
 * on kind and selector, and on theme and state when it names them. The
 * selector is a CSS selector, matched against the control itself (`.tag`
 * matches a control with `class="tag big"`); the selector a fault prints
 * always matches that fault.
 */
export interface Allowance {
  kind: FaultKind
  selector: string
  theme?: string
  state?: State
  /** Why it is allowed, and ideally where the work to fix it is tracked. */
  reason: string
}

export interface Report {
  url: string
  checked: { theme: string; state: State; count: number }[]
  /** The faults that fail the run. */
  faults: Fault[]
  /** `faults`, grouped. */
  groups: Group[]
  /**
   * Findings worth knowing that WCAG does not count as failures: a labelled
   * control whose edge fades, a faint focus ring that is the browser's own.
   * They never fail `assertStates`.
   */
  advice: Fault[]
  /** Faults set aside by an allowance. */
  allowed: Fault[]
  /** Allowances that matched nothing: the fault is fixed, or the selector has changed. */
  unused: Allowance[]
  /** What was closed before checking, when `dismiss` asked for it. */
  dismissed: Dismissed[]
}

export interface Options {
  themes?: Theme[]
  states?: State[]
  /** Fail with a `too-few` fault when fewer controls than this were checked. */
  minimum?: number
  /** Which elements count as controls. */
  include?: string
  /** House rules, off by default. */
  rules?: {
    /** Hover must not repaint the fill or border. */
    noRepaint?: boolean
    /** Hover must show an underline. */
    hoverUnderline?: boolean
    /** Hover must change something visible. WCAG does not ask for this. */
    hoverChange?: boolean
  }
  /** Known faults to set aside, so the gate can be switched on before they are fixed. */
  allow?: Allowance[]
  /**
   * Close what sits over the page before checking it. `true` closes cookie
   * notices, refusing where it can; a list of selectors clicks those first.
   * Off by default: the page is checked as a visitor first meets it.
   */
  dismiss?: boolean | string[]
}

/** Every element a person can point at or tab to, by default (AC1). */
const DEFAULT_INCLUDE = [
  'a[href]',
  'area[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
].join(', ')

/**
 * Puts every control on the page into each state, in each theme, and reports
 * what failed. Hover uses the real pointer and focus uses Tab (ADR 0001). The
 * page is left as it was found: stamps removed, nothing focused, the pointer
 * off every control and the scroll position and colour scheme restored.
 */
export async function checkStates(page: Page, options: Options = {}): Promise<Report> {
  const themes = (options.themes ?? ['light']).map(theme)
  const states = options.states ?? ['hover', 'focus']
  const minimum = options.minimum ?? 1
  const include = options.include ?? DEFAULT_INCLUDE
  const rules = {
    noRepaint: options.rules?.noRepaint ?? false,
    hoverUnderline: options.rules?.hoverUnderline ?? false,
    hoverChange: options.rules?.hoverChange ?? false,
  }

  const start = await page.evaluate(() => ({
    x: window.scrollX,
    y: window.scrollY,
    dark: matchMedia('(prefers-color-scheme: dark)').matches,
    forced: matchMedia('(forced-colors: active)').matches,
  }))

  const dismissed: Dismissed[] = []
  const dismiss = async (first: boolean): Promise<void> => {
    if (options.dismiss === undefined || options.dismiss === false) return
    const extra = options.dismiss === true ? [] : options.dismiss
    // A notice can open a second layer: look up to three times.
    for (let round = 0; round < 3; round++) {
      const closed = await page.evaluate(dismissInPage, {
        extra: first && round === 0 ? extra : [],
        notices: true,
      })
      const fresh = closed.filter(
        (c) => !dismissed.some((d) => d.notice === c.notice && d.clicked === c.clicked),
      )
      dismissed.push(...fresh)
      if (!fresh.some((c) => c.clicked !== null)) break
      await page.evaluate(settleInPage, 3000)
    }
  }
  await dismiss(true)

  const checked: Report['checked'] = []
  const faults: Fault[] = []
  let applied: ReturnType<typeof theme> | undefined
  try {
    // Every theme's hover pass runs before any focus pass: tabbing through a
    // form can set off a site's validation on blur, which would then change
    // how its fields look on hover.
    const passes = states.flatMap((state) => themes.map((t) => ({ t, state })))
    const order = { hover: 0, active: 1, focus: 2 }
    passes.sort((a, b) => order[a.state] - order[b.state])
    for (const { t, state } of passes) {
      // What the last custom theme changed is put back before the next pass,
      // so its faults are not reported under another theme's name.
      await applied?.undo(page)
      applied = t
      await t.apply(page)
      if (t.name === 'forced-colors' && !(await page.evaluate(forcesColoursInPage))) {
        // WebKit answers the media query but replaces no colours, so there
        // is nothing to check; say so once rather than pass it unread.
        if (!faults.some((f) => f.theme === t.name && f.kind === 'not-checked' && f.label === ''))
          faults.push({
            kind: 'not-checked',
            theme: t.name,
            state,
            selector: include,
            label: '',
            detail:
              'Not checked in forced colours: this browser does not replace the colours of the page.',
          })
        continue
      }
      // A notice that arrived late is closed before the next pass.
      await dismiss(false)
      await page.evaluate(unstampInPage, STAMP)
      const found = await page.evaluate(discoverInPage, {
        include,
        stamp: STAMP,
        allow: [...new Set((options.allow ?? []).map((a) => a.selector))],
      })
      await rest(page, include)
      const ctx = { theme: t.name, rules }
      const result =
        state === 'hover'
          ? await checkHover(page, found, include, ctx)
          : state === 'active'
            ? await checkActive(
                page,
                // Pressing a field opens or edits it; pressed is for things you click.
                found.filter((control) => !control.field),
                include,
                ctx,
              )
            : await checkFocus(
                page,
                // In a radio group, Tab stops on one button only.
                found.filter((control) => control.tabStop),
                ctx,
              )
      checked.push({ theme: t.name, state, count: result.count })
      if (result.count < minimum) {
        faults.push({
          kind: 'too-few',
          theme: t.name,
          state,
          selector: include,
          label: '',
          detail: `Checked ${String(result.count)} controls in ${t.name} ${state}; the minimum is ${String(minimum)}.`,
        })
      }
      faults.push(...result.faults)
    }
  } finally {
    await applied?.undo(page)
    await page.evaluate(unstampInPage, STAMP)
    await rest(page, include)
    await page.emulateMedia({
      colorScheme: start.dark ? 'dark' : 'light',
      forcedColors: start.forced ? 'active' : 'none',
    })
    await page.evaluate((s) => {
      window.scrollTo({ left: s.x, top: s.y, behavior: 'instant' })
    }, start)
  }

  const advice = faults.filter((f) => f.advice === true)
  const sorted = allow(
    faults.filter((f) => f.advice !== true),
    options.allow ?? [],
  )
  return {
    url: page.url(),
    checked,
    faults: sorted.faults,
    groups: group(sorted.faults),
    advice,
    allowed: sorted.allowed,
    unused: sorted.unused,
    dismissed,
  }
}

/** The report as text a person can read: each group once, with an example. */
export function formatReport(report: Report): string {
  return format(report)
}

/**
 * Runs `checkStates` and throws, with the formatted report as the message,
 * when any fault remains. Returns the report otherwise.
 */
export async function assertStates(page: Page, options: Options = {}): Promise<Report> {
  const report = await checkStates(page, options)
  if (report.faults.length > 0) {
    const allowances = suggest(report)
    throw new Error(allowances === '' ? format(report) : `${format(report)}\n\n${allowances}`)
  }
  return report
}

/** Whether forced colours are really in force: the browser drops box-shadows there. */
function forcesColoursInPage(): boolean {
  const probe = document.createElement('div')
  probe.style.boxShadow = '0 0 0 1px rgb(1, 2, 3)'
  document.body.append(probe)
  const forced = getComputedStyle(probe).boxShadow === 'none'
  probe.remove()
  return forced
}

/** The attributes of `<html>` and `<body>`, which is where a theme is usually switched. */
function rootAttributesInPage(): Record<string, string>[] {
  return [document.documentElement, document.body].map((el) =>
    Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value])),
  )
}

/** Puts back the attributes of `<html>` and `<body>` that differ from `was`, and only those. */
function restoreRootAttributesInPage(args: {
  was: Record<string, string>[]
  changed: string[][]
}): void {
  for (const [i, el] of [document.documentElement, document.body].entries()) {
    for (const name of args.changed[i] ?? []) {
      const value = args.was[i]?.[name]
      if (value === undefined) el.removeAttribute(name)
      else el.setAttribute(name, value)
    }
  }
}

function theme(t: Theme): {
  name: string
  apply: (page: Page) => Promise<void>
  undo: (page: Page) => Promise<void>
} {
  const nothing = (): Promise<void> => Promise.resolve()
  if (typeof t !== 'string') {
    // A custom theme has no way to say how to undo itself, so the gate notes
    // which attributes of <html> and <body> its `apply` changed and puts
    // those back after each of its passes.
    let was: Record<string, string>[] = []
    let changed: string[][] = []
    return {
      name: t.name,
      apply: async (page) => {
        await page.emulateMedia({ forcedColors: 'none' })
        was = await page.evaluate(rootAttributesInPage)
        await t.apply(page)
        const now = await page.evaluate(rootAttributesInPage)
        changed = now.map((attributes, i) =>
          [...new Set([...Object.keys(attributes), ...Object.keys(was[i] ?? {})])].filter(
            (name) => attributes[name] !== was[i]?.[name],
          ),
        )
      },
      undo: async (page) => {
        await page.evaluate(restoreRootAttributesInPage, { was, changed })
        changed = []
      },
    }
  }
  // Forced colours (Windows high contrast): the browser replaces the page's
  // colours with the system's and drops every box-shadow.
  if (t === 'forced-colors') {
    return {
      name: t,
      apply: (page) => page.emulateMedia({ forcedColors: 'active' }),
      undo: nothing,
    }
  }
  return {
    name: t,
    apply: (page) => page.emulateMedia({ colorScheme: t, forcedColors: 'none' }),
    undo: nothing,
  }
}
