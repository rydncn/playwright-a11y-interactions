# What it does not do

The limits of playwright-a11y-interactions 0.1, in full. The [README](../README.md) lists the main ones.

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
