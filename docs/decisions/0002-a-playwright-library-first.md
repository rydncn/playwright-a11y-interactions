# 2. A library for Playwright tests first, a command line later

**Status:** accepted · **Date:** 2026-11-26 · **Replaces:** none

## Context

The gate needs a browser, a page in a known state and somewhere to report. Teams that would use it mostly already run Playwright; some have no browser tests at all.

## Decision

Version 0.1 is a library: `checkStates(page, options)` returns a report, and a matcher turns it into a test failure. It takes a Playwright `Page`, so the caller decides how the site is served, signed in and set up. `@playwright/test` is a peer dependency. A command-line runner over a URL list or sitemap comes later, built on the same function.

## Rejected options

- **A custom axe-core rule:** axe runs inside the page and only reads it; it cannot move a pointer or press a key, so it cannot enter the states this is for.
- **A command-line tool first:** it would have to own serving, authentication and waiting for each site, which every project does differently, before the checks themselves are proven.
- **Bundling Playwright as a dependency:** two copies of Playwright in one project disagree about browsers. A peer dependency uses the project's own.

## Consequences

Usable today by anyone with a Playwright suite; not yet by anyone without one. The command line is the next slice after 0.1.
