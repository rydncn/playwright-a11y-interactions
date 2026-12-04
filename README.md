# playwright-a11y-interactions

A small, free library for [Playwright](https://playwright.dev) tests. It hovers, tabs to and (if you ask) presses every control on a page, in each theme your site has, and fails the test when a state breaks one of a short list of WCAG 2.2 AA requirements:

- the label drops below contrast in that state, or further below than it already was (1.4.3), measured from pixels when it sits over a photograph or gradient,
- a control with no label, or a form field, loses its 3:1 edge (1.4.11),
- focus shows no visible change, or one too faint to see (2.4.7), or shows an indicator you styled that is below 3:1 against what it touches (1.4.11),
- the focused control is entirely hidden behind a sticky header, footer or banner, tabbing forwards or backwards (2.4.11).

It also gives **advice** that never fails a test (a labelled button whose edge fades on hover, a faint focus ring that is the browser's own), and has a few **house rules** you can opt into, such as "hover must change something" or "hover adds an underline". WCAG does not ask for those, so they are off by default.

It is not a full accessibility checker and passing it does not make a page conform to WCAG. It looks only at what cannot be seen until someone interacts with the page. Everything a page shows at rest, including states that stay put once set (checked, selected, invalid), is a job for [axe](https://github.com/dequelabs/axe-core) or a similar checker, and much of accessibility needs a person. Run this beside those, not instead of them.

> **Status: pre-release.** It is not on npm yet. Its acceptance tests (one or more for every behaviour described here) run in Chromium, Firefox and WebKit, but it has been run on only a handful of real sites, so expect rough edges and please report them.

## Why it exists

The widely used checkers (axe, Lighthouse, Pa11y, WAVE) test a page as it loads. A hover or focus style can lose its contrast while every one of those checks stays green.

That happened on a project: a restyled secondary button's fill shifted under the pointer, its edge fell to 1.09:1 against the page, and nothing noticed. The check written afterwards hovered every button on every page. Its first run was wrong, because it compared two different buttons after a script had shifted the list, and that lesson (never compare a control with anything but itself, never pass what could not be measured) shaped this library more than the contrast arithmetic did.

## Other tools that test states

This is not the first or only tool to do this, and some do parts of it better. As of December 2026:

- **[A11y Pulse audits](https://github.com/A11y-Pulse/audits)** tab through a page and check for a visible focus indicator and for focused elements entirely hidden behind other content. Its scroll-to-top approach to sticky headers is what showed this library it had to tab backwards too.
- **[CodePress Interactions](https://github.com/quantfive/codepress-interactions)** has a Playwright helper that hovers and keyboard-focuses every control, and measures text contrast as it goes, alongside its main job of finding layout bugs.
- **[A11y State Contrast Checker](https://github.com/conlaccento/a11y-state-contrast-checker)** is a Chrome extension that forces hover and focus and measures contrast, including icons, which this library does not.
- **[Evinced](https://www.evinced.com)** (commercial) documents automated focus-indication checks in its Playwright SDK.
- **[axe-core](https://github.com/dequelabs/axe-core)**, **[IBM Equal Access](https://github.com/IBMa/equal-access)** and **[Siteimprove Alfa](https://alfa.siteimprove.com)** cover the page at rest far more widely than this ever will.

What this one adds, as far as its author found when comparing them: the same checks repeated in each theme (dark, a site's own switch, forced colours), control edges as well as labels, a pressed state, a refusal to guess (anything it cannot measure is reported as `not-checked`, never passed), and all of it as one assertion in an ordinary Playwright test under an MIT licence. If one of the tools above already fits your project, use it.

## Start in five minutes

You need a project with [Playwright Test](https://playwright.dev/docs/intro) (1.40 or later) and Node 20.19 or later. It is an ES module. A TypeScript test file can import it whether or not your project's `package.json` has `"type": "module"`; CI installs the packed package into both kinds of project and runs this first test there.

Until 0.1 is on npm, install it from this repository:

```bash
git clone https://github.com/rydncn/playwright-a11y-interactions
cd playwright-a11y-interactions && npm ci && npm run build && npm pack
cd your-project && npm install --save-dev path/to/playwright-a11y-interactions-0.1.0.tgz
```

Once it is published, this is all you need:

```bash
npm install --save-dev playwright-a11y-interactions
```

Add a test:

```ts
import { test, expect } from '@playwright/test'
import { assertStates } from 'playwright-a11y-interactions'

test('controls keep their contrast in every state', async ({ page }) => {
  test.setTimeout(120_000) // it visits every control: see "How long it takes"
  await page.goto('/')
  await assertStates(page, { themes: ['light', 'dark'] })
})
```

Run it in any of Playwright's browsers (`npx playwright test`). Given a page with this button:

```css
.button {
  color: #ffffff;
  background: #1d4ed8;
  border: 0;
}
.button:hover {
  background: #93c5fd;
}
```

the test fails, and says why:

```text
Error: playwright-a11y-interactions: 2 faults in 2 groups on http://localhost:3000/
Checked: light hover 1, dark hover 1, light focus 1, dark focus 1

text-contrast · light · hover · .button
  In hover the label is 1.80:1 (#ffffff on #93c5fd); it needs 4.5:1.
text-contrast · dark · hover · .button
  In hover the label is 1.80:1 (#ffffff on #93c5fd); it needs 4.5:1.

Advice, not failures (2):
edge-contrast · light · hover · .button
  In hover the control's edge falls to 1.80:1 against #ffffff. Its label still identifies it, so WCAG 1.4.11 does not fail; the shape of the control is harder to see.
edge-contrast · dark · hover · .button
  In hover the control's edge falls to 1.80:1 against #ffffff. Its label still identifies it, so WCAG 1.4.11 does not fail; the shape of the control is harder to see.

To set these aside while you fix them, pass this and give each a reason:

  allow: [
    { kind: "text-contrast", selector: ".button", theme: "light", state: "hover", reason: "TODO: say why this is set aside" },
    { kind: "text-contrast", selector: ".button", theme: "dark", state: "hover", reason: "TODO: say why this is set aside" },
  ]
```

The test fails on the two faults. The advice is printed with them but never fails a test on its own.

`assertStates` is `checkStates` plus that error. Call `checkStates` yourself when you want the report as data, and `formatReport(report)` to print it.

## What it reports

`checkStates(page, options)` returns a report:

| Field       | What it holds                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `url`       | The page that was checked.                                                                                 |
| `checked`   | How many controls were checked in each theme and state. Assert on it if a page must have a known number.   |
| `faults`    | One entry per control, theme and state that failed.                                                        |
| `advice`    | Findings in the same shape that WCAG does not count as failures. They never fail `assertStates`.           |
| `groups`    | The same faults grouped by kind, theme, state and selector, with a `count` and one `example`. Print these. |
| `allowed`   | Faults set aside by `allow` (see Options).                                                                 |
| `unused`    | Allowances that matched nothing, so you can delete them.                                                   |
| `dismissed` | What was closed before checking, when `dismiss` asked for it.                                              |

Each fault has a `kind`, the `theme` and `state` it was found in, a `selector` and `label` for the control, a `detail` sentence, and a `ratio` for the contrast kinds.

| Kind                | Meaning                                                                                                                                                                                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-contrast`     | In this state the label is below 4.5:1, or 3:1 for large text, and it was not that low at rest (WCAG 1.4.3).                                                                                                                                                                              |
| `edge-contrast`     | The control's border or fill stood out at 3:1 at rest and no longer does. A fault for a control with no visible label (an icon button) and for form fields, where the edge is what identifies it (1.4.11). Advice where a readable label still does.                                      |
| `focus-contrast`    | No part of the focus indicator (outline, solid ring, or a border that changed) reaches 3:1 against what it touches (1.4.11). Advice when the indicator is the browser's own unstyled ring, which 1.4.11 exempts, or when focus is shown only by a change of colour between 1.5:1 and 3:1. |
| `focus-obscured`    | When it takes focus, tabbing forwards or backwards, the control is entirely hidden behind something else, such as a fixed header or banner (2.4.11).                                                                                                                                      |
| `no-change`         | In focus, nothing a person could see changes, or the only change is a shift of colour below 1.5:1 (2.4.7). In hover only under the house rule `hoverChange`, and then not for form fields or the current item (`aria-current`).                                                           |
| `not-checked`       | The gate could not measure the control, and says why: something covers it, Tab never reached it, or it is painted in a way neither styles nor pixels can be trusted to read (a `filter`, text cut out of a gradient).                                                                     |
| `not-same-element`  | The control was replaced when the state was entered, or moved out from under the pointer and did not stay put when followed, so it was not compared with itself.                                                                                                                          |
| `too-few`           | Fewer controls were checked than `minimum`.                                                                                                                                                                                                                                               |
| `repaint`           | House rule `noRepaint`: hover changed the fill or border colour.                                                                                                                                                                                                                          |
| `no-change` (hover) | House rule `hoverChange`: hover changed nothing visible.                                                                                                                                                                                                                                  |
| `no-underline`      | House rule `hoverUnderline`: hover showed no underline.                                                                                                                                                                                                                                   |

The gate never passes what it could not measure. If you are content to leave some `not-checked` controls to a person, filter that kind out of your assertion; don't loosen anything else.

The gate checks the page as it finds it. If a cookie notice or a chat bubble sits over part of the page, the controls under it are reported as `not-checked` or `focus-obscured`, which is what a visitor would meet too. To check the page without it, pass `dismiss`:

```ts
await assertStates(page, { dismiss: true }) // closes cookie notices
await assertStates(page, { dismiss: ['#chat-close'] }) // clicks these too
```

`dismiss: true` looks for a cookie notice that floats over the page (one that talks about cookies, or comes from one of the common consent tools) and presses its reject button, or failing that its accept or close button. It never presses a settings button, a button that says it does something else as well ("I agree, place order"), or a link that leaves the page, and it leaves alone anything with a field to fill in. Anything else (a dialog about terms, a newsletter box, a chat bubble) it will not guess at: name the button to click. Everything it closed is listed in `report.dismissed` and in the printed report, with `clicked: null` for anything it could not close or left alone (a notice that also mentions a payment, an order or a basket). If your notice appears a few seconds after the page loads, wait for it before calling the gate; one that arrives mid-run is closed before the next pass.

## Options

Every option is optional.

```ts
const report = await checkStates(page, {
  // Themes to check. 'light' and 'dark' set prefers-color-scheme, and
  // 'forced-colors' is Windows high contrast, where box-shadows vanish.
  // Default: ['light'].
  themes: [
    'light',
    'dark',
    'forced-colors',
    // A theme your site switches itself. The attributes it changes on <html>
    // and <body> are put back after each of its passes; anything else it
    // changes (storage, a class deeper in the page) is yours to undo.
    {
      name: 'high-contrast',
      apply: async (page) => {
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'contrast'))
      },
    },
  ],

  // States to check. Default: ['hover', 'focus']. 'active' holds the pointer
  // down on each link and button; the click is swallowed, so nothing is
  // followed or submitted, but a page that acts on mousedown will see one.
  states: ['hover', 'focus', 'active'],

  // Fail with a too-few fault when fewer controls than this were checked,
  // so a page that failed to load can't pass. Default: 1.
  minimum: 10,

  // Which elements count as controls, as a selector. The default is every
  // link, button, form field, summary, tabbable element and widget role.
  include: 'main a[href], main button',

  // House rules, all off by default. WCAG asks for none of them.
  rules: {
    hoverChange: true, // hover must change something visible
    noRepaint: true, // hover must not change a fill or border colour
    hoverUnderline: true, // hover must show an underline
  },

  // Known faults to set aside, so you can switch the gate on today and fail
  // only on new ones. Each matches on kind and selector (and theme and state
  // if given). The selector is any CSS selector, matched against the control:
  // '.tag' covers a control with class="tag big". One that matches nothing
  // comes back in report.unused.
  allow: [
    { kind: 'text-contrast', selector: '.tag', theme: 'dark', reason: 'Redesign in progress' },
  ],

  // Close cookie notices before checking (true), or click these buttons too.
  // Off by default. See "What it reports" for what it will and will not close.
  dismiss: true,
})
```

## Add it to an existing site and to CI

There is nothing to set up in CI: the check is an ordinary Playwright test, so it runs wherever your Playwright tests already run, in the browsers you already install.

An existing site will usually fail the first time. To switch the check on today and fail only on new faults:

1. Add one test that visits the pages that matter most. One call checks one page, so loop:

   ```ts
   import { test } from '@playwright/test'
   import { assertStates, type Allowance } from 'playwright-a11y-interactions'

   const pages = ['/', '/pricing', '/sign-in', '/contact', '/blog']
   const known: Allowance[] = []

   for (const path of pages) {
     test(`states hold on ${path}`, async ({ page }) => {
       test.setTimeout(120_000)
       await page.goto(path)
       await assertStates(page, {
         themes: ['light', 'dark'],
         dismiss: true, // close the cookie notice first
         minimum: 5, // a page that failed to load must not pass
         allow: known,
       })
     })
   }
   ```

2. Run it. Each failure ends with an `allow` list you can paste into `known`. Give each entry a real reason, or fix the fault instead.
3. Commit. From here the test fails only when something new breaks, and tells you when an entry in `known` no longer matches anything so you can delete it.

### How long it takes

The gate puts the pointer on, and tabs to, every control, one at a time, and waits for each to settle. Allow about a sixth of a second for each control in each state and theme: a page with 80 controls, checked for hover and focus in light and dark, takes roughly a minute in Chromium on an ordinary laptop, and longer on a busy CI runner or over photographs. Playwright stops a test after 30 seconds unless told otherwise, so set a timeout as the examples here do (`test.setTimeout(120_000)`), or you will get a timeout where you wanted a report. Check a handful of key pages and templates, not every URL; Playwright runs the pages in parallel.

## Dialogs, menus and other panels

The gate checks the page as your test left it. To check a dialog, a menu, a popover or an accordion panel, open it first, then call `checkStates`:

```ts
await page.getByRole('button', { name: 'Delete account' }).click()
const report = await checkStates(page)
```

While a modal dialog is open (`<dialog>` shown with `showModal()`, or an element with `aria-modal="true"`), only the controls inside it are checked, because nothing else can be used. Controls inside an `inert` subtree are never checked.

## How it works

- **Real states.** Hover moves the real pointer over each control, and focus presses Tab through the page and then Shift+Tab back up it, so `:hover`, `:focus-visible` and any script that reacts to them behave as they do for a person. Nothing forces a pseudo-class.
- **Itself, before and after.** Each control is marked, measured at rest, put into the state and measured again. If it was replaced or moved, the gate says so rather than comparing two different elements.
- **What is painted.** Semi-transparent colours are composited down to the first opaque background, through slots and shadow hosts. Every run of text in a control is judged in the colour and on the fill of the element that holds it, and the worst is reported. Colours written in `oklch()`, `display-p3` and the like are converted to sRGB by the browser first.
- **Pixels where styles can't tell.** Over a photograph, a gradient, a blend or a faded ancestor, or when what is painted behind the text is not one of its ancestors (a fill drawn by a pseudo-element or a child, a layer laid behind it, an `<img>`), the gate hides the label for a moment, captures what is behind it and reports the label's contrast at its worst. Edge and focus figures there are measured against the typical colour around the control.
- **The whole focus indicator.** An outline, solid `box-shadow` rings and a border that changes are judged together, so a dark outline inside a light ring passes on any background. A tick box hidden behind a styled label is judged by what its label shows.
- **Settled.** It waits for transitions and animations to finish before measuring.

## What it does not do

- It does not check a page for WCAG conformance. It tests four success criteria (1.4.3, 1.4.11, 2.4.7, 2.4.11), in states only, and by machine. A pass means none of the faults it knows how to find were found.
- It does not judge the contrast of icons or other graphics inside a control, in any state. The A11y State Contrast Checker extension does.
- Its edge check compares a control with itself: it reports an edge that stood out at rest and no longer does. A control whose edge never stood out is not reported; whether it needs one is a judgement for a person.
- "Entirely hidden" is tested at nine points across the control. A control with any of those in view passes, as WCAG 2.4.11 allows; 2.4.12 (AAA), which allows no overlap at all, is not checked.
- It checks one viewport size, whichever your test sets. Sticky content often hides more on a small screen, so run it at the sizes you support.
- Forced colours are checked in Chromium and Firefox. WebKit has no forced colours mode, so there the `forced-colors` theme is reported as `not-checked`.
- A browser's own default focus ring is judged by the colours its Linux build paints. Safari on a Mac may paint a different blue.
- Over a photograph or gradient its figures come from pixels: the label's is the worst it gets, and the edge and focus figures are against the typical colour nearby, so treat those two as close rather than exact.
- A label that is already below contrast at rest, and no worse in a state, is not reported: that is a rest-state checker's finding.
- "Too faint to see" is a floor of this tool's own (1.5:1 between rest and focus), because WCAG 2.4.7 gives no figure. It is applied only when focus shows no outline or ring and the whole change is one of fill, text colour, border colour or shadow; any other change, however slight (a nudge of half a pixel, say), still counts as visible.
- It does not judge the size or thickness of a focus indicator (WCAG 2.4.13, AAA).
- It does not click anything or open anything. Hidden panels are checked only if your test opens them.
- It does not look inside iframes or closed shadow roots.
- In a radio group it checks focus on the one button Tab stops on. A control with a negative `tabindex` (the other tabs in a set that moves focus with the arrow keys) is left out of the focus pass, so its focus style is not checked; one with `pointer-events: none` is left out of hover.
- A control that is visually hidden and shows its focus on something else (a hidden button with a visible stand-in beside it, a hidden tick box with a styled label) is not judged for focus when that neighbour, its label or its parent changes; what the stand-in shows is not measured. One that takes focus and changes nothing near it is `no-change`.
- A control marked `aria-disabled="true"` is not judged for contrast, because WCAG excepts inactive controls. If it still takes focus, it must still show it.
- It reports as `not-checked`, and does not measure, a control with a `filter` on it, on its text or around it (other than a drop shadow). That includes the common `filter: brightness(1.1)` on hover: set those aside with `allow` if you are content to check them by eye. The same goes for text cut out of a gradient with `background-clip: text`, and SVG text over a picture.
- A colour outside sRGB (a vivid `display-p3` one) is measured as the nearest sRGB colour.
- It notices a fill drawn behind text by a pseudo-element only when that pseudo-element is positioned (`absolute` or `fixed`) and more than a few pixels thick, which is how they are drawn in practice.
- Hover on a tick box that is clipped away behind its label is not checked.

## Developing

Needs the Node in `.nvmrc` and npm 11.10 or later. (The published library runs on Node 20.19 or later; CI proves it.)

```bash
npm ci
npx playwright install            # once: Chromium, Firefox and WebKit
npm run test:ci                   # unit tests
npm run test:e2e                  # acceptance tests, in all three browsers
npm run lint && npm run typecheck
```

Each acceptance criterion in the design has a fixture page in `test/fixtures/` and a test in `test/acceptance/` that names it (`AC5: …`). Decisions, and the options turned down, are in [`docs/decisions/`](docs/decisions).

## Licence

MIT
