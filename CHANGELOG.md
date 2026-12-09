# Changelog

What changed for people who use the library. Dates are when a version was published.

## 0.1.1, 9 December 2026

Nothing that changes what the library does.

- A shorter README on npm, with a picture of a catch. The repository also has an `ACCESSIBILITY.md` that sets out what the library promises.
- Published through npm trusted publishing, so the package carries a provenance statement linking it to the commit and workflow that built it.

## 0.1.0, 4 December 2026

The first version.

- `assertStates(page, options)` hovers, tabs to and, if asked, presses every control on the page, in each theme, and fails the test on a fault. `checkStates` returns the same findings as a report, and `formatReport` prints one.
- It finds a label that loses contrast in a state (WCAG 1.4.3), an edge that stops standing out on a control with no label or a form field (1.4.11), focus with no visible change or one too faint to see (2.4.7), a styled focus indicator below 3:1 (1.4.11), and a focused control entirely hidden behind something else, tabbing forwards or backwards (2.4.11).
- Themes: `light`, `dark`, `forced-colors`, and a site's own switch.
- Advice that never fails a test, and three house rules that are off unless asked for: `hoverChange`, `noRepaint` and `hoverUnderline`.
- Anything it cannot measure is reported as `not-checked` or `not-same-element`, never passed, and a run that checks fewer controls than `minimum` fails.
- `allow` sets known faults aside with a reason and reports allowances that no longer match; `dismiss` closes cookie notices, or clicks the buttons you name, before checking.
- Runs in Chromium, Firefox and WebKit, with Playwright Test 1.40 or later and Node 20.19 or later.
