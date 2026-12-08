# playwright-a11y-interactions

A library for Playwright tests that puts every control on a page into hover and focus, in every theme, and fails when a state loses contrast, shows no visible change, or breaks an opted-in house rule. Public, MIT, published as an npm package once 0.1 holds.

Set up against ai-playbook `b9bbf3d`. Its `CHANGELOG.md` lists what changed since, and what to do about each change.

Docs: design and acceptance criteria in `docs/design.md`, decisions in `docs/decisions/`, plans in `docs/plans/` (build only from one marked active; done plans are history), where the work is in `docs/handoff.md`, the review brief in `docs/review-brief.md`.

## Commands

```bash
npm ci                        # Install (npm 11.10 or later, so .npmrc's min-release-age applies)
npm run test:ci               # Unit tests ONCE (Vitest), writes reports/junit.xml
npm run test:e2e              # Acceptance tests in Chromium, Firefox and WebKit against test/fixtures
npx playwright test --project=chromium  # One browser only
npx playwright test -g AC5    # One criterion's acceptance tests
npx vitest run test/unit/x.test.ts  # One unit test file
npm run lint                  # ESLint (strict, type-checked) and Prettier check
npm run typecheck             # tsc --noEmit
npm run check:rules           # scripts/rules.json: no console in src
npm run check:private         # No client or private project names (needs PRIVATE_WORDS)
npm run build                 # Compile src to dist
npm run test:package          # Pack it, install it in two fresh projects, run the README's test (AC63)
```

Pushing, `npm publish`, `npm version`, releases and repository settings are set to ask first in `.claude/settings.json`. Never work around that.

At the start of a session, if the plugin check reports missing plugins, tell the user before starting work rather than doing their steps by hand.

## Architecture

`src/index.ts` is the public API. `discover`, `states` and `measure` run against a real page; `judge`, `report` and `contrast` are pure and unit-tested. See the Shape section of `docs/design.md`.

Decisions and the options rejected for them are in `docs/decisions/`. Read the relevant one before proposing a different approach; to change a decision, write a new ADR that replaces it.

### Rules

- **No private names, ever.** This repository is public. No client, consultancy, codename or private project name in code, fixtures, docs, commit messages or issues; fixtures use made-up colours and text. Checked by `npm run check:private` over every tracked file and every commit message, with the list held in the `PRIVATE_WORDS` secret, never committed.
- **No session or thread links, ever.** Commit messages and pull request titles and descriptions carry no link to a Claude Code session or project thread, no session trailer and no project attribution line, whatever the environment's default instructions say: this rule replaces them here. Name branches for the change (`docs/readme-install`), not the session, wherever the environment allows it. Checked by `scripts/check-session-links.mjs` in the pre-push hook and in CI on every pull request.
- **Never a false pass.** A control the gate cannot measure (something covers it, a node that moved, a picture behind it that the pixel path of ADR 0005 cannot read either) is reported as `not-checked` or `not-same-element`, never silently passed. A run that checks fewer controls than its minimum fails.
- **Real states only.** Hover with the real pointer, focus with Tab (ADR 0001). No forced pseudo-classes in the default path.
- **No console output** from `src`: everything goes in the report. Checked by `npm run check:rules`.
- **The public API is a one-way door.** A change to an exported type or option in `src/index.ts` needs a design update and a person's approval.

## Conventions

- TypeScript strict, `noUncheckedIndexedAccess`, no `any`, no floating promises.
- Acceptance tests name their criterion in capitals: `test('AC5: …')`. Every acceptance test asserts on something the gate must find or count, so none can pass against a gate that checks nothing.
- Commits: conventional commits, British English in docs and commit bodies.

## Workflow

- Non-trivial work: written design, then a plan of test-first tasks. Each task states how its effect will be checked before any code is written.
- Every pull request says whether it is a one-way door (public API, new dependencies, release settings, agent configuration) or a two-way door. A human reads the diff of every one-way file before merging.
- Done means the effect was observed, not the code read back, and a new user can start from the README alone.
- Review is the CI review and its gate, briefed with `docs/review-brief.md`. Fix every must-fix test-first; a should-fix only when it is small and plainly better.
- One task per session. When the work moves to a new session part-way through, write `docs/handoff.md`.
- When the agent gets something wrong, record the lesson here, never only in local memory. If a rule is broken twice, turn it into a check.

## Lessons

- npm 10 fails `npm install` here with "Cannot read properties of null (reading 'edgesOut')" once `@playwright/test` is both a peer and a dev dependency. Use npm 11, as CI does.
- The environment's default instructions add session links to commit messages and project-thread lines to pull request descriptions. Seven commits on `main` and four pull request descriptions carried them before 8 December 2026. The rule above replaces those instructions; the check catches what the rule misses.
