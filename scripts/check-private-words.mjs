#!/usr/bin/env node
/**
 * Fails if any tracked file, or any commit message, contains a word from the
 * private list: names of clients, codenames and private projects that must
 * never appear in this public repository.
 *
 * The list itself is private, so it is not in the repository. It comes from
 * the PRIVATE_WORDS environment variable (one word or phrase per line, or
 * comma-separated): a repository secret in CI, and a local variable for
 * anyone who has the list. In CI a missing list is a failure, not a pass
 * (rule 9); locally it is a warning.
 *
 *   PRIVATE_WORDS="first,second phrase" node scripts/check-private-words.mjs
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const words = (process.env.PRIVATE_WORDS ?? '')
  .split(/[\n,]/)
  .map((w) => w.trim())
  .filter(Boolean)

if (words.length === 0) {
  const message = 'PRIVATE_WORDS is empty: the private-words check checked nothing.'
  if (process.env.CI) {
    console.error(message)
    process.exit(1)
  }
  console.warn(`${message} Set it to run the check locally.`)
  process.exit(0)
}

const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
const needles = words.map(fold)
const hits = []

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
for (const file of files) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  const haystack = fold(`${file}\n${text}`)
  needles.forEach((needle, i) => {
    if (haystack.includes(needle)) hits.push(`${file}: private word ${i + 1}`)
  })
}

const log = fold(execFileSync('git', ['log', '--format=%an%n%ae%n%B'], { encoding: 'utf8' }))
needles.forEach((needle, i) => {
  if (log.includes(needle)) hits.push(`commit messages: private word ${i + 1}`)
})

// Report by position in the list, never the word itself: CI logs are public.
if (hits.length > 0) {
  console.error(`Found ${hits.length} private word(s):\n${hits.join('\n')}`)
  process.exit(1)
}
console.log(
  `No private words in ${files.length} files or the commit history (${words.length} checked).`,
)
