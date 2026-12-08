# Handoff

**2026-12-04.** Version 0.1.0 is published on npm: 73 acceptance criteria in `docs/design.md`, each with a fixture page and a test that names it, passing in Chromium, Firefox and WebKit, and unit tests for the pure parts. It has been run against four real sites and pages built from eight open-source design systems, and through an independent review that planted bugs to test the tests.

Next:

- Under discussion, not planned: an opt-in pass that presses each control that declares a state (`aria-expanded`, `aria-pressed`) and checks that what a screen reader is told matches what is shown. It would need an ADR, since the gate does not click anything today.

## Releasing

1. Raise `version` in `package.json` (and the lockfile) in a pull request and merge it.
2. Publish a GitHub release whose tag is that version with a `v` in front, such as `v0.1.1`.
3. `.github/workflows/publish.yml` checks the tag, runs the unit tests, builds and runs `npm stage publish` through trusted publishing. Nothing is installable yet.
4. A maintainer approves the staged version on npmjs.com (Staged Packages) or with `npm stage approve <id>`, with two-factor authentication.

The trusted publisher on npm names this repository and `publish.yml`, with "Allow npm publish" unticked, so the workflow can only stage.
