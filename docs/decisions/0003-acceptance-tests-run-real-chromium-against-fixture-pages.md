# 3. Acceptance tests drive real Chromium against fixture pages

**Status:** accepted · **Date:** 2026-11-26 · **Replaces:** none · **Extended by:** ADR 6 (Firefox and WebKit too)

## Context

Every check depends on what a real browser computes: the cascade, layers, transitions, `:focus-visible`, compositing. Rule 16 of the playbook asks acceptance tests to drive the real thing.

## Decision

Each acceptance criterion has small HTML fixture pages in `test/fixtures/`, loaded from disk with `file://` into real Chromium by Playwright test. Nothing in the page or the browser is mocked. The pure parts (contrast, compositing, judging, grouping) also have unit tests in Vitest.

## Rejected options

- **jsdom or happy-dom:** no layout, no cascade layers worth trusting, no `:focus-visible`; axe's own contrast check returns "incomplete" there.
- **Testing against a real site:** findings would change when the site does, and a client's site cannot appear in a public repository.
- **A local web server for the fixtures:** nothing in the criteria needs one yet; `file://` keeps the tests free of ports. Revisit if a fixture needs a module script or a fetch.

## Consequences

Chromium only for 0.1; Firefox and WebKit are a project line in the Playwright config once the checks hold.
