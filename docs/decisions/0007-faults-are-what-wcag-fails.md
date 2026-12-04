# 7. Faults are what WCAG fails; the rest is advice or a house rule

**Status:** accepted · **Date:** 2026-12-03 · **Replaces:** none (narrows what AC5, AC7 and AC8 count as a fault)

## Context

A review of the gate against other tools, on pages it was not written for, found it reporting things as failures that WCAG 2.2 does not fail:

- `no-change` on hover. WCAG asks for a visible focus indicator (2.4.7) and nothing of hover. On one of W3C's own example pages this produced 40 faults and buried the real one.
- `edge-contrast` on a labelled button. 1.4.11 asks 3:1 of the visual information required to identify a control. Where a readable label identifies it, a fading border or fill is worse design, not a failure.
- `focus-contrast` on a browser's own focus ring. 1.4.11 exempts appearance determined by the user agent and not modified by the author.

It also missed a failure WCAG does describe: W3C's sticky-header example for 2.4.11, because it tabbed forwards only and forward Tab brings each control in at the bottom of the window.

A tool that fails a build has to be right about what a failure is. An accessibility specialist reading the report will check each kind against the success criterion it cites.

## Decision

- A **fault** is something the gate can tie to a WCAG 2.2 AA success criterion: label contrast in a state (1.4.3); the edge of a control with no visible label, or of a form field, falling below 3:1 (1.4.11); a focus indicator the page styled that is below 3:1 (1.4.11); no visible change in focus (2.4.7); a focused control entirely hidden (2.4.11). Opted-in house rules are faults too, because the project asked for them.
- **Advice** is reported in `Report.advice` and printed, and never fails `assertStates`: a labelled control whose edge fades, and a faint focus ring that is the browser's own.
- "Hover must change something" becomes the house rule `hoverChange`, off by default.
- Focus is tabbed forwards and then backwards. A control hidden only on the way back is a `focus-obscured` fault that says so.
- A failing ratio is never printed rounded up to the figure it needed (4.4999 is shown as 4.49, not 4.50).

## Amendment, 3 December 2026: two decisions after an independent review

- **A label that already fails at rest** is reported in a state only when the state makes it worse. Before, it was reported once per state and theme, which repeated a rest-state checker's finding up to four times and contradicted what the README said the gate was for. This matches the edge check, which has always compared a control with itself.
- **A focus change too faint to see** is a fault. "No visible change" used to mean no change at all, so a fill that moved by 1.04:1 passed as a focus indicator; the review called this the main way a missing indicator got through. WCAG 2.4.7 says "visible" and gives no figure, and 2.4.13 (AAA) asks 3:1 between focused and unfocused. The gate fails below 1.5:1, a floor of its own set low enough that nobody would call what is under it visible, and gives advice from there to 3:1. It applies only where the change can be put as a ratio (fill, text colour, shadow, and nothing else changed).

## Rejected options

- **Keep them as faults and let people allow-list them:** the default is what a first-time user and a reviewer see. Forty false failures on a neutral page is the first impression.
- **Drop edge contrast for labelled controls altogether:** it is the finding the gate was first written for, and still worth knowing; it is only not a WCAG failure.
- **Scroll each control to the top of the window to find sticky headers,** as A11y Pulse does: it finds more, but it is a position no keyboard user was necessarily put in. Shift+Tab is a state a real person reaches.

## Consequences

The default run is quieter and every fault names a criterion a reviewer can check. Projects that relied on hover `no-change` must turn on `hoverChange`. The backwards pass adds one measurement per control to the focus pass. Whether a label "still identifies" a control is judged only by its being visible text; a label that itself fails contrast is reported as `text-contrast`, so the two findings arrive together.
