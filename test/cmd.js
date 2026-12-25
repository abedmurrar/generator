'use strict'

// Upstream's test/cmd.js on node:test: every upstream case, with the same
// titles, plus cases for the prompt, the cmd.exe instructions and the
// argument parsing. Requests go through the global fetch (no supertest).

const assert = require('node:assert')
const { exec, spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { after, before, describe, it } = require('node:test')
const validateNpmName = require('validate-npm-package-name')
const AppRunner = require('./support/app-runner')
const utils = require('./support/utils')

const APP_START_STOP_TIMEOUT = 10000
const PKG_PATH = path.resolve(__dirname, '..', 'package.json')
const BIN_PATH = path.resolve(path.dirname(PKG_PATH), require(PKG_PATH).bin.express)
const NPM_INSTALL_TIMEOUT = 300000 // 5 minutes
const STDERR_MAX_BUFFER = 5 * 1024 * 1024 // 5mb
const TEMP_DIR = utils.tmpDir()
const WIN32_PRELOAD = path.join(__dirname, 'support', 'win32.js')

describe('express(1)', () => {
  after(() => {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true })
  })

  describe('(no args)', () => {
    const ctx = setupTestEnvironment('express(1) (no args)')

    it('should create basic app', async () => {
      const { stdout, warnings } = await run(ctx.dir, [])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      ctx.stdout = stdout
      ctx.warnings = warnings
      assert.strictEqual(ctx.files.length, 16)
    })

    it('should print jade view warning', () => {
      assert.ok(
        ctx.warnings.some(
          (warn) =>
            warn ===
            "the default view engine will not be jade in future releases\nuse `--view=jade' or `--help' for additional options"
        )
      )
    })

    it('should provide debug instructions', () => {
      assert.ok(/DEBUG=express-1-no-args:\* (?:& )?npm start/.test(ctx.stdout))
    })

    itShouldHaveBasicFiles(ctx)

    it('should have jade templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/index.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/layout.jade'), -1)
    })

    it('should have a package.json file', () => {
      const file = path.resolve(ctx.dir, 'package.json')
      const contents = fs.readFileSync(file, 'utf8')
      assert.strictEqual(
        contents,
        '{\n' +
          '  "name": "express-1-no-args",\n' +
          '  "version": "0.0.0",\n' +
          '  "private": true,\n' +
          '  "scripts": {\n' +
          '    "start": "node ./bin/www"\n' +
          '  },\n' +
          '  "dependencies": {\n' +
          '    "cookie-parser": "~1.4.5",\n' +
          '    "debug": "~2.6.9",\n' +
          '    "express": "~4.17.1",\n' +
          '    "http-errors": "~1.7.2",\n' +
          '    "jade": "~1.11.0",\n' +
          '    "morgan": "~1.10.0"\n' +
          '  }\n' +
          '}\n'
      )
    })

    it('should have installable dependencies', { timeout: NPM_INSTALL_TIMEOUT }, async () => {
      await npmInstall(ctx.dir)
    })

    it('should export an express app from app.js', () => {
      const file = path.resolve(ctx.dir, 'app.js')
      const app = require(file)
      assert.strictEqual(typeof app, 'function')
      assert.strictEqual(typeof app.handle, 'function')
    })

    describeNpmStart(ctx, [
      ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
      ['should generate a 404', '/does_not_exist', 404, /<h1>Not Found<\/h1>/]
    ])

    describe('when directory contains spaces', () => {
      const ctx0 = setupTestEnvironment('foo bar (BAZ!)')

      it('should create basic app', async () => {
        const { stdout } = await run(ctx0.dir, [])
        assert.strictEqual(utils.parseCreatedFiles(stdout, ctx0.dir).length, 16)
      })

      it('should have a valid npm package name', () => {
        const name = readPackage(ctx0.dir).name
        assert.ok(validateNpmName(name).validForNewPackages, `package name "${name}" is valid`)
        assert.strictEqual(name, 'foo-bar-baz')
      })
    })

    describe('when directory is not a valid name', () => {
      const ctx1 = setupTestEnvironment('_')

      it('should create basic app', async () => {
        const { stdout } = await run(ctx1.dir, [])
        assert.strictEqual(utils.parseCreatedFiles(stdout, ctx1.dir).length, 16)
      })

      it('should default to name "hello-world"', () => {
        const name = readPackage(ctx1.dir).name
        assert.ok(validateNpmName(name).validForNewPackages)
        assert.strictEqual(name, 'hello-world')
      })
    })

    describe('when directory is not empty', () => {
      const ctx2 = setupTestEnvironment('express(1) (not empty)')

      before(() => {
        fs.writeFileSync(path.join(ctx2.dir, 'existing.txt'), 'existing\n')
      })

      it('should ask to continue and abort on no', async () => {
        const { code, stdout, stderr } = await runRaw(ctx2.dir, [], { stdin: 'n\n' })
        assert.strictEqual(code, 1)
        assert.ok(/destination is not empty, continue\? \[y\/N\] /.test(stdout))
        assert.ok(/aborting/.test(stderr))
        assert.deepStrictEqual(fs.readdirSync(ctx2.dir), ['existing.txt'])
      })

      it('should ask to continue and create app on yes', async () => {
        const { code, stdout } = await runRaw(ctx2.dir, [], { stdin: 'y\n' })
        assert.strictEqual(code, 0)
        assert.ok(/destination is not empty, continue\? \[y\/N\] /.test(stdout))
        assert.strictEqual(utils.parseCreatedFiles(stdout, ctx2.dir).length, 16)
      })

      it('should not ask with --force', async () => {
        const { stdout } = await run(ctx2.dir, ['--force'])
        assert.ok(!/continue\?/.test(stdout))
        assert.strictEqual(utils.parseCreatedFiles(stdout, ctx2.dir).length, 16)
      })
    })

    describe('when launched from cmd.exe', () => {
      const ctx3 = setupTestEnvironment('express(1) (cmd.exe)')

      it('should provide cmd.exe instructions', async () => {
        // test/support/win32.js makes the CLI see Windows without `_` (which
        // shells set and cmd.exe does not), on every platform
        const { code, stdout } = await runRaw(ctx3.dir, ['foo'], { execArgv: ['--require', WIN32_PRELOAD] })
        assert.strictEqual(code, 0)
        assert.ok(/> cd foo/.test(stdout))
        assert.ok(/> npm install/.test(stdout))
        assert.ok(/> SET DEBUG=foo:\* & npm start/.test(stdout))
      })
    })

    describe('when launched from a shell', () => {
      const ctx4 = setupTestEnvironment('express(1) (shell)')

      it('should provide shell instructions', async () => {
        // shells set `_`; on Windows that tells them from cmd.exe
        const env = { ...process.env, _: process.execPath }
        const { code, stdout } = await runRaw(ctx4.dir, ['foo'], { env })
        assert.strictEqual(code, 0)
        assert.ok(/\$ cd foo/.test(stdout))
        assert.ok(/\$ npm install/.test(stdout))
        assert.ok(/\$ DEBUG=foo:\* npm start/.test(stdout))
      })
    })
  })

  describe('(unknown args)', () => {
    const ctx = setupTestEnvironment('express(1) (unknown args)')

    it('should exit with code 1', async () => {
      const { code } = await runRaw(ctx.dir, ['--foo'])
      assert.strictEqual(code, 1)
    })

    it('should print usage', async () => {
      const { stdout, stderr } = await runRaw(ctx.dir, ['--foo'])
      assert.ok(/Usage: express /.test(stdout))
      assert.ok(/--help/.test(stdout))
      assert.ok(/--version/.test(stdout))
      assert.ok(/error: unknown option/.test(stderr))
    })

    it('should print unknown option', async () => {
      const { stderr } = await runRaw(ctx.dir, ['--foo'])
      assert.ok(/error: unknown option/.test(stderr))
    })

    it('should print the option as written', async () => {
      const { code, stderr } = await runRaw(ctx.dir, ['--foo=bar'])
      assert.strictEqual(code, 1)
      assert.ok(/error: unknown option `--foo=bar'/.test(stderr))
    })

    it('should not accept --no- with an unknown option', async () => {
      const { code, stderr } = await runRaw(ctx.dir, ['--no-foo'])
      assert.strictEqual(code, 1)
      assert.ok(/error: unknown option `--no-foo'/.test(stderr))
    })
  })

  describe('<dir>', () => {
    const ctx = setupTestEnvironment('express(1) dir')

    it('should create basic app in directory', async () => {
      const { stdout, stderr } = await runRaw(ctx.dir, ['foo'])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      ctx.stderr = stderr
      ctx.stdout = stdout
      assert.strictEqual(ctx.files.length, 17)
    })

    it('should provide change directory instructions', () => {
      assert.ok(/cd foo/.test(ctx.stdout))
    })

    it('should provide install instructions', () => {
      assert.ok(/npm install/.test(ctx.stdout))
    })

    it('should provide debug instructions', () => {
      assert.ok(/DEBUG=foo:\* (?:& )?npm start/.test(ctx.stdout))
    })

    it('should have basic files', () => {
      assert.notStrictEqual(ctx.files.indexOf('foo/bin/www'), -1)
      assert.notStrictEqual(ctx.files.indexOf('foo/app.js'), -1)
      assert.notStrictEqual(ctx.files.indexOf('foo/package.json'), -1)
    })

    it('should have jade templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('foo/views/error.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('foo/views/index.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('foo/views/layout.jade'), -1)
    })

    it('should accept a numeric directory name', async () => {
      // upstream's minimist made it a number, which path.resolve() threw on
      const { stdout } = await run(ctx.dir, ['123'])
      assert.notStrictEqual(utils.parseCreatedFiles(stdout, ctx.dir).indexOf('123/package.json'), -1)
      assert.strictEqual(readPackage(path.join(ctx.dir, '123')).name, '123')
    })

    it('should take the arguments after -- as positional', async () => {
      const { stdout } = await run(ctx.dir, ['--git', '--', 'bar'])
      assert.notStrictEqual(utils.parseCreatedFiles(stdout, ctx.dir).indexOf('bar/.gitignore'), -1)
    })

    it('should exit with an error when the destination is a file', async () => {
      fs.writeFileSync(path.join(ctx.dir, 'file.txt'), 'file\n')
      const { code, stderr } = await runRaw(ctx.dir, ['file.txt'])
      assert.notStrictEqual(code, 0)
      assert.ok(/ENOTDIR/.test(stderr), stderr)
    })
  })

  describe('--css <engine>', () => {
    describe('(no engine)', () => {
      const ctx = setupTestEnvironment('express(1) --css engine (no engine)')

      it('should exit with code 1', async () => {
        const { code } = await runRaw(ctx.dir, ['--css'])
        assert.strictEqual(code, 1)
      })

      it('should print usage', async () => {
        const { stdout } = await runRaw(ctx.dir, ['--css'])
        assert.ok(/Usage: express /.test(stdout))
        assert.ok(/--help/.test(stdout))
        assert.ok(/--version/.test(stdout))
      })

      it('should print argument missing', async () => {
        const { stderr } = await runRaw(ctx.dir, ['--css'])
        assert.ok(/error: option .* argument missing/.test(stderr))
      })

      it('should print argument missing when an option follows', async () => {
        const { code, stderr } = await runRaw(ctx.dir, ['--css', '--git'])
        assert.strictEqual(code, 1)
        assert.ok(/error: option `-c, --css <engine>' argument missing/.test(stderr))
      })
    })

    describeCss('less', { file: 'style.less', dependency: 'less-middleware' })
    describeCss('sass', {
      file: 'style.sass',
      dependency: 'node-sass-middleware',
      // node-sass-middleware 0.11.0 needs node-sass 4, which has no binary
      // for Node.js 22+ and fails to compile (its node-gyp 3 needs Python 2)
      skipInstall: 'node-sass 4 does not install on Node.js 22+'
    })
    describeCss('stylus', { file: 'style.styl', dependency: 'stylus' })

    describe('compass', () => {
      // not installed: node-compass runs Ruby's compass gem
      const ctx = setupTestEnvironment('express(1) --css engine compass')

      it('should create basic app with compass files', async () => {
        const { stdout } = await run(ctx.dir, ['--css', 'compass'])
        ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
        assert.strictEqual(ctx.files.length, 16, 'should have 16 files')
      })

      itShouldHaveBasicFiles(ctx)

      it('should have compass files', () => {
        assert.notStrictEqual(ctx.files.indexOf('public/stylesheets/style.scss'), -1)
      })

      it('should have node-compass in package dependencies', () => {
        assert.strictEqual(typeof readPackage(ctx.dir).dependencies['node-compass'], 'string')
      })
    })

    describe('--no-css', () => {
      const ctx = setupTestEnvironment('express(1) --no-css')

      it('should create basic app with plain css', async () => {
        const { stdout } = await run(ctx.dir, ['--no-css'])
        assert.notStrictEqual(utils.parseCreatedFiles(stdout, ctx.dir).indexOf('public/stylesheets/style.css'), -1)
      })
    })

    describe('given twice', () => {
      const ctx = setupTestEnvironment('express(1) --css twice')

      it('should use the last engine', async () => {
        // upstream's minimist made an array of both, which meant plain css
        const { stdout } = await run(ctx.dir, ['--css', 'less', '-csass'])
        const files = utils.parseCreatedFiles(stdout, ctx.dir)
        assert.notStrictEqual(files.indexOf('public/stylesheets/style.sass'), -1)
        assert.strictEqual(files.indexOf('public/stylesheets/style.less'), -1)
      })
    })
  })

  describe('--ejs', () => {
    const ctx = setupTestEnvironment('express(1) --ejs')

    it('should create basic app with ejs templates', async () => {
      const { stdout, warnings } = await run(ctx.dir, ['--ejs'])
      ctx.warnings = warnings
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 15, 'should have 15 files')
    })

    it('should warn about argument rename', () => {
      assert.ok(ctx.warnings.some((warn) => warn === "option `--ejs' has been renamed to `--view=ejs'"))
    })

    itShouldHaveBasicFiles(ctx)

    it('should have ejs templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.ejs'), -1, 'should have views/error.ejs file')
      assert.notStrictEqual(ctx.files.indexOf('views/index.ejs'), -1, 'should have views/index.ejs file')
    })
  })

  describe('--git', () => {
    const ctx = setupTestEnvironment('express(1) --git')

    it('should create basic app with git files', async () => {
      const { stdout } = await run(ctx.dir, ['--git'])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 17, 'should have 17 files')
    })

    itShouldHaveBasicFiles(ctx)

    it('should have .gitignore', () => {
      assert.notStrictEqual(ctx.files.indexOf('.gitignore'), -1, 'should have .gitignore file')
    })

    it('should have jade templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/index.jade'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/layout.jade'), -1)
    })

    it('should not add .gitignore with --no-git', async () => {
      const { stdout } = await run(ctx.dir, ['--git', '--no-git', 'no-git'])
      assert.strictEqual(utils.parseCreatedFiles(stdout, ctx.dir).indexOf('no-git/.gitignore'), -1)
      assert.ok(!fs.existsSync(path.join(ctx.dir, 'no-git', '.gitignore')))
    })
  })

  describe('-h', () => {
    const ctx = setupTestEnvironment('express(1) -h')

    it('should print usage', async () => {
      const { stdout } = await run(ctx.dir, ['-h'])
      const files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(files.length, 0)
      assert.ok(/Usage: express /.test(stdout))
      assert.ok(/--help/.test(stdout))
      assert.ok(/--version/.test(stdout))
    })
  })

  describe('--hbs', () => {
    const ctx = setupTestEnvironment('express(1) --hbs')

    it('should create basic app with hbs templates', async () => {
      const { stdout, warnings } = await run(ctx.dir, ['--hbs'])
      ctx.warnings = warnings
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 16)
    })

    it('should warn about argument rename', () => {
      assert.ok(ctx.warnings.some((warn) => warn === "option `--hbs' has been renamed to `--view=hbs'"))
    })

    itShouldHaveBasicFiles(ctx)

    it('should have hbs in package dependencies', () => {
      assert.ok(typeof readPackage(ctx.dir).dependencies.hbs === 'string')
    })

    it('should have hbs templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.hbs'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/index.hbs'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/layout.hbs'), -1)
    })
  })

  describe('--help', () => {
    const ctx = setupTestEnvironment('express(1) --help')

    it('should print usage', async () => {
      const { stdout } = await run(ctx.dir, ['--help'])
      const files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(files.length, 0)
      assert.ok(/Usage: express /.test(stdout))
      assert.ok(/--help/.test(stdout))
      assert.ok(/--version/.test(stdout))
    })
  })

  describe('--hogan', () => {
    const ctx = setupTestEnvironment('express(1) --hogan')

    it('should create basic app with hogan templates', async () => {
      const { stdout, warnings } = await run(ctx.dir, ['--hogan'])
      ctx.warnings = warnings
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 15)
    })

    it('should warn about argument rename', () => {
      assert.ok(ctx.warnings.some((warn) => warn === "option `--hogan' has been renamed to `--view=hjs'"))
    })

    itShouldHaveBasicFiles(ctx)

    it('should have hjs in package dependencies', () => {
      assert.ok(typeof readPackage(ctx.dir).dependencies.hjs === 'string')
    })

    it('should have hjs templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.hjs'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/index.hjs'), -1)
    })
  })

  describe('--no-view', () => {
    const ctx = setupTestEnvironment('express(1) --no-view')

    it('should create basic app without view engine', async () => {
      const { stdout } = await run(ctx.dir, ['--no-view'])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 13)
    })

    itShouldHaveBasicFiles(ctx)

    it('should not have views directory', () => {
      assert.strictEqual(ctx.files.indexOf('views'), -1)
    })

    it('should have installable dependencies', { timeout: NPM_INSTALL_TIMEOUT }, async () => {
      await npmInstall(ctx.dir)
    })

    describeNpmStart(ctx, [
      ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
      ['should generate a 404', '/does_not_exist', 404, /Cannot GET \/does_not_exist/]
    ])
  })

  describe('--pug', () => {
    const ctx = setupTestEnvironment('express(1) --pug')

    it('should create basic app with pug templates', async () => {
      const { stdout, warnings } = await run(ctx.dir, ['--pug'])
      ctx.warnings = warnings
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 16)
    })

    it('should warn about argument rename', () => {
      assert.ok(ctx.warnings.some((warn) => warn === "option `--pug' has been renamed to `--view=pug'"))
    })

    itShouldHaveBasicFiles(ctx)

    it('should have pug in package dependencies', () => {
      assert.ok(typeof readPackage(ctx.dir).dependencies.pug === 'string')
    })

    it('should have pug templates', () => {
      assert.notStrictEqual(ctx.files.indexOf('views/error.pug'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/index.pug'), -1)
      assert.notStrictEqual(ctx.files.indexOf('views/layout.pug'), -1)
    })
  })

  describe('--version', () => {
    const ctx = setupTestEnvironment('express(1) --version')

    it('should print version', async () => {
      const pkg = fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')
      const ver = JSON.parse(pkg).version
      const { stdout } = await run(ctx.dir, ['--version'])
      assert.strictEqual(stdout.replace(/[\r\n]+/, '\n'), `${ver}\n`)
    })
  })

  describe('--view <engine>', () => {
    describe('(no engine)', () => {
      const ctx = setupTestEnvironment('express(1) --view engine (no engine)')

      it('should exit with code 1', async () => {
        const { code } = await runRaw(ctx.dir, ['--view'])
        assert.strictEqual(code, 1)
      })

      it('should print usage', async () => {
        const { stdout } = await runRaw(ctx.dir, ['--view'])
        assert.ok(/Usage: express /.test(stdout))
        assert.ok(/--help/.test(stdout))
        assert.ok(/--version/.test(stdout))
      })

      it('should print argument missing', async () => {
        const { stderr } = await runRaw(ctx.dir, ['--view'])
        assert.ok(/error: option .* argument missing/.test(stderr))
      })
    })

    describeEngine('dust', { count: 15, dependency: 'adaro', templates: ['error', 'index'] })
    describeEngine('ejs', { count: 15, dependency: 'ejs', templates: ['error', 'index'] })
    describeEngine('hbs', { count: 16, dependency: 'hbs', templates: ['error', 'index', 'layout'] })
    describeEngine('hjs', {
      count: 15,
      dependency: 'hjs',
      templates: ['error', 'index'],
      title: 'should create basic app with hogan templates'
    })

    describe('jade', () => {
      // not installed: the same app as `express` with no arguments
      const ctx = setupTestEnvironment('express(1) --view engine jade')

      it('should create basic app with jade templates', async () => {
        const { stdout, warnings } = await run(ctx.dir, ['--view', 'jade'])
        ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
        assert.strictEqual(ctx.files.length, 16)
        assert.deepStrictEqual(warnings, [])
      })

      it('should have jade templates', () => {
        assert.notStrictEqual(ctx.files.indexOf('views/error.jade'), -1)
        assert.notStrictEqual(ctx.files.indexOf('views/index.jade'), -1)
        assert.notStrictEqual(ctx.files.indexOf('views/layout.jade'), -1)
      })
    })

    describeEngine('pug', { count: 16, dependency: 'pug', templates: ['error', 'index', 'layout'] })
    describeEngine('twig', { count: 16, dependency: 'twig', templates: ['error', 'index', 'layout'] })
    describeEngine('vash', { count: 16, dependency: 'vash', templates: ['error', 'index', 'layout'] })
  })
})

