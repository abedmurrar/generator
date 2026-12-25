'use strict'

// scripts/changelog.js, from abedmurrar/express's test/scripts-changelog.ts:
// the GitHub release body is one link to the version's section of HISTORY.md
// at its tag, with the anchor GitHub gives that heading, and `npm run
// release` moves the unreleased notes under a dated heading.

const assert = require('node:assert')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const { describe, it } = require('node:test')

const SCRIPT = path.join(__dirname, '..', 'scripts', 'changelog.js')
const changelog = require(SCRIPT)

function history(...titles) {
  return titles.map((t) => `${t}\n${'='.repeat(t.length)}\n\n  * a change\n`).join('\n')
}

describe('scripts/changelog.js', () => {
  it('links to the version heading with the anchor GitHub gives it', () => {
    const h = history('Unreleased (fork)', '5.0.1 / 2027-01-03', '5.0.0 / 2026-12-25')
    assert.strictEqual(
      changelog.link(h, '5.0.1', 'abedmurrar/generator', 'v5.0.1'),
      'What changed in 5.0.1: [HISTORY.md](https://github.com/abedmurrar/generator/blob/v5.0.1/HISTORY.md#501--2027-01-03)'
    )
  })

  it('keeps letters, digits and hyphens of a prerelease version', () => {
    const h = history('5.1.0-fork.0 / 2027-01-02', '10.12.3 / 2030-11-30')
    assert.match(changelog.link(h, '5.1.0-fork.0', 'o/r', 't'), /#510-fork0--2027-01-02\)$/)
    assert.match(changelog.link(h, '10.12.3', 'o/r', 't'), /#10123--2030-11-30\)$/)
  })

  it('gives null for a version HISTORY.md has no section for', () => {
    assert.strictEqual(changelog.link(history('5.0.0 / 2026-12-25'), '5.0', 'o/r', 't'), null)
  })

  it('moves the unreleased notes under the version and leaves an empty unreleased section', () => {
    const h = history('Unreleased (fork)', '4.16.1 / 2019-05-25')
    assert.strictEqual(changelog.unreleasedNotes(h), '* a change')
    const released = changelog.release(h, '5.0.0', '2026-12-25')
    assert.strictEqual(changelog.unreleasedNotes(released), '')
    assert.strictEqual(changelog.section(released, '5.0.0'), '* a change')
    assert.throws(() => changelog.release(released, '5.0.0', '2026-12-26'), /already has a section for 5\.0\.0/)
    assert.throws(() => changelog.release(history('5.0.0 / 2026-12-25'), '5.0.1', 'd'), /does not start with/)
  })

  it('reads the real HISTORY.md, which starts with the unreleased section', () => {
    assert.notStrictEqual(changelog.unreleasedNotes(changelog.read()), null)
  })

  it('exits with an error for an unknown version or missing arguments', () => {
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, 'link', '9.9.9', 'o/r', 't'], { stdio: 'pipe' }))
    assert.throws(() => execFileSync(process.execPath, [SCRIPT, 'link', '5.0.0'], { stdio: 'pipe' }))
  })
})
