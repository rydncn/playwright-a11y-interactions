# 8. Text spacing is a state, judged against the page at rest

**Status:** proposed · **Date:** 2026-12-09 · **Replaces:** none (extends ADR 0001 and ADR 0007 to a fourth state)

## Context

WCAG 2.2 success criterion 1.4.12 (AA) says that a reader who sets line height to 1.5 times the font size, paragraph spacing to 2 times, letter spacing to 0.12 times and word spacing to 0.16 times must lose no content or functionality. Readers do this with a stylesheet of their own, an extension or a bookmarklet. The widely used checkers test a page as it loads, so none of them enters this state: axe's only related rule, `avoid-inline-spacing`, looks for inline `!important` spacing that would block the reader's stylesheet. Like hover and focus, it is a state a load-time checker never sees, which is what this library is for.

A gate written for the maintainer's own site applies the four values with `addStyleTag` and fails on sideways scrolling, or on an element with vertical `overflow: hidden` whose content is taller than its box. Run against test pages whose right answers were known (9 December 2026), it caught a box or button sized to its text that clips it, and missed five kinds of failure: text that spills over the next block, a one-line ellipsis that hides more words, `overflow: clip`, clipping across rather than down, and text inside an open shadow root. It reported text that was already clipped before the spacing was applied, and a page that was already too wide, as text spacing failures. Under `style-src 'self'`, `addStyleTag` throws, so it cannot run on many production sites; a constructable stylesheet applied under the same policy in Chromium.

W3C's [Understanding 1.4.12](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing) says what counts:

- "Vertical text cut off is a failure" and "Overlapping text is a failure".
- An ellipsis is acceptable if "a mechanism is provided to reveal the truncated text on the page"; "if there is no mechanism to show the truncated text, it fails this success criterion."
- It is not a failure if the reader's tool fails to set the properties, unless the content is "actively and purposely preventing the properties from being added".
- Images of text, text in `canvas` and captions burned into video are not expected to adapt.

The maintainer asked, on 9 December 2026, for whatever follows WCAG.

## Decision

**A fourth state.** `'text-spacing'` joins `State`. It is off by default in 0.2 and turned on by naming it in `states`. It runs once per theme, after the hover, focus and pressed passes, with the pointer off every control and nothing focused. `Report.checked` counts the runs of text it measured, so `minimum` still fails a run that checked nothing. WCAG says nothing about the API's shape; this one adds one value to an existing union instead of a second function, and themes, `allow`, grouping, `formatReport` and `assertStates` work unchanged.

**How the spacing is applied.** The criterion's four values, `!important`, in a cascade layer, from a constructable stylesheet adopted by the document and by every open shadow root. A layer's `!important` declarations outrank the page's unlayered `!important` ones, which is the nearest an author-origin sheet comes to the precedence a reader's own stylesheet has. A constructable stylesheet is not inline style, so a policy that refuses inline style does not stop it. Paragraph spacing applies to `p`, as in W3C's own test stylesheet. The sheets are removed afterwards, so the page is left as it was found (AC14).

**Proof that it applied.** After applying, the gate reads back the computed `letter-spacing`, `word-spacing` and `line-height` of every run of text it will judge. A run whose spacing did not change to the criterion's values is reported `not-checked`, naming the property and, where it can tell, why (inline `!important`, a policy that refused the sheet). The gate never judges text it did not space. Whether an author's inline `!important` is "actively and purposely preventing" the reader is left to axe's `avoid-inline-spacing`, which is built for that question.

**Each run compared with itself.** Before applying, the gate stamps and measures each run of text: its line boxes (from a `Range`), every ancestor that clips it, and which other runs it touches. After applying and waiting for fonts and two quiet frames, it measures the same runs again. Only what the spacing caused is judged. Text already clipped, truncated or overlapping at rest, including the one-pixel visually hidden pattern, is a rest-state checker's finding and is not reported, as ADR 0007's amendment already decided for labels that fail at rest.

**What is a fault, following the criterion:**

| Kind             | Fault or advice           | When                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-clipped`   | Fault (1.4.12)            | A run's line boxes now pass more than the tolerance beyond an ancestor with `overflow: hidden` or `clip` on that axis, down or across, where at rest they did not. An ancestor that scrolls (`auto`, `scroll`) is not a clip: the text can still be reached. `text-overflow: ellipsis` and line clamps are judged as truncation instead |
| `text-overlap`   | Fault (1.4.12)            | A run's line boxes now cross another run's by more than the tolerance in both directions, where at rest they did not touch. Neither run may be `position: fixed` or `sticky` (scrolling moves one past the other), hidden from assistive technology, or transparent                                                                     |
| `text-truncated` | Advice                    | An ellipsis or line clamp now hides more of a run than it did at rest. W3C fails this only when the page offers no way to reveal the text, which a tool cannot see, so it is reported for a person to check, never failed                                                                                                               |
| `not-checked`    | Fault, as for every state | The spacing did not take effect on a run, or the run moved for a reason other than the spacing (`not-same-element`)                                                                                                                                                                                                                     |

The tolerance is 2 CSS pixels to start, and is set from the three engines' runs of the acceptance fixtures (ADR 0006), never loosened to make a real page pass.

New sideways scrolling is not reported. Text that can be scrolled to is not lost, and a page too wide at 320 pixels fails 1.4.10, Reflow, whether or not the spacing is applied. Images of text and `canvas` are not runs of text and are not measured.

## Rejected options

- **Overlap as advice only, because detection is a heuristic.** W3C names overlap as a failure in so many words. Comparing each run with itself at rest removes the deliberate overlaps that make overlap checks noisy (a badge over a card, a caption over a picture), because those overlap before the spacing too. What is left is overlap the spacing caused, which is the failure W3C describes. If the real-site run before release shows false alarms that the baseline does not remove, this is revisited in a new ADR rather than downgraded quietly.
- **Truncation as a fault.** It fails only without a way to reveal the text, and the gate cannot tell. Failing it would make the gate wrong whenever a page does the right thing.
- **A separate `checkTextSpacing` function.** A second report shape, a second `allow` list and a second assertion for one more state the reader puts the page in. The fourth state reuses all of them.
- **`addStyleTag`, as the site's gate does.** Throws under a strict content security policy, so the gate could not run on many of the sites that most need it.
- **Asking callers for Playwright's `bypassCSP`.** It is a browser context option the library cannot set on a page it is handed, and a test run with the page's security policy switched off is not the page a reader meets.
- **The site's rule: fail on any vertical `overflow: hidden` whose content is taller than its box.** It cannot tell the spacing's damage from what was there before, and misses clipping across and `overflow: clip`.
- **Building on `@a11y-pulse/text-spacing-audit`.** It does much of this, but under the PolyForm Shield licence, which forbids use in a competing product. This library is MIT. Its source was not read for this design; the method comes from W3C's Understanding document and the test pages above.

## Consequences

The public API gains one `State` value and three `FaultKind` values: a one-way door that needs the maintainer's approval. Projects that switch on `'text-spacing'` should run their test at 320 pixels and at a desktop width, because the caller still sets the viewport (the README says so). A page measured twice per theme takes longer on long pages; a cap, if one is needed, is reported in the report, never applied silently. Paragraph spacing reaches only `p` elements, iframes and closed shadow roots are not entered, and text in panels the test has not opened is not checked; `docs/limits.md` lists these. The site's own gate can be replaced by the library once 0.2 ships.
