# Handoff

**2026-12-04.** Version 0.1 is complete: 73 acceptance criteria in `docs/design.md`, each with a fixture page and a test that names it, passing in Chromium, Firefox and WebKit, and unit tests for the pure parts. It has been run against four real sites and pages built from eight open-source design systems, and through an independent review that planted bugs to test the tests.

Next:

- Publish 0.1.0 to npm (asks first), then change the README's status note and install instructions.
- Lift the two `cross-spawn` entries in `scripts/audit-allowlist.json` by updating the lockfile once cross-spawn 7.1 is a week old (from 5 December); they expire on 9 December.
- Under discussion, not planned: an opt-in pass that presses each control that declares a state (`aria-expanded`, `aria-pressed`) and checks that what a screen reader is told matches what is shown. It would need an ADR, since the gate does not click anything today.