/**
 * Upstream's `--css <engine>` suite: the files, the dependency, the install,
 * and `npm start` serving the compiled stylesheet. `spec.skipInstall` skips
 * the install and `npm start`, giving the reason.
 */

function describeCss(engine, spec) {
  describe(engine, () => {
    const ctx = setupTestEnvironment(`express(1) --css engine ${engine}`)

    it(`should create basic app with ${engine} files`, async () => {
      const { stdout } = await run(ctx.dir, ['--css', engine])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, 16, 'should have 16 files')
    })

    itShouldHaveBasicFiles(ctx)

    it(`should have ${engine} files`, () => {
      assert.notStrictEqual(ctx.files.indexOf(`public/stylesheets/${spec.file}`), -1, `should have ${spec.file} file`)
    })

    it(`should have ${spec.dependency} in package dependencies`, () => {
      assert.strictEqual(typeof readPackage(ctx.dir).dependencies[spec.dependency], 'string')
    })

    it('should have installable dependencies', { timeout: NPM_INSTALL_TIMEOUT, skip: spec.skipInstall }, async () => {
      await npmInstall(ctx.dir)
    })

    describeNpmStart(
      ctx,
      [
        ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
        ['should respond with stylesheet', '/stylesheets/style.css', 200, /sans-serif/]
      ],
      spec.skipInstall
    )
  })
}

