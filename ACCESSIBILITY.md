# Accessibility

This library tests other people's pages for accessibility faults that only show when someone interacts with them. The most harmful thing it could do is tell you a page is fine when it isn't, so its first promise is about that.

## What it promises

- **Never a false pass.** A control it cannot measure is reported as `not-checked` or `not-same-element`, never passed, and a run that checks fewer controls than its `minimum` fails. A false pass is the most serious bug it can have.
- **Plain findings.** Each fault says what was wrong in a sentence a person can act on, and, for a contrast fault, the ratio and the colours measured. The printed report is plain text, with no colour codes, so it reads the same in any terminal, log or screen reader.
- **No overclaiming.** Passing it does not make a page conform to WCAG. It tests four success criteria (1.4.3, 1.4.11, 2.4.7 and 2.4.11), in states only, and by machine. Everything it does not do is listed in [what it does not do](docs/limits.md).

## The documentation

The README and the docs are written in plain English, and every picture has a text alternative. If any of them doesn't work with how you read, that is a bug too.

## Reporting a problem

Open an [issue](https://github.com/rydncn/playwright-a11y-interactions/issues). For a false pass or a false failure, include the smallest page that shows it, the browser, and the report it printed. You should get a reply within a week. A false pass is fixed first.

The library is maintained by Ryan Duncan.
