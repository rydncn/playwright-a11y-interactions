#!/usr/bin/env node
/**
 * Fails when a commit message, or a pull request's title or description,
 * carries a link to a Claude Code session or project thread. Those links are
 * private to the maintainer and mean nothing to anyone else; this repository
 * is public, so they never belong in it.
 *
 *   node scripts/check-session-links.mjs [range]
 *
 * The range defaults to origin/main..HEAD: the commits a pull request adds.
 * Commits already on main are not checked again. In CI the pull request's
 * title and description arrive in PR_TITLE and PR_BODY and are checked too.
 */
import { execFileSync } from 'node:child_process'

const PATTERNS = [
  ['a link to a Claude Code session or project', /claude\.ai\/code\/(?:session_|project\/)/i],
  ['a session trailer', /^claude-session:/im],
  ['a project attribution comment', /claude-projects-attribution/i],
]

const range = process.argv[2] ?? 'origin/main..HEAD'
const hits = []
const check = (where, text) => {
  for (const [what, re] of PATTERNS) if (re.test(text)) hits.push(`${where}: ${what}`)
}

const shas = execFileSync('git', ['rev-list', range], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
for (const sha of shas) {
  check(
    `commit ${sha.slice(0, 7)}`,
    execFileSync('git', ['log', '-1', '--format=%B', sha], { encoding: 'utf8' }),
  )
}

const texts = [
  ['pull request title', process.env.PR_TITLE],
  ['pull request description', process.env.PR_BODY],
].filter(([, text]) => text !== undefined)
for (const [where, text] of texts) check(where, text)

if (hits.length > 0) {
  console.error(
    `Found ${hits.length} session link(s):\n${hits.join('\n')}\n` +
      'Remove them: reword the commit (git rebase -i, reword) or edit the pull request.',
  )
  process.exit(1)
}
console.log(
  `No session links in ${shas.length} commit(s) (${range})` +
    (texts.length > 0
      ? ` or in the pull request's ${texts.map(([w]) => w.replace('pull request ', '')).join(' and ')}.`
      : '.'),
)
