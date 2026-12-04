# 5. Pixels where styles cannot tell

**Status:** accepted · **Date:** 2026-12-03 · **Replaces:** none (extends ADR 4, which planned it)

## Context

ADR 4 reads colours from computed styles and reports a control as `not-checked` when a background image, gradient, `backdrop-filter`, blend mode or faded ancestor is behind it. On a site with photographs behind its navigation and cards, that was over a thousand controls in one run: honest, but most of the report. Rest-state checkers leave the same controls for a person to review, so nobody was checking them in hover or focus at all.

## Decision

For a control the style path reports as blocked, and only for those, the gate reads the page's pixels:

- It hides the control's text (`-webkit-text-fill-color: transparent`, set inline and put back straight after, which changes no state), captures the control and a 12px margin with Playwright, and decodes the capture in the page on a canvas, so no image library is needed.
- **Text:** the text colour comes from computed styles (with every opacity above it applied) and is compared with each captured pixel under the text. The result is the label's contrast at its worst, leaving out the lowest twentieth of pixels so a stray pixel of underline or of a neighbour's edge does not decide it.
- **Edge and focus indicator:** the control's fill is taken as the typical (median-lightness) colour inside it, and what is behind it as the typical colour in a band 8 to 12px outside it. The style path's edge and indicator checks then run against those.

The fault says the figure came from pixels ("at its worst over what is painted behind it"). If the capture cannot help (none of the surrounding band is in view, or the text colour cannot be read), the control stays `not-checked`.

## Amendment, 3 December 2026: more ways to be sent here

A review found that the style path gave an exact but wrong answer whenever what was painted behind the text was not an ancestor's background. A control with text is now also sent to the pixel path when:

- the paint stack under its text (`document.elementsFromPoint`, at two points in each run) holds something visible that is not an ancestor of the text before the first opaque ancestor: a sibling laid behind it, a child that fills the control, an `<img>`, `<video>`, `<canvas>` or SVG;
- the control, an element between it and its text, or an ancestor up to the first opaque one has a `::before` or `::after` that is positioned, has a background and is more than 4px in each direction. A pseudo-element is not in the paint stack, so this is read from its styles.

Each run of text is read with its own colour and size, and the one furthest below what it needs is reported.

Two things are sent to neither path and reported as `not-checked`, because the pixel path takes the text's colour from styles: a `filter` on the control or anything around it, and text filled by its background (`background-clip: text` with a transparent fill). The rejected two-capture method would be the way to measure these, and its objection (it understates failures) still stands.

## Rejected options

- **Pixels for everything:** ADR 4's reasons stand. On plain backgrounds styles give an exact answer and say which colour is which; pixels give anti-aliased approximations.
- **Two captures, with and without text, to find the text's own pixels:** glyph pixels are anti-aliased, so the "text colour" found that way is lighter than the real one and understates failures.
- **An image-decoding dependency (such as `pngjs`):** a new dependency for something the browser already does.
- **The single worst pixel:** one pixel of a neighbouring border decides the result. **The average:** hides the dark corner of a photograph that makes a label unreadable.

## Consequences

Controls over pictures and gradients get a real answer in each state, which nothing else gives them. The edge and indicator figures over a picture are approximations against a typical colour, and are worded as such. Each blocked control costs two captures per pass, so pages with hundreds of them run slower. A picture that loads late or an animated background can change the answer between runs.
