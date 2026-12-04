# 6. Three engines, and what each one paints

**Status:** accepted · **Date:** 2026-12-03 · **Replaces:** none (extends ADR 3, which ran the acceptance tests in Chromium only)

## Context

Version 0.1 was built and tested in Chromium. A focus ring that passes in Chromium can fail in Firefox or Safari, and people run their Playwright tests in all three. The first run of the acceptance tests in Firefox and WebKit passed 164 of 168; the four failures had three causes, each a place where the engines differ in what they report or do, not in what the page says.

## Decision

Every acceptance test runs in Chromium, Firefox and WebKit, in CI. The gate keeps one code path, with three engine differences handled where they arise:

- **The browser's own focus ring.** For `outline-style: auto`, Firefox and WebKit report the text colour as the outline colour but paint their own: Firefox its accent blue with white outside it, WebKit one blue ring. The gate judges the colours they paint (taken from captures of their Linux builds), as it already did for Chromium's dark-and-white ring.
- **Tab at the end of the page.** Firefox does not wrap from the last control to the first; focus leaves the page. When Tab stops moving focus, the gate starts again from the top.
- **Forced colours.** WebKit answers the `forced-colors` media query when Playwright emulates it but replaces no colours. The gate tests whether colours are really forced (a box-shadow disappears) and, where they are not, reports the theme once as `not-checked`.

## Rejected options

- **Chromium only, and say so:** honest, but a gate for hover and focus that cannot run where a third of the differences are is half a gate.
- **Reading the default ring from pixels:** exact for the machine it runs on, but slow for every control with a default ring, and the style path already has the answer once the painted colours are known.
- **Skipping forced colours in WebKit silently:** a pass the gate did not earn.

## Consequences

The default-ring colours are constants taken from Playwright's Linux builds. Safari on a Mac paints the user's accent colour, so the figure there is close, not exact; the README says so. Firefox and WebKit cannot be installed in every development environment, so a change is only known to hold in all three once CI has run.
