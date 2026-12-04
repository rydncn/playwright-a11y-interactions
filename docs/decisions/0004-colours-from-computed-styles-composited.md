# 4. Colours from computed styles, composited up the tree

**Status:** accepted · **Date:** 2026-11-26 · **Replaces:** none · **Extended by:** ADR 5 (the screenshot fallback)

## Context

Contrast needs the colour of the text or edge and the colour actually behind it. The first version of the gate took the first ancestor whose background was not fully transparent and treated it as solid, so a 15% white card on a dark section read as white.

## Decision

The gate reads computed colours, converts them to sRGB, and composites every semi-transparent background from the control up to the first opaque one (the canvas, white or the page's own colour, if none). A background image, gradient, `backdrop-filter` or `mix-blend-mode` anywhere on that path makes the result `not-checked` for that control, reported as such and never as a pass. Contrast follows WCAG 2.2 (relative luminance and the 4.5:1, 3:1 and large-text thresholds).

## Rejected options

- **Sampling pixels from a screenshot:** handles images and gradients, but anti-aliasing and the text itself make the sample noisy, and it cannot say which colour is the text and which is behind it. Planned as a fallback for the `not-checked` cases, not as the main path.
- **APCA:** not part of WCAG 2.2, which is what teams are held to. Could be added as an extra report later.

## Consequences

Plain colour backgrounds, which are most controls, get an exact answer. Images and gradients are visible as a gap in the report until the screenshot fallback lands.
