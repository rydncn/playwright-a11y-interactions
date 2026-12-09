# playwright-a11y-interactions design

**Status:** accepted for 0.1; the text spacing state for 0.2 is proposed · **Date:** 2026-11-26, last changed 2026-12-09 · **Templates:** ai-playbook at `b9bbf3d`

## Goal

The widely used accessibility checkers, such as axe, test a page at rest, so a hover or focus style can lose its contrast while every gate stays green. A few newer tools do test states (see the README's comparison). playwright-a11y-interactions is a library for Playwright tests that puts every control on a page into hover and focus, in every theme the site has, and fails when a state breaks WCAG 1.4.3, 1.4.11, 2.4.7 or 2.4.11, or a house rule the project has opted into. From 0.2 it can also put the page into the state a reader sets with their own text spacing, and fail when that loses text (1.4.12, ADR 0008). What WCAG does not fail it reports as advice or not at all (ADR 0007).

It is for frontend teams who already run Playwright, and for anyone whose design system lets an agent or a person restyle states without a second look.

Out of scope for version 0.1: a command-line runner, disabled states, and any judgement of whether a control needs a visible boundary at all.

Out of scope for version 0.2: target size (axe's `target-size` rule covers 2.5.8 at rest), line length (1.4.8 is AAA), reflow (1.4.10) and text resize (1.4.4). Each is a candidate for a later version with its own ADR.

## Where it came from

An agent restyled a secondary button's hover state to shift its fill. On a white page the button's edge fell to 1.09:1 under the pointer, and on a yellow band to 1.26:1: WCAG 1.4.11 failed, and every gate stayed green, because none of them entered hover. A gate written afterwards walked every built page and hovered every button. Its first run was wrong: it read the list of buttons, hovered, then read the list again by position, and on a page where a script injected a form the list had grown, so it compared two different buttons. Once fixed, it found a header button that never showed its hover underline on 84 pages, because of the order of its cascade layers. Each of these is a criterion below.

## Decisions

| Decision                                                            | ADR                                                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Enter states with a real pointer and keyboard                       | [0001](decisions/0001-real-pointer-and-keyboard-not-forced-pseudo-classes.md)      |
| A library for Playwright tests first, a command line later          | [0002](decisions/0002-a-playwright-library-first.md)                               |
| Acceptance tests drive real Chromium against fixture pages          | [0003](decisions/0003-acceptance-tests-run-real-chromium-against-fixture-pages.md) |
| Colours from computed styles, composited up the tree                | [0004](decisions/0004-colours-from-computed-styles-composited.md)                  |
| Pixels where styles cannot tell                                     | [0005](decisions/0005-pixels-where-styles-cannot-tell.md)                          |
| Three engines, and what each one paints                             | [0006](decisions/0006-three-engines-and-what-each-paints.md)                       |
| Faults are what WCAG fails; the rest is advice or a house rule      | [0007](decisions/0007-faults-are-what-wcag-fails.md)                               |
| Text spacing is a state, judged against the page at rest (proposed) | [0008](decisions/0008-text-spacing-is-a-state-judged-against-itself.md)            |

## Shape

```
your Playwright test
  └─ checkStates(page, options)            src/index.ts   (public API)
       ├─ discover controls                 src/discover.ts   runs in the page
       ├─ for each theme × state × control
       │    ├─ stamp, enter state, wait     src/states.ts     real mouse / Tab
       │    ├─ measure                       src/measure.ts    runs in the page
       │    └─ judge                         src/judge.ts      pure: contrast, change, rules
       └─ group faults into a report         src/report.ts     pure
```

`judge.ts`, `report.ts` and `contrast.ts` are pure TypeScript with unit tests in Vitest. Everything that touches a browser is tested only through the acceptance tests, which drive real Chromium, Firefox and WebKit; nothing in the browser is mocked.

### Public API (one-way door)

```ts
import { assertStates, checkStates, formatReport, type Report } from 'playwright-a11y-interactions'

const report: Report = await checkStates(page, {
  themes: ['light', 'dark'], // or 'forced-colors', or { name, apply: (page) => Promise<void> }
  states: ['hover', 'focus'], // the default; 'active' (pressed) and, from 0.2, 'text-spacing' are opt-in
  minimum: 1, // fail if fewer controls than this were checked
  include: 'a[href], button, …', // the default list in AC1; override to narrow
  rules: { hoverChange: false, noRepaint: false, hoverUnderline: false }, // house rules, off by default
  allow: [{ kind: 'text-contrast', selector: '.tag', reason: 'Tracked in the backlog' }],
  dismiss: true, // close cookie notices first; or a list of selectors to click as well
})
expect(report.faults).toEqual([])

formatReport(report) // the report as text
await assertStates(page, options) // checkStates, throwing the formatted report if any fault remains
```

`Report` is `{ url, checked: { theme, state, count }[], faults: Fault[], groups: Group[], advice: Fault[], allowed: Fault[], unused: Allowance[], dismissed: Dismissed[] }`. A `Fault` is `{ kind, theme, state, selector, label, detail, ratio?, advice? }` (`advice: true` only on entries of `Report.advice`), where `kind` is one of `text-contrast`, `edge-contrast`, `focus-contrast`, `focus-obscured`, `no-change`, `not-same-element`, `repaint`, `no-underline`, `too-few`, `not-checked`, and from 0.2 `text-clipped`, `text-overlap` and `text-truncated` (always advice). A `Group` is `{ kind, theme, state, selector, count, example }`. An `Allowance` is `{ kind, selector, theme?, state?, reason }`. A `Dismissed` is `{ notice, clicked }`, where `clicked` is the label of the button pressed or `null`.

Added on 2026-12-03 with the maintainer's approval in conversation: the `active` state, the `forced-colors` theme, the `focus-obscured` kind, `allow` with `Report.allowed` and `Report.unused`, `formatReport` and `assertStates`. Added the same day at the maintainer's request: `dismiss` with `Report.dismissed`. Changed the same day after a critical review against other tools, at the maintainer's request to make it stand up to an expert: `Report.advice`, `Fault.advice` and `rules.hoverChange` (ADR 0007). Changed the same day after an independent review, with the maintainer's decision on each in conversation: `Allowance.selector` is a CSS selector matched against the control (AC70), `text-contrast` is reported only when a state makes a label worse than it was at rest (AC68), and a focus change too faint to see is `no-change` (AC69).

Proposed on 2026-12-09 for 0.2, awaiting the maintainer's approval: `State` gains `'text-spacing'` and `FaultKind` gains `text-clipped`, `text-overlap` and `text-truncated` (ADR 0008). For that state, `Report.checked` counts the runs of text measured, and a fault's `selector` and `label` name the element that holds the run. No option is added: the state is turned on by naming it in `states`, and the viewport is the caller's, as for every other state.

## Lifecycles

Each control, in each theme and state, moves through these stages once. Anything else is a bug in the gate, not a finding.

| From     | Action                                  | To                          |
| -------- | --------------------------------------- | --------------------------- |
| found    | stamp with a unique attribute, measure  | at rest                     |
| at rest  | enter the state, wait for animations    | in state                    |
| in state | re-find by stamp; same node, same box   | measured                    |
| in state | stamp gone, node replaced, or box moved | refused: `not-same-element` |
| measured | judge, then leave the state             | done                        |

In the text spacing state (0.2, ADR 0008) the subject is a run of text, not a control, and the page enters the state once per theme for all of them:

| From     | Action                                                    | To                          |
| -------- | --------------------------------------------------------- | --------------------------- |
| found    | stamp, measure line boxes, clipping ancestors and touches | at rest                     |
| at rest  | adopt the spacing sheets, wait for fonts and two frames   | spaced                      |
| spaced   | read back the computed spacing; it did not change         | refused: `not-checked`      |
| spaced   | re-find by stamp; same node                               | measured                    |
| spaced   | stamp gone or node replaced                               | refused: `not-same-element` |
| measured | judge against its own measurements at rest                | judged                      |
| judged   | remove the sheets and stamps                              | done                        |

## Acceptance criteria

Each criterion has a fixture page in `test/fixtures/` (a broken version and, where it makes sense, a fixed one) and an acceptance test in `test/acceptance/` that names it. Colours are given so the numbers can be checked by hand.

### AC1. It finds every control a person can point at or tab to

- **Given** a page with a link, a button, a text input, a select, a `summary`, a `div` with `tabindex="0"`, a `div` with `role="button"`, a link with no `href`, and a button hidden with `display: none`
- **When** the gate runs for hover
- **Then** it checks the first seven and neither of the last two, and `checked` says 7

### AC2. It fails when it checks too few controls

- **Given** a page with no controls, or a selector that matches none
- **When** the gate runs with the default `minimum` of 1
- **Then** the report has one `too-few` fault saying how many were checked and the minimum

### AC3. It never compares two different elements

- **Given** a page where hovering the first button makes a script insert a new button above it
- **When** the gate runs for hover
- **Then** every measurement is of the control that was hovered: no contrast or change fault compares one button with another, and the moved control is reported as `not-same-element` rather than as a contrast finding

### AC4. Text that loses contrast in a state fails

- **Given** a button whose label is `#1a1a2e` on white at rest and `#9a9a9a` (2.81:1) on hover
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for that button at 2.81:1 against a required 4.5:1
- **And given** a label 24px or larger at 3.03:1 (`#949494`) on hover, **then** it passes, since large text needs 3:1

### AC5. An edge that loses contrast in a state fails (the 1.09:1 case)

- **Given** a secondary button with a 2px `#1a1a2e` border and a transparent fill on white, whose hover sets fill and border to `#f5f5f5`
- **When** the gate runs for hover
- **Then** it reports `edge-contrast` at 1.09:1 as advice, not a fault: the label still passes and still identifies the button, so WCAG 1.4.11 does not fail (ADR 0007)
- **And given** the same button on a `#ffc72c` band with a hover fill and border of `#ffe784`, **then** it reports `edge-contrast` at 1.26:1, also as advice
- **And given** an icon button with no visible label and the same hover, **then** it reports `edge-contrast` at 1.09:1 as a fault: its edge is what identifies it. A form field is treated the same way
- **And given** a hover that changes only the label's underline, **then** neither is reported

### AC6. A semi-transparent background is composited, not treated as solid

- **Given** a button with a transparent fill inside a card of `rgba(255, 255, 255, 0.15)` on a `#0f1424` section, whose hover label is `#6b7290`
- **When** the gate runs for hover
- **Then** it reports `text-contrast` at 2.50:1, measured against the composited `#333745`, not 4.74:1 against white or 3.87:1 against the section
- **And given** a gradient behind the control, **then** it never passes it unread: it measures it from pixels (AC45, ADR 0005), here reporting `text-contrast` at 1:1 where dark text meets the gradient's dark end, and reports `not-checked` only when the pixels cannot be read either

### AC7. A state that shows no visible change fails

- **Given** a button whose hover and focus styles change nothing that can be seen (colour, fill, border, outline, underline, shadow and transform all equal to rest)
- **When** the gate runs for hover and focus
- **Then** it reports `no-change` for focus (WCAG 2.4.7), and for hover only when the house rule `hoverChange` is on: WCAG does not ask for a hover style (ADR 0007)

### AC8. Focus is entered from the keyboard, and its indicator is checked

- **Given** a button with `outline: none` on `:focus` and a 2px `#1a1a2e` outline on `:focus-visible`, on white
- **When** the gate runs for focus
- **Then** it reaches the button by pressing Tab, so `:focus-visible` applies, and passes
- **And given** a focus outline of `#f5f5f5` on white, **then** it reports `focus-contrast` at 1.09:1 against a required 3:1
- **And given** `outline: none` with nothing in its place, **then** it reports `no-change` for focus

### AC9. A transition cannot hide a state

- **Given** the AC4 button with a 400ms `transition` on its colour
- **When** the gate runs for hover
- **Then** it measures after the transition ends and reports `text-contrast` at 2.81:1, as it would with no transition

### AC10. Every theme is checked, and faults name their theme

- **Given** a page whose buttons pass in light and whose dark theme hover label is `#4b5268` on `#0f1424` (2.36:1)
- **When** the gate runs with `themes: ['light', 'dark']`
- **Then** it reports one `text-contrast` fault, in `dark`, and `checked` has a count for each theme
- **And given** a custom theme `{ name: 'high', apply }` that sets `data-theme="high"`, **then** that theme's faults name `high`

### AC11. House rules are opt-in

- **Given** a button whose hover darkens its fill from `#1a1a2e` to `#000000` with no loss of contrast, and adds no underline
- **When** the gate runs with the default rules
- **Then** it passes
- **When** it runs with `rules: { noRepaint: true, hoverUnderline: true }`
- **Then** it reports `repaint` (fill changed) and `no-underline` for that button

### AC12. Repeated faults are grouped, with a count (the 84 case)

- **Given** a page with 84 links of class `nav-cta` that should underline on hover, where a cascade-layer order means none of them does
- **When** the gate runs for hover with `hoverUnderline: true`
- **Then** `faults` has 84 `no-underline` entries and `groups` has one, for `.nav-cta`, with a count of 84

### AC13. A page with good states passes

- **Given** a page of links, buttons and fields whose states keep contrast, show a change and have a visible focus indicator, in light and dark
- **When** the gate runs with both themes, both states and every house rule on
- **Then** `faults` is empty and every `checked` count is greater than zero

### AC14. It leaves the page as it found it

- **Given** any fixture page
- **When** the gate has run
- **Then** no stamp attribute is left on any element, the pointer is off every control and nothing has focus

### AC16. A change inside the control counts

- **Given** a card link whose hover underlines a span inside it, not the link itself
- **When** the gate runs for hover with `hoverUnderline: true`
- **Then** it reports neither `no-change` nor `no-underline`

### AC17. A skip link is not hovered while off screen, and its focus is checked

- **Given** a skip link positioned off screen until it has focus
- **When** the gate runs for hover and focus
- **Then** it is not counted or hovered for hover, and in focus it is judged as itself, not refused as `not-same-element` for moving into view

### AC18. A hover that lifts the control is compared with itself

- **Given** a button whose hover adds `transform: translateY(-2px)`
- **When** the gate runs for hover
- **Then** it compares the button with itself (its layout box, which a transform does not move) and passes

### AC19. Smooth scrolling cannot hide a control

- **Given** a page with `scroll-behavior: smooth` and a button 2400px down
- **When** the gate runs for hover
- **Then** it scrolls instantly, hovers the button and passes

### AC20. What isn't shown isn't checked, and opacity is composited

- **Given** a button inside a closed `details`, a checkbox, and a button whose hover sets `opacity: 0.5`, so its `#1a1a2e` label paints as 3.29:1 on white
- **When** the gate runs for hover
- **Then** it counts 3 controls (not the hidden button), reports no `text-contrast` for the checkbox (its value is never shown), and reports `text-contrast` at 3.29:1 for the faded button

### AC21. A wrapper that changes on hover is a visible change

- **Given** a link inside a card whose border changes when the link is hovered (`:hover` applies to ancestors)
- **When** the gate runs for hover
- **Then** it reports no `no-change` for the link

### AC22. Focus passing through the body does not end the Tab pass

- **Given** a page whose Tab order passes through the body before reaching every control
- **When** the gate runs for focus
- **Then** it keeps tabbing and judges all 3 controls in focus. In Firefox, where Tab does not wrap from the last control to the first, it starts again from the top (ADR 0006)

### AC23. Hover passes run before the Tab pass can set off validation

- **Given** a form whose fields show an error style once they lose focus
- **When** the gate runs for hover and focus in light and dark
- **Then** every theme's hover pass runs before any focus pass, so no hover is judged against a field the Tab pass has marked invalid

### AC24. A focus indicator made of rings is judged as a whole

- **Given** a dark outline inside a light box-shadow ring on a dark page, a field with a pale outline and a dark inset ring, a field whose border darkens under a faint ring, a button that turns pale with a dark bar beneath it, and a button with only a pale outline
- **When** the gate runs for focus
- **Then** it passes the first four, because some layer of each indicator (outline, solid ring, or a border that changed) has 3:1 against what it touches (and an indicator that stands out marks the control's edge, so no `edge-contrast` either), and reports `focus-contrast` for the last

### AC25. Text only a screen reader reads is not judged for contrast

- **Given** an icon link whose only text is clipped to nothing, a button whose text is pushed out of it with `text-indent`, both in the same colour as the page, and a link that fades on hover
- **When** the gate runs for hover
- **Then** it reports nothing for the first two and `text-contrast` for the faded link

### AC26. A link that wraps onto two lines is hovered

- **Given** an inline link that starts on one line and ends on the next
- **When** the gate runs for hover
- **Then** it points at one of the link's own line boxes, not the words between them, and reports nothing

### AC27. A thicker underline is a visible change

- **Given** a link whose underline goes from 1px to 3px on hover, and one that does not change
- **When** the gate runs for hover
- **Then** it reports `no-change` only for the second

### AC28. A control that grows a border on hover is compared with itself

- **Given** a link that gains a 3px bottom border on hover, so its box grows without moving
- **When** the gate runs for hover
- **Then** it compares the link with itself and reports nothing

### AC29. A skip link hidden until focus is judged by its appearing

- **Given** a skip link clipped to a pixel until it has focus, whose focus outline matches its own fill, and a link with no focus style
- **When** the gate runs for focus
- **Then** it reports nothing for the skip link, because appearing is its indicator (its text is still judged), and `no-change` for the plain link
- A skip link that takes focus and stays clipped to nothing is `no-change`: a keyboard user sees nothing where focus is
- A link with a legacy `clip` that shows a region is not hidden, and a hidden button whose focus is drawn on a visible stand-in beside it is left unjudged

### AC30. The colour of the text that shows is judged

- **Given** links whose own colour is near the band's background but whose visible text sits in a span with its own colour, one bright and one dim
- **When** the gate runs for hover
- **Then** it judges each span's colour, reporting `text-contrast` only for the dim one

### AC31. Text on a fill of its own is judged on that fill

- **Given** three links on a dark band whose text turns black on hover while a span inside each gains a fill: a gradient from light to dark, a light colour, and a dark colour
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for the gradient (measured from pixels at its dark end, AC45), nothing for the light fill, and `text-contrast` for the dark one

### AC32. An underline drawn with a gradient is a decoration, not a fill

- **Given** a link whose underline is a 2px gradient layer that draws in on hover, one whose gradient underline never changes, and one whose text sits on a real gradient
- **When** the gate runs for hover
- **Then** it reports nothing for the first, `no-change` for the second, and for the third a `text-contrast` measured from pixels (AC45), not from the first two's rule: a background layer that does not repeat and is at most 4px thick is not what the text sits on

### AC33. With a modal dialog open, only its controls are checked

- **Given** a page with a modal dialog open (a `dialog` shown with `showModal()`, or an element with `aria-modal="true"` over an inert page), one of whose buttons has a faint focus ring
- **When** the gate runs for hover and focus
- **Then** it counts only the controls inside the dialog, starts the Tab pass inside it, and reports only the faint ring

The gate checks the page as the test left it: to check a dialog, a menu or any other panel, the test opens it and then calls `checkStates`.

### AC34. Controls in open popovers, menus and details are checked; inert ones are not

- **Given** an open popover, a menu whose button has `aria-expanded="true"`, a closed menu, an open `details`, a button inside an `inert` section, and two dialogs marked `aria-modal="true"` that are not showing (one hidden, one faded to nothing)
- **When** the gate runs for hover and focus
- **Then** it checks the 6 controls a person can use, and not the closed menu's link, the inert button or the buttons in the dialogs; a dialog that is not showing does not narrow the run to itself

### AC35. Fields and the current item need no hover style

- **Given** a text field, a tick box, a select and a link with `aria-current="page"`, none with a hover style, beside a link and a button with none either, and a field with no focus style
- **When** the gate runs for hover and focus
- **Then** it reports `no-change` in hover only for the plain link and the button, and `no-change` in focus for the field with no focus style: the pointer itself changes over a field, and the current item of a set is often left still on purpose, but focus must always show

### AC36. An icon drawn as a background does not stop a control being checked

- **Given** a select with an arrow drawn as a small background image whose text fades on hover, a close button whose cross is a background image and which has no text, and a button with text over a picture
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for the select, nothing for the close button, and for the text over the picture `text-contrast` at 3.95:1 measured from pixels (AC45): a picture placed once that covers a quarter of the control or less is an icon, and a picture behind no text has nothing to be read against

### AC37. The browser's own focus ring passes

- **Given** a link on a dark band with no focus style of its own
- **When** the gate runs for focus
- **Then** it reports nothing: Chromium draws its default ring in two tones, dark inside white. Firefox and WebKit report the text colour as the ring's colour but paint their own blue (Firefox with white outside it), so there the ring is judged by the colours they paint

### AC38. In a radio group, only the button Tab stops on is checked in focus

- **Given** a group of three radio buttons with one chosen, a group of two with none chosen, and a radio button on its own
- **When** the gate runs for hover and focus
- **Then** it checks 6 in hover and 3 in focus (the chosen one, the first of the unchosen group, and the lone one), and reports none as unreachable

### AC39. A tick box drawn on its label is judged by what the label shows

- **Given** tick boxes that are clipped away or transparent, whose labels (or the labels' pseudo-elements) show focus with a clear outline, a faint ring, a thicker border with a ring, or nothing
- **When** the gate runs for focus
- **Then** it passes the clear ones, reports `focus-contrast` for the faint ring and `no-change` for the two that show nothing; what the invisible box itself would paint is not counted

### AC40. Controls inside open shadow roots are found and judged in place

- **Given** a web component with an open shadow root holding a button with a faint focus ring, and a link slotted into the component's dark card
- **When** the gate runs for hover and focus
- **Then** it checks both, reports `focus-contrast` for the button, and reports `text-contrast` for the slotted link against the card it is painted on, not the page

A closed shadow root cannot be searched; controls inside one are not counted.

### AC41. A fill swept in with a one-colour gradient is judged as that colour

- **Given** links on a dark band whose hover grows a white one-colour gradient from an underline to the whole link: one whose text turns dark, one whose text stays white, and one whose fill covers only half the link
- **When** the gate runs for hover
- **Then** it reports nothing for the first, `text-contrast` at 1:1 for the second, and for the third `text-contrast` measured from pixels where the fill does not reach (AC45): a gradient whose stops are all one opaque colour and which covers the element is a fill of that colour

### AC42. The pressed state is judged without clicking anything

- **Given** a button that turns pale while pressed, one that turns darker, a link to another page, and a text field
- **When** the gate runs for `active`
- **Then** it holds the real pointer down on the two buttons and the link (not the field: pressing a field opens or edits it), reports `text-contrast` at 1.8:1 for the pale button (and its fading edge as advice), and leaves the page where it was: no click reaches the page, nothing has focus and nothing is followed. Pressed feedback is not required, so `no-change` is never reported for `active`. A fourth button that sinks 2px while pressed is judged like the others, not reported as `not-same-element`: `:active` shows the press landed on it

### AC43. A focused control hidden behind a fixed banner fails

- **Given** a link that takes focus while it sits entirely under a banner fixed to the bottom of the window, and the same page with `scroll-padding-bottom`
- **When** the gate runs for focus
- **Then** it reports `focus-obscured` for the link, naming the banner, on the first page and nothing on the second (WCAG 2.4.11). A control only partly covered passes
- **And given** a page with `scroll-behavior: smooth` and links far apart, **then** it reports nothing: the gate waits for the scroll to finish before it looks

### AC44. In forced colours a focus ring made of shadow alone disappears

- **Given** links whose focus is shown by a box-shadow alone, by an outline, and by a box-shadow with a transparent outline
- **When** the gate runs for focus in the `light` and `forced-colors` themes
- **Then** all three pass in light, and in forced colours it reports `no-change` for the shadow alone: the browser drops box-shadows there and shows transparent outlines. Forced colours are switched off again afterwards
- **And in** WebKit, which answers the `forced-colors` media query but replaces no colours, **then** it reports one `not-checked` for the theme and checks nothing in it, never passing it unread
- **And when** it runs for hover in forced colours over a link whose hover only changes colour, **then** it reports nothing: the browser replaces the page's colours there, so `no-change` is not reported for hover in forced colours

### AC45. Over a picture or gradient, contrast is read from pixels

- **Given** a button with dark text on a light gradient, and two white links on a dark photograph, one with a white focus ring and one with a dark one, and a white link with a line drawn under it on hover
- **When** the gate runs for hover and focus
- **Then** it reports none of them as `not-checked`, passes the first two and the underlined one (the label is read against what is behind its letters, not against a line under them), and reports `focus-contrast` for the dark ring; the text it hid to see behind it is put back and no attribute or inline style is left on the page (ADR 0005)

### AC46. Known faults can be set aside, and a stale allowance is reported

- **Given** a page with one `text-contrast` fault, and `allow` naming that fault and another that does not exist
- **When** the gate runs
- **Then** `faults` and `groups` are empty, the fault is in `allowed`, and the allowance that matched nothing is in `unused`. An allowance matches on kind and selector, and on theme and state only when it names them, and must give a reason. `too-few` cannot be allowed

### AC47. A readable report and a one-line assertion

- **Given** a page with one fault, and a page with none
- **When** a test calls `assertStates`
- **Then** on the first it throws an error whose message is the formatted report (the count, what was checked, and each group once with its example and detail) followed by an `allow` list for those faults that can be pasted in as it is, one entry per group with a reason to fill in, and on the second it returns the report, which `formatReport` prints as "no faults" with what was checked

### AC48. Notices over the page are closed only when asked, and reported

- **Given** a page with a cookie notice fixed to the bottom (with "Cookie settings", "Accept all" and "Reject all") and a newsletter box fixed over the first link
- **When** the gate runs without `dismiss`
- **Then** it closes nothing and reports `focus-obscured` for the links under them: the page is checked as a visitor first meets it
- **And when** it runs with `dismiss: true`, **then** it presses "Reject all" (refusing before accepting, and never a settings button), lists the notice in `dismissed`, and leaves the newsletter box alone: only cookie notices are recognised
- **And when** it runs with a list of selectors, **then** it clicks each one that is on the page first, lists every one (with `clicked: null` for one that was not found), closes the cookie notice too, and reports no faults. The formatted report says what was closed. A notice that arrives after the run starts is closed before the next pass

### AC49. A sticky header that hides focus only going backwards is caught

- **Given** a page with a header fixed to the top of the window and a long list of links
- **When** the gate runs for focus
- **Then** it reports `focus-obscured` for links that end up under the header when reached with Shift+Tab, naming the header and saying it was going backwards, although tabbing forwards brings every link in at the bottom of the window, in view. With `scroll-padding-top` set it reports nothing
- W3C's two working examples for failure F110 (sticky header, sticky footer) are run by hand before a release; they are not copied into this repository

What these three have in common, and what every check in the gate should: they can only be seen by interacting with the page. A state that stays put once set (checked, selected, invalid, disabled) can be set by a test and checked by a rest-state checker, and is not this gate's job.

AC16 to AC23 came from the first runs against two real sites (2 December 2026), where each of these produced false alarms. AC24 to AC31 came from runs against a public-sector site built to a high accessibility standard and an accessibility consultancy's site, where nearly every fault was a false alarm. AC32 to AC39 came from that site's remaining unchecked controls, a request to cover dialogs, and runs against pages built from eight open-source design systems.

AC50 to AC67 came from an independent review on 3 December 2026, which ran the gate against 26 hand-written pages and planted 16 bugs in it, and filed what it found as issues.

### AC50. Text is judged against what is painted behind it, whatever painted it

- **Given** a button whose hover fill is drawn by `::before`, a link whose hover fill is a child element, a link over a positioned sibling's dark background, and a caption over an `<img>`, with a passing twin of the first and the last
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for the four whose painted contrast is below the threshold and nothing for the two above it, each measured from pixels; none is passed unread or failed against a colour that is not there
- The same child fill and sibling layer written with `pointer-events: none`, which takes them out of the paint stack the browser reports, are caught as well: such layers are found by where they are, at any depth, so one nested inside a wrapper is caught too
- The search for such layers goes outwards from the control, so one beside a control 4,000 elements down a page is found

### AC51. Every run of text in a control is judged

- **Given** a button with two text runs whose second turns `#eeeeee` on white in hover, a twin whose second run only gains an underline, and a two-run link over a gradient whose second run fades
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for the first at the second run's ratio (1.16:1) and for the third from pixels, and nothing for the twin
- A button with one run already at 2.32:1 at rest and another that turns `#999999` in hover is reported at 2.85:1, from styles and from pixels: each run is compared with itself at rest (AC68), so one that was already short does not hide another

### AC52. A filter is never passed unread

- **Given** a button whose hover sets `filter: opacity(.15)`, and one inside a wrapper whose hover adds a `drop-shadow()` filter
- **When** the gate runs for hover, with and without `hoverChange`
- **Then** it reports `not-checked` for it, naming the filter, and never `no-change`: neither styles nor the pixel path (which takes the text colour from styles) can measure it. The second is measured as usual: a drop shadow, or a filter set to do nothing, changes no colour
- The same fading done on the span that holds the text: `opacity` there is read from pixels and reported as `text-contrast`, and a `filter` there is `not-checked`

### AC53. Focus on a control an ancestor clips away is reported as hidden

- **Given** a link inside a panel collapsed with `max-height: 0; overflow: hidden`, which Tab still reaches, a link that wraps over two lines, and a link inside a scrolling box
- **When** the gate runs for focus
- **Then** it reports `focus-obscured` for the first, naming the panel, and nothing for the other two
- A link inside a panel cut away with `clip-path` is reported too, naming that panel

### AC54. The Tab pass goes all the way round before giving up

- **Given** a page with 14 links outside `include` before two included buttons, and a page with a 12-link iframe before a button
- **When** the gate runs for focus
- **Then** it judges every included control in focus and reports none as unreachable. The pass ends when a lap of the page brings nothing new, not on a count of stops that are not controls

### AC55. Colours in `oklch()` and `display-p3` are measured

- **Given** a button styled in `oklch()` whose hover label drops below 4.5:1, and one styled in `display-p3` that keeps its contrast
- **When** the gate runs for hover and focus
- **Then** it reports `text-contrast` for the first, nothing for the second, and neither as `not-checked`. A colour outside sRGB is measured as the nearest sRGB colour

### AC56. Controls taken out of the Tab order or pointer reach on purpose are left out

- **Given** a tablist with a roving tabindex, a link with `tabindex="-1"`, a disabled link with `pointer-events: none`, and a `div role="button"` with no `tabindex`
- **When** the gate runs for hover and focus
- **Then** it reports only the `div` as unreachable, and `checked` does not count the controls it left out of each pass

### AC57. A control over a gradient below the fold is still read from pixels

- **Given** two links over a gradient 1600px down the page, one of which fades when focused
- **When** the gate runs for focus
- **Then** it reports `text-contrast` for the one that fades and nothing for the other; neither is `not-checked`

### AC58. An `aria-disabled` control is not judged for contrast, but must show focus

- **Given** two greyed buttons with `aria-disabled="true"`, one with a focus style and one without
- **When** the gate runs for hover and focus
- **Then** it reports no contrast fault for either (WCAG 1.4.3 and 1.4.11 except inactive components), and `no-change` in focus for the one with no focus style
- A third, which gets paler still on hover, is not reported for that either

### AC59. Text not painted in its colour is measured as painted, or not at all

- **Given** a link whose text is a gradient clipped to its letters, and a link whose hover sets `-webkit-text-fill-color: #999999`
- **When** the gate runs for hover
- **Then** it reports the first as `not-checked`, naming `background-clip`, and the second as `text-contrast` at 2.85:1; never a fault at 1:1 for transparent text

### AC60. A hover that shifts the control with layout is followed

- **Given** a link whose hover sets `position: relative; top: -3px`, and one whose hover adds a top margin and fades its label
- **When** the gate runs for hover
- **Then** each is compared with itself where it now sits: nothing for the first, `text-contrast` for the second, and AC3 still holds
- A link whose hover moves it 300px, out from under the pointer, is `not-same-element`: the pointer follows only while the point it first aimed at is still inside the control

### AC61. A link inside an inline SVG is judged by its fill

- **Given** two inline SVGs with a link in each, one whose text fades on hover
- **When** the gate runs for hover and focus
- **Then** neither is reported as `not-same-element`, and the one that fades is reported as `text-contrast`

### AC62. A page with no doctype is checked like any other

- **Given** a page with no doctype holding a button whose label fades on hover and when pressed
- **When** the gate runs for hover and active
- **Then** it reports `text-contrast` for the button in each, not `not-checked`

### AC63. The packed package runs in a fresh project

- **Given** the packed tarball installed in a fresh Playwright project, with and without `"type": "module"`
- **When** the README's first test is run against a good page and a broken one
- **Then** it imports the library and runs in both, passing the first and failing the second with a report
- Checked by `npm run test:package`, which CI runs on the development Node and on Node 20, not by an acceptance test.

### AC64. The README's tests allow enough time

- **Given** a reader who copies a test from the README onto a page with 100 controls
- **When** they run it
- **Then** it finishes or fails with a report, not with a Playwright timeout: every test the README shows sets a longer timeout, and it says how long to allow
- Checked by a unit test that reads the README. The 84-link fixture takes about 22 seconds for hover and focus in one theme in Chromium, down from 39.

### AC65. Closing notices never presses a button on anything but a cookie notice

- **Given** a dialog that mentions consent to terms of sale, with "I agree, place order" and "Cancel" buttons, a bar about cookies whose only control is a link to another page, and a real cookie notice
- **When** the gate runs with `dismiss: true`
- **Then** it closes the cookie notice, clicks nothing in the dialog, does not follow the link, and lists the bar with `clicked: null`
- A dialog that mentions the cookie policy beside terms of sale and a card being charged is left alone, and a notice about cookies whose only button is "Accept and confirm booking" is listed with `clicked: null`
- A notice about cookies that is left alone because it also mentions money is still listed, with `clicked: null`: it is over the page all the same

### AC66. A custom theme is undone after each of its passes

- **Given** a custom theme that sets `data-theme` on `<html>` and breaks the focus ring only in that theme
- **When** the gate runs for hover and focus with `themes: ['light', custom]`
- **Then** the fault is reported once, under the custom theme, and the attribute is gone when the gate returns. Only attributes of `<html>` and `<body>` that `apply` changed are put back

### AC67. A control inside a faded ancestor is read from pixels

- **Given** a link inside a box with `opacity: 0.8`, whose hover turns its label `#595959`
- **When** the gate runs for hover
- **Then** it reports `text-contrast` at the ratio that is painted (about 4.3:1), not the 7:1 its styles say

AC68 to AC70 are the three issues from that review that changed what counts as a fault or what the public API means, decided by the maintainer in conversation on 3 December 2026.

### AC68. A label that already fails at rest is reported only when a state makes it worse

- **Given** three links whose `#aaaaaa` label is 2.32:1 on white at rest: one unchanged in hover, one that turns `#cccccc`, one that turns `#999999`
- **When** the gate runs for hover and focus
- **Then** it reports `text-contrast` only for the second, in hover, at 1.61:1, saying it is down from 2.32:1 at rest. A label that fails the same at rest and in a state is a rest-state checker's to report, as an edge that never stood out already was. Read from pixels, worse means by more than 0.05
- Fixtures for earlier criteria that relied on a label failing at rest (AC6, AC20, AC30, AC32, AC36, AC40) now pass at rest and fail in the state

### AC69. A focus change too faint to see fails

- **Given** buttons with no outline whose only focus style is a fill change of 1.04:1, a soft shadow at 8% black, a one-step colour change, a grey fill at about 1.7:1, and a clear change of fill and text
- **When** the gate runs for focus
- **Then** it reports `no-change` for the first three, giving the ratio, advice (`focus-contrast`) for the fourth, and nothing for the fifth
- This applies only when focus shows no outline, ring or changed border, and nothing else about the control changed (an underline, its size, something inside it): then the change is the largest contrast between its fill, its text or its shadow before and after. Below 1.5:1 is a fault: WCAG 2.4.7 says "visible" and gives no figure, so the floor is this tool's own, set low. From there to 3:1 is advice
- A border that changes by one step of colour, and an outline drawn exactly over a border of its own colour, are `no-change` too; a strong soft glow passes

### AC70. An allowance names controls with a CSS selector

- **Given** two links that fail in hover, printed by the gate as `.tag.big` and `#in-nav`
- **When** the gate runs with an allowance for `.tag`, one for `.other` and one that is not valid CSS
- **Then** both faults are in `allowed` and the other two allowances are in `unused`; an allowance for `nav .tag` sets aside only the second, and one for `.tag.big`, as printed, only the first
- `Allowance.selector` is matched against the control with `element.matches`, in the page, and the selector a fault prints always matches that fault, so lists written before this keep working

### AC71. A run of text that comes or goes in a state does not hide another that fades

- **Given** a link with one run already too pale at rest, a second that turns `#999999` in hover, and an arrow that only shows in hover; a twin whose second run stays dark; a link whose arrow appears in `#cccccc`; and one whose pale run is hidden in hover as another fades
- **When** the gate runs for hover
- **Then** it reports `text-contrast` for the first (2.85:1, from styles and from pixels), the third (1.61:1) and the fourth, and nothing for the twin
- Runs are matched by the element that holds the text, not by their order, and a run that was not there at rest is judged as it stands, not against the worst there was: an arrow that appears at 2.85:1 beside a run already at 2.32:1 is reported
- A link where a script puts an element in on hover, moving every run along by one, is still reported for the run that fades (2.85:1), not for its neighbour

### AC72. A tick box whose focus ring is drawn inside its label is judged by that ring

- **Given** hidden tick boxes whose labels hold a box drawn as a sibling of the input: one whose box gains a dark outline in focus, one whose box shows nothing, one whose box gains an outline of `#f0f0f0` on white, and one whose box always has a dark outline and shows nothing more in focus
- **When** the gate runs for focus
- **Then** it reports nothing for the first, `no-change` for the second and fourth, and `focus-contrast` for the third: the elements inside the label count as stand-ins as the label does, and only what changes in focus counts as an indicator

### AC73. Two focus layers that stand out only from each other pass

- **Given** on a `#a0a0a0` page, a button whose focus is a 2px `#555555` outline over a 4px white ring, and a twin with the outline alone
- **When** the gate runs for focus
- **Then** it passes the first, because the outline and the ring are 7.46:1 against each other though each is under 3:1 against the page, and reports `focus-contrast` at 2.86:1 for the second

AC74 to AC85 are the text spacing state proposed for 0.2 (ADR 0008). Each fixture fits its text exactly at rest, so anything lost is the spacing's doing. They are not built until the maintainer approves the API change.

### AC74. Text that the spacing pushes out of a clipping box fails

- **Given** a box sized to its two lines of text with `overflow: hidden`, a button sized to its label with `overflow: hidden`, and a box with `overflow: clip`
- **When** the gate runs for `text-spacing`
- **Then** it reports `text-clipped` for each, saying how far the text now runs past the box

### AC75. Clipping across fails as clipping down does

- **Given** a label with `white-space: nowrap` and `overflow-x: hidden` that fits its text at rest
- **When** the gate runs for `text-spacing`
- **Then** it reports `text-clipped` across, not nothing

### AC76. A box that scrolls is not a clip

- **Given** a box of fixed height with `overflow: auto` whose text grows past it
- **When** the gate runs for `text-spacing`
- **Then** it reports nothing: the text can still be reached

### AC77. Text that spills over its neighbour fails

- **Given** a box sized to its text with `overflow: visible`, followed by another paragraph, so the spaced text runs over it
- **When** the gate runs for `text-spacing`
- **Then** it reports `text-overlap` for the first run, naming the run it now covers

### AC78. Overlap or clipping that was there at rest is not the spacing's

- **Given** a badge positioned over a card title at rest, a line-clamped teaser already clamped at rest, and a one-pixel visually hidden skip link
- **When** the gate runs for `text-spacing`
- **Then** it reports nothing for any of them: each was clipped or overlapping before the spacing, which is a rest-state checker's finding

### AC79. A fixed or sticky header that text scrolls under is not overlap

- **Given** a page with a sticky header and a paragraph that, once spaced, sits under it at the scroll position measured
- **When** the gate runs for `text-spacing`
- **Then** it reports nothing

### AC80. A longer ellipsis is advice, not a fault

- **Given** a one-line link with `text-overflow: ellipsis` that shows all its words at rest and hides some once spaced
- **When** the gate runs for `text-spacing`
- **Then** `Report.advice` has `text-truncated` for it, saying a person should check the page offers a way to read the rest, and `faults` is empty

### AC81. Text inside an open shadow root is spaced and judged

- **Given** a custom element whose open shadow root holds a box sized to its text with `overflow: hidden`
- **When** the gate runs for `text-spacing`
- **Then** it reports `text-clipped` for the run inside the shadow root

### AC82. Spacing that does not take effect is never passed

- **Given** a box whose text sets `letter-spacing`, `word-spacing` and `line-height` inline with `!important`
- **When** the gate runs for `text-spacing`
- **Then** it reports `not-checked` for that run, naming the properties that did not change, and judges the rest of the page

### AC83. A strict style policy does not stop the check

- **Given** a page served with `Content-Security-Policy: style-src 'self'` and a box sized to its text with `overflow: hidden`
- **When** the gate runs for `text-spacing`
- **Then** it reports `text-clipped`, or, in an engine that refuses the sheet, `not-checked` for the theme with the reason; never a pass

### AC84. Themes, counts and allowances work for the new state

- **Given** a page whose dark theme only uses a fixed-height card
- **When** the gate runs with `themes: ['light', 'dark']` and `states: ['text-spacing']`
- **Then** it reports `text-clipped` in `dark` only, `checked` counts the runs measured in each theme, an allowance for that kind and selector sets it aside, and a page with no text fails `too-few`

### AC85. A fluid page passes, and is left as it was found

- **Given** a page of paragraphs, a list, buttons and a form laid out without fixed heights
- **When** the gate runs for `text-spacing` in Chromium, Firefox and WebKit
- **Then** `faults` and `advice` are empty, and afterwards no adopted sheet, stamp or changed style is left on the page

### AC15. The README is enough to start

- **Given** a reader who has only the README and a project with Playwright installed
- **When** they follow it
- **Then** they can install the package, add a test, see it fail on a broken state, read the fault, and know every option, with an example of each
- Checked by a fresh-context review of the README, and by a test that runs the README's first example and expects the output it shows, word for word.

## Test tiers

Unit tests (Vitest) for the pure parts: contrast, compositing, judging and grouping. Acceptance tests (Playwright test) drive real Chromium, Firefox and WebKit against the fixture pages, loaded from disk with `file://`; there is no server and nothing in the page is faked (ADR 0003). Nothing here needs a device.
