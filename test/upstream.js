'use strict'

// Runs upstream's CLI and this fork's compiled CLI on the same arguments,
// in directories of the same name, and compares the exit codes, the output
// and the generated trees (every path, every byte, and off Windows the
// permission bits).
//
// Upstream's CLI is test/fixtures/upstream/bin/express-cli.js, upstream
// master's bin/express-cli.js unchanged, next to upstream's package.json.
// It runs from a temporary copy that sees this repository's templates/
// (unchanged from upstream) and the dependency versions upstream pinned,
// installed here under upstream-* aliases (devDependencies).

const assert = require('node:assert')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { after, before, describe, it } = require('node:test')
const utils = require('./support/utils')

const ROOT = path.resolve(__dirname, '..')
const FORK_BIN = path.resolve(ROOT, require('../package.json').bin.express)
const UPSTREAM_DEPENDENCIES = ['ejs', 'minimatch', 'minimist', 'mkdirp', 'sorted-object']

// Every option combination test/cmd.js covers, and more. `--version` is
// left out: the versions differ (4.16.1 and 4.16.1-fork.0).
const CASES = [
  { args: [] },
  { args: ['foo'] },
  { args: [], name: 'foo bar (BAZ!)' },
  { args: [], name: '_' },
  { args: ['--foo'] },
  { args: ['--no-foo'] },
  { args: ['-h'] },
  { args: ['--help'] },
  { args: ['--css'] },
  { args: ['--view'] },
  { args: ['--css', '--git'] },
  { args: ['--css', 'less'] },
  { args: ['--css', 'sass'] },
  { args: ['--css', 'stylus'] },
  { args: ['--css', 'compass'] },
  { args: ['--css=less'] },
  { args: ['-c', 'sass'] },
  { args: ['--no-css'] },
  { args: ['--ejs'] },
  { args: ['-e'] },
  { args: ['--git'] },
  { args: ['--no-git'] },
  { args: ['--hbs'] },
  { args: ['--hogan'] },
  { args: ['-H'] },
  { args: ['--pug'] },
  { args: ['--hbs', '--pug'] },
  { args: ['--no-view'] },
  { args: ['--view', 'dust'] },
  { args: ['--view', 'ejs'] },
  { args: ['--view', 'hbs'] },
  { args: ['--view', 'hjs'] },
  { args: ['--view', 'jade'] },
  { args: ['--view', 'pug'] },
  { args: ['--view', 'twig'] },
  { args: ['--view', 'vash'] },
  { args: ['--view=ejs'] },
  { args: ['-v', 'hbs', 'app'] },
  { args: ['-fv', 'pug'] },
  { args: ['--view', 'ejs', '--css', 'less', '--git', 'my app'] },
  { args: ['--no-view', '--css', 'stylus', '--git'] },
  { args: ['--git', '--', 'bar'] },
  { args: [], files: ['existing.txt'], stdin: 'n\n' },
  { args: [], files: ['existing.txt'], stdin: 'y\n' },
  { args: ['--force'], files: ['existing.txt'] }
]

describe('compared with upstream', () => {
  let tmp
  let upstreamBin

  before(() => {
    tmp = utils.tmpDir()
    upstreamBin = installUpstream(path.join(tmp, 'upstream-cli'))
  })

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  CASES.forEach((testCase, index) => {
    const title = [`express ${testCase.args.join(' ')}`.trim()]
    if (testCase.name) title.push(`in "${testCase.name}"`)
    if (testCase.files) title.push('in a non-empty directory')
    if (testCase.stdin) title.push(`answering ${JSON.stringify(testCase.stdin)}`)

    it(`should match upstream: ${title.join(', ')}`, async () => {
      const name = testCase.name || 'my-app'
      const upstreamDir = path.join(tmp, `case-${index}`, 'upstream', name)
      const forkDir = path.join(tmp, `case-${index}`, 'fork', name)

      for (const dir of [upstreamDir, forkDir]) {
        fs.mkdirSync(dir, { recursive: true })
        for (const file of testCase.files || []) fs.writeFileSync(path.join(dir, file), 'existing\n')
      }

      const upstream = await runCli(upstreamBin, upstreamDir, testCase.args, testCase.stdin)
      const fork = await runCli(FORK_BIN, forkDir, testCase.args, testCase.stdin)

      assert.strictEqual(fork.code, upstream.code)
      assert.strictEqual(fork.stdout, upstream.stdout)
      assert.strictEqual(fork.stderr, upstream.stderr)
      assert.deepStrictEqual(utils.readTree(forkDir), utils.readTree(upstreamDir))
    })
  })
})

/**
 * A copy of upstream's CLI and package.json in `dir`, with junctions to
 * templates/ and to the upstream-* aliases as its node_modules. Returns the
 * path of the copied CLI.
 */

function installUpstream(dir) {
  const fixture = path.join(__dirname, 'fixtures', 'upstream')

  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'node_modules'))
  fs.copyFileSync(path.join(fixture, 'bin', 'express-cli.js'), path.join(dir, 'bin', 'express-cli.js'))
  fs.copyFileSync(path.join(fixture, 'package.json'), path.join(dir, 'package.json'))
  fs.symlinkSync(path.join(ROOT, 'templates'), path.join(dir, 'templates'), 'junction')

  for (const name of UPSTREAM_DEPENDENCIES) {
    const target = path.join(ROOT, 'node_modules', `upstream-${name}`)
    fs.symlinkSync(target, path.join(dir, 'node_modules', name), 'junction')
  }

  return path.join(dir, 'bin', 'express-cli.js')
}

function runCli(bin, cwd, args, stdin) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, ...args], { cwd })
    let stdout = ''
    let stderr = ''

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (str) => {
      stdout += str
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (str) => {
      stderr += str
    })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code, stdout, stderr }))

    child.stdin.end(stdin)
  })
}
