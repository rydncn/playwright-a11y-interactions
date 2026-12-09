# Plan 1: the text spacing state (0.2)

**Status:** proposed. It becomes active when the maintainer approves ADR 0008 and the API change in `docs/design.md`; nothing here is built before that. · **Date:** 2026-12-09 · **Design:** AC74 to AC85

One pull request for the whole slice, opened as a draft and marked ready when every task below holds and the review is done. Each task starts with a fixture and an acceptance test that is seen to fail for the right reason.

## Tasks

1. **The type change.** Add `'text-spacing'` to `State` and the three kinds to `FaultKind`; `checkStates` accepts the state and, with nothing built yet, reports `not-checked` for it. Checked by a unit test of `judge` and a type test that the old option values still compile, so no existing caller breaks.
2. **Find and measure runs of text at rest** (stamp, line boxes from a `Range`, clipping ancestors, touching runs), in the document and open shadow roots. Checked by AC84's `too-few` and by a unit test of the pure comparison over recorded measurements.
3. **Apply and read back the spacing.** Constructable sheets in a cascade layer, adopted by the document and each open shadow root; wait for fonts and two frames; read back the computed spacing. Checked by AC82 and AC83, seen to fail first with `addStyleTag`.
4. **Judge clipping**, down and across, ignoring scrolling ancestors. Checked by AC74, AC75 and AC76.
5. **Judge overlap** against the runs each touched at rest, leaving out fixed and sticky ones. Checked by AC77, AC78 and AC79.
6. **Judge truncation as advice.** Checked by AC80.
7. **Shadow roots.** Checked by AC81.
8. **Leave the page as found** and count the runs. Checked by AC85 and the existing AC14.
9. **Three engines.** Run AC74 to AC85 in Chromium, Firefox and WebKit; set the tolerance from what each lays out (ADR 0006). Checked in CI.
10. **Real pages.** Run the state on the four real sites and the design-system pages 0.1 was tried on; record every finding as a true failure, a false alarm or not checked in the pull request. A false alarm the baseline does not remove becomes a fixture and a fix, or a new ADR. Checked by that table.
11. **Documents for users.** README (the state, both widths, the new kinds, the comparison with A11y Pulse's audit), `docs/limits.md`, `docs/how-it-works.md`, `CHANGELOG.md`. Checked by AC15's fresh-context README review.
12. **Review.** An independent review briefed with `docs/review-brief.md`; fix every must-fix test-first.

## Done when

AC74 to AC85 pass in all three engines in CI, every earlier criterion still passes, `npm run test:package` passes, the real-page table is in the pull request, and the review's must-fixes are fixed.