/**
 * Upstream's `--view <engine>` suite: the files, the dependency, the
 * install, and `npm start`.
 */

function describeEngine(engine, spec) {
  describe(engine, () => {
    const ctx = setupTestEnvironment(`express(1) --view engine ${engine}`)

    it(spec.title || `should create basic app with ${engine} templates`, async () => {
      const { stdout } = await run(ctx.dir, ['--view', engine])
      ctx.files = utils.parseCreatedFiles(stdout, ctx.dir)
      assert.strictEqual(ctx.files.length, spec.count, `should have ${spec.count} files`)
    })

    itShouldHaveBasicFiles(ctx)

    it(`should have ${spec.dependency} in package dependencies`, () => {
      assert.strictEqual(typeof readPackage(ctx.dir).dependencies[spec.dependency], 'string')
    })

    it(`should have ${engine} templates`, () => {
      for (const name of spec.templates) {
        const file = `views/${name}.${engine}`
        assert.notStrictEqual(ctx.files.indexOf(file), -1, `should have ${file} file`)
      }
    })

    it('should have installable dependencies', { timeout: NPM_INSTALL_TIMEOUT }, async () => {
      await npmInstall(ctx.dir)
    })

    describeNpmStart(ctx, [
      ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
      ['should generate a 404', '/does_not_exist', 404, /<h1>Not Found<\/h1>/]
    ])
  })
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

function itShouldHaveBasicFiles(ctx) {
  it('should have basic files', () => {
    assert.notStrictEqual(ctx.files.indexOf('bin/www'), -1, 'should have bin/www file')
    assert.notStrictEqual(ctx.files.indexOf('app.js'), -1, 'should have app.js file')
    assert.notStrictEqual(ctx.files.indexOf('package.json'), -1, 'should have package.json file')
  })
}

function npmInstall(dir) {
  const env = utils.childEnvironment()

  return new Promise((resolve, reject) => {
    exec('npm install', { cwd: dir, env: env, maxBuffer: STDERR_MAX_BUFFER }, (err, _stdout, stderr) => {
      if (err) {
        err.message += stderr
        reject(err)
        return
      }

      resolve()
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

function setupTestEnvironment(name) {
  const ctx = {}

  before(() => {
    ctx.dir = path.join(TEMP_DIR, name.replace(/[<>]/g, ''))
    fs.mkdirSync(ctx.dir, { recursive: true })
  })

  after(() => {
    fs.rmSync(ctx.dir, { recursive: true, force: true })
  })

  return ctx
}
