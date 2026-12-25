'use strict'

// Helpers shared by the test files: running the CLI, installing and
// starting the generated apps, and running their npm scripts.

const assert = require('node:assert')
const { exec, spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { after, before, describe, it } = require('node:test')
const AppRunner = require('./app-runner')
const utils = require('./utils')

const APP_START_STOP_TIMEOUT = 10000
const PKG_PATH = path.resolve(__dirname, '..', '..', 'package.json')
const BIN_PATH = path.resolve(path.dirname(PKG_PATH), require(PKG_PATH).bin.express)
const NPM_INSTALL_TIMEOUT = 300000 // 5 minutes
const NPM_SCRIPT_TIMEOUT = 120000 // 2 minutes
const STDERR_MAX_BUFFER = 5 * 1024 * 1024 // 5mb

module.exports.APP_START_STOP_TIMEOUT = APP_START_STOP_TIMEOUT
module.exports.NPM_INSTALL_TIMEOUT = NPM_INSTALL_TIMEOUT
module.exports.describeInstalledApp = describeInstalledApp
module.exports.describeNpmStart = describeNpmStart
module.exports.npm = npm
module.exports.readPackage = readPackage
module.exports.run = run
module.exports.runRaw = runRaw
module.exports.testEnvironments = testEnvironments

/**
 * The install, the npm scripts and `npm start` of a generated app in
 * `ctx.dir`: `spec.typecheck` runs `npm run typecheck`, `spec.npmTest` runs
 * `npm test`, and `spec.requests` are made to the started app (see
 * describeNpmStart()). In CI only: see README.md.
 */

function describeInstalledApp(ctx, spec) {
  it('should have installable dependencies', { timeout: NPM_INSTALL_TIMEOUT }, async () => {
    await npm(ctx.dir, 'install')
  })

  if (spec.typecheck) {
    it('should pass npm run typecheck', { timeout: NPM_SCRIPT_TIMEOUT }, async () => {
      await npm(ctx.dir, 'run typecheck')
    })
  }

  if (spec.npmTest) {
    it('should pass npm test', { timeout: NPM_SCRIPT_TIMEOUT }, async () => {
      const { stdout } = await npm(ctx.dir, 'test')
      assert.ok(/# pass [1-9]/.test(stdout) || /ℹ pass [1-9]/.test(stdout), stdout)
      assert.ok(/(#|ℹ) fail 0/.test(stdout), stdout)
    })
  }

  if (spec.requests) {
    describeNpmStart(ctx, spec.requests)
  }
}

/**
 * Upstream's `npm start` suite: start the installed app, make each request
 * [title, path, status, body pattern], then stop the app. Skipped, with the
 * reason, when `skip` is given.
 */

function describeNpmStart(ctx, requests, skip) {
  describe('npm start', { skip }, () => {
    let app

    before(() => {
      app = new AppRunner(ctx.dir)
    })

    after(() => app.stop(), { timeout: APP_START_STOP_TIMEOUT })

    it('should start app', { timeout: APP_START_STOP_TIMEOUT }, async () => {
      await app.start()
    })

    for (const [title, pathname, status, body] of requests) {
      it(title, async () => {
        const res = await fetch(app.url(pathname))
        const text = await res.text()
        assert.strictEqual(res.status, status)
        assert.ok(body.test(text), `body should match ${body}: ${text}`)
      })
    }
  })
}

/**
 * Run `npm <command>` in `dir`; resolves with its output, rejects with it
 * when npm fails.
 */

function npm(dir, command) {
  const env = utils.childEnvironment()

  return new Promise((resolve, reject) => {
    exec(`npm ${command}`, { cwd: dir, env: env, maxBuffer: STDERR_MAX_BUFFER }, (err, stdout, stderr) => {
      if (err) {
        err.message += stdout + stderr
        reject(err)
        return
      }

      resolve({ stdout, stderr })
    })
  })
}

function readPackage(dir) {
  return JSON.parse(fs.readFileSync(path.resolve(dir, 'package.json'), 'utf8'))
}

/**
 * Run the CLI, which must exit with 0 and print nothing on stderr but
 * warnings. Resolves with stdout (colors replaced by stripColors()) and the
 * warnings.
 */

async function run(dir, args) {
  const { code, stdout, stderr } = await runRaw(dir, args)

  process.stderr.write(utils.stripWarnings(stderr))

  assert.strictEqual(utils.stripWarnings(stderr), '')
  assert.strictEqual(code, 0)

  return { stdout: utils.stripColors(stdout), warnings: utils.parseWarnings(stderr) }
}

/**
 * Run the CLI in `dir`. Options: `stdin` (written, then stdin is closed),
 * `env`, and `execArgv` (Node.js options before the CLI's path).
 */

function runRaw(dir, args, options = {}) {
  return new Promise((resolve, reject) => {
    const argv = [...(options.execArgv || []), BIN_PATH, ...args]
    let stderr = ''
    let stdout = ''

    const child = spawn(process.execPath, argv, {
      cwd: dir,
      env: options.env || process.env
    })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (str) => {
      stdout += str
    })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (str) => {
      stderr += str
    })

    child.on('close', (code) => resolve({ code, stdout, stderr }))
    child.on('error', reject)

    child.stdin.end(options.stdin)
  })
}

/**
 * A temporary directory for a test file, removed after it, and
 * `setupTestEnvironment(name)`, which gives a suite its own directory in it.
 */

function testEnvironments() {
  const tmp = utils.tmpDir()

  after(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  return function setupTestEnvironment(name) {
    const ctx = {}

    before(() => {
      ctx.dir = path.join(tmp, name.replace(/[<>]/g, ''))
      fs.mkdirSync(ctx.dir, { recursive: true })
    })

    after(() => {
      fs.rmSync(ctx.dir, { recursive: true, force: true })
    })

    return ctx
  }
}
