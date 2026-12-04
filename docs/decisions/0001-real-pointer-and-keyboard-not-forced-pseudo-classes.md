# 1. Enter states with a real pointer and keyboard, not forced pseudo-classes

**Status:** accepted · **Date:** 2026-11-26 · **Replaces:** none

## Context

The gate has to see a control as a person sees it under the pointer or after tabbing to it. Browsers offer three ways to get there from a test, and they disagree about what they show.

## Decision

Hover is entered by moving Playwright's mouse over the control (`locator.hover()`), focus by pressing Tab until the control is focused, so `:focus-visible` applies as it does for a keyboard user. Before measuring, the gate waits for every running animation on the control and its ancestors to finish (`getAnimations()`), not for a fixed delay.

## Rejected options

- **Chrome DevTools Protocol `CSS.forcePseudoState`:** faster, and needs no pointer, but it applies only the pseudo-class: hover handlers in JavaScript never run, `:focus-visible` is decided by the browser's heuristics rather than a keystroke, and it exists only in Chromium. Kept in mind as an opt-in fast path once the real path is proven.
- **Rewriting stylesheets so pseudo-classes become classes**, as Storybook's pseudo-states addon does: its own README says there is no JavaScript API to toggle real pseudo states, it misses user-agent styles, and it would test a rewritten cascade rather than the site's. The cascade-layer bug this gate exists to catch could be hidden by the rewrite.
- **`element.focus()` from script:** most browsers do not match `:focus-visible` after a programmatic focus that follows a mouse event, so a site that styles only `:focus-visible` would be reported as having no focus indicator.

## Consequences

Each control costs a real pointer move and a Tab walk, so a large page takes seconds, not milliseconds. Reaching a control by Tab means walking the tab order; a control that cannot be reached that way is itself reported. Revisit the fast path if a full site run takes longer than a few minutes.
