# Handoff

**2026-12-08.** Version 0.1.0 is on npm (published 4 December): 73 acceptance criteria in `docs/design.md`, each with a fixture page and a test that names it, passing in Chromium, Firefox and WebKit, and unit tests for the pure parts. It has been run against four real sites and pages built from eight open-source design systems, and through an independent review that planted bugs to test the tests.

Since 0.1.0: releases are staged through npm trusted publishing (`.github/workflows/publish.yml`), a security policy points to private reporting, and a check keeps Claude Code session links out of commits and pull requests. The README is shorter, with the full limits in `docs/limits.md` and the method in `docs/how-it-works.md`.

Next:

- **0.2, proposed 9 December 2026:** a text spacing state (WCAG 1.4.12). ADR 0008, AC74 to AC85 in `docs/design.md` and `docs/plans/001-text-spacing.md` wait for the maintainer's approval of the API change; nothing is built yet. Target size, line length, reflow and text resize were considered and left out of 0.2.
- Under discussion, not planned: an opt-in pass that presses each control that declares a state (`aria-expanded`, `aria-pressed`) and checks that what a screen reader is told matches what is shown. It would need an ADR, since the gate does not click anything today.
