'use strict'

// The options this fork adds (--esm, --ts, --api, --test, --docker) and how
// they combine: the files each combination generates, what is in them, the
// combinations that are rejected, and, for the installed apps, that they
// start and answer requests, type-check (--ts) and pass their own tests
// (--test).

const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { describe, it } = require('node:test')
const { describeInstalledApp, readPackage, run, runRaw, testEnvironments } = require('./support/cli')
const utils = require('./support/utils')

const setupTestEnvironment = testEnvironments()

const PUBLIC = ['public', 'public/images', 'public/javascripts', 'public/stylesheets']
const PUG = ['views', 'views/error.pug', 'views/index.pug', 'views/layout.pug']
const JS_ROUTES = ['routes', 'routes/index.js', 'routes/users.js']
const TS_ROUTES = ['routes', 'routes/index.ts', 'routes/users.ts']
const JS_APP = ['app.js', 'bin', 'bin/www', 'package.json']
const TS_APP = ['app.ts', 'bin', 'bin/www.ts', 'package.json', 'tsconfig.json']
const TS_TYPES = ['@types/debug', '@types/morgan', '@types/node', 'typescript']

const VIEW_REQUESTS = [
  ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
  ['should generate a 404', '/does_not_exist', 404, /<h1>Not Found<\/h1>/]
]
const STYLESHEET_REQUESTS = [
  ['should respond to HTTP request', '/', 200, /<title>Express<\/title>/],
  ['should respond with stylesheet', '/stylesheets/style.css', 200, /sans-serif/]
]
const API_REQUESTS = [
  [
    'should respond with users as JSON',
    '/users',
    200,
    /^\[\{"id":1,"name":"Ada Lovelace"\},\{"id":2,"name":"Alan Turing"\}\]$/
  ],
  ['should generate a JSON 404', '/does_not_exist', 404, /^\{"error":\{"message":"Not Found","stack":"/]
]

describe('express(1) new options', () => {
  describeApp(['--esm', '--test'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP, 'test', 'test/app.test.js'],
    type: 'module',
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www', test: 'node --test' },
    contents: {
      'app.js': [
        /^import express from 'express';$/m,
        /path\.join\(import\.meta\.dirname, 'views'\)/,
        /^export default app;$/m
      ],
      'bin/www': [/^import app from '\.\.\/app\.js';$/m, /^const debug = debugLib\('express-1-esm-test:server'\);$/m],
      'routes/index.js': [/^export default router;$/m],
      'test/app.test.js': [/^import app from '\.\.\/app\.js';$/m, /app\.listen\(0\)/, /<title>Express<\\\/title>/]
    },
    output: [/[$>] npm test/],
    install: { npmTest: true, requests: VIEW_REQUESTS }
  })

  describeApp(['--ts', '--test'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...TS_ROUTES, ...PUG, ...TS_APP, 'test', 'test/app.test.ts'],
    type: 'module',
    scripts: {
      start: 'node ./bin/www.ts',
      dev: 'node --watch ./bin/www.ts',
      test: 'node --test',
      typecheck: 'tsc'
    },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors'],
    contents: {
      'app.ts': [
        /^import indexRouter from '\.\/routes\/index\.ts';$/m,
        /^import type \{ NextFunction, Request, Response \} from 'express';$/m,
        /^app\.use\(function \(err: HttpError, req: Request, res: Response, next: NextFunction\) \{$/m
      ],
      'bin/www.ts': [/^import app from '\.\.\/app\.ts';$/m, /function normalizePort\(val: string\)/],
      'test/app.test.ts': [/^import app from '\.\.\/app\.ts';$/m]
    },
    tsconfig: true,
    output: [/[$>] npm run typecheck/, /[$>] npm test/],
    install: { typecheck: true, npmTest: true, requests: VIEW_REQUESTS }
  })

  describeApp(['--typescript'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...TS_ROUTES, ...PUG, ...TS_APP],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors']
  })

  describeApp(['--ts', '--esm'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...TS_ROUTES, ...PUG, ...TS_APP],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors']
  })

  describeApp(['--ts', '--no-typescript'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' }
  })

  describeApp(['--api'], {
    files: ['routes', 'routes/users.js', ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    dependencies: ['debug', 'express', 'http-errors', 'morgan'],
    contents: {
      'app.js': [/^app\.use\(express\.json\(\)\);$/m, /^ {2}res\.json\(\{$/m, /^app\.use\('\/users', usersRouter\);$/m],
      'routes/users.js': [/res\.json\(\[/]
    },
    absent: { 'app.js': [/path/, /cookie/, /urlencoded/, /static/, /render/, /indexRouter/] },
    install: { requests: API_REQUESTS }
  })

  describeApp(['--api', '--ts', '--test'], {
    files: ['routes', 'routes/users.ts', ...TS_APP, 'test', 'test/app.test.ts'],
    type: 'module',
    scripts: {
      start: 'node ./bin/www.ts',
      dev: 'node --watch ./bin/www.ts',
      test: 'node --test',
      typecheck: 'tsc'
    },
    dependencies: ['debug', 'express', 'http-errors', 'morgan'],
    devDependencies: [...TS_TYPES, '@types/http-errors'],
    contents: { 'test/app.test.ts': [/GET \/users responds with the users as JSON/] },
    tsconfig: true,
    install: { typecheck: true, npmTest: true }
  })

  describeApp(['--api', '--esm', '--test'], {
    files: ['routes', 'routes/users.js', ...JS_APP, 'test', 'test/app.test.js'],
    type: 'module',
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www', test: 'node --test' },
    dependencies: ['debug', 'express', 'http-errors', 'morgan'],
    install: { npmTest: true }
  })

  describeApp(['--api', '--no-css', '--git', '--docker'], {
    files: ['routes', 'routes/users.js', ...JS_APP, '.gitignore', 'Dockerfile', '.dockerignore'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' }
  })

  describeApp(['--test'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP, 'test', 'test/app.test.js'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www', test: 'node --test' },
    contents: { 'test/app.test.js': [/^var app = require\('\.\.\/app'\);$/m] },
    install: { npmTest: true }
  })

  describeApp(['--docker'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP, 'Dockerfile', '.dockerignore'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    contents: {
      Dockerfile: [
        /^FROM node:24-alpine$/m,
        /^RUN npm ci --omit=dev$/m,
        /^USER node$/m,
        /^EXPOSE 3000$/m,
        /^CMD \["node", "\.\/bin\/www"\]$/m
      ],
      '.dockerignore': [/^node_modules$/m]
    },
    output: [/[$>] docker build -t express-1-docker \./]
  })

  describeApp(['--ts', '--view', 'dust', '--css', 'less', '--docker'], {
    files: [
      ...PUBLIC,
      'public/stylesheets/style.less',
      ...TS_ROUTES,
      'views',
      'views/error.dust',
      'views/index.dust',
      ...TS_APP,
      'modules.d.ts',
      'Dockerfile',
      '.dockerignore'
    ],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors', '@types/less-middleware'],
    contents: {
      'app.ts': [/^import adaro from 'adaro';$/m, /lessMiddleware\(path\.join\(import\.meta\.dirname, 'public'\)\)/],
      'modules.d.ts': [/^declare module 'adaro';$/m],
      Dockerfile: [/^CMD \["node", "\.\/bin\/www\.ts"\]$/m]
    },
    install: { typecheck: true, requests: STYLESHEET_REQUESTS }
  })

  describeApp(['--ts', '--view', 'hbs', '--css', 'sass'], {
    files: [
      ...PUBLIC,
      'public/stylesheets/style.sass',
      ...TS_ROUTES,
      'views',
      'views/error.hbs',
      'views/index.hbs',
      'views/layout.hbs',
      ...TS_APP
    ],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors'],
    contents: { 'app.ts': [/^import \* as sass from 'sass';$/m, /sass\.compileAsync\(/] },
    install: { typecheck: true, requests: STYLESHEET_REQUESTS }
  })

  describeApp(['--ts', '--view', 'ejs', '--css', 'stylus'], {
    files: [
      ...PUBLIC,
      'public/stylesheets/style.styl',
      ...TS_ROUTES,
      'views',
      'views/error.ejs',
      'views/index.ejs',
      ...TS_APP
    ],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors', '@types/stylus'],
    install: { typecheck: true, requests: STYLESHEET_REQUESTS }
  })

  describeApp(['--ts', '--view', 'twig', '--css', 'compass'], {
    // not started: node-compass runs Ruby's compass gem
    files: [
      ...PUBLIC,
      'public/stylesheets/style.scss',
      ...TS_ROUTES,
      'views',
      'views/error.twig',
      'views/index.twig',
      'views/layout.twig',
      ...TS_APP,
      'modules.d.ts'
    ],
    warnings: [
      "the compass css engine is deprecated: Compass is no longer maintained, and needs Ruby\nuse `--css=sass' or `--help' for additional options"
    ],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors'],
    contents: { 'modules.d.ts': [/^declare module 'node-compass';$/m] },
    install: { typecheck: true }
  })

  describeApp(['--ts', '--no-view', '--test'], {
    files: [
      ...PUBLIC,
      'public/index.html',
      'public/stylesheets/style.css',
      ...TS_ROUTES,
      ...TS_APP,
      'test',
      'test/app.test.ts'
    ],
    type: 'module',
    scripts: {
      start: 'node ./bin/www.ts',
      dev: 'node --watch ./bin/www.ts',
      test: 'node --test',
      typecheck: 'tsc'
    },
    devDependencies: [...TS_TYPES, '@types/cookie-parser'],
    absent: { 'app.ts': [/createError/, /NextFunction/] },
    install: { typecheck: true, npmTest: true }
  })

  describeApp(['--esm', '--view', 'vash', '--css', 'sass'], {
    files: [
      ...PUBLIC,
      'public/stylesheets/style.sass',
      ...JS_ROUTES,
      'views',
      'views/error.vash',
      'views/index.vash',
      'views/layout.vash',
      ...JS_APP
    ],
    type: 'module',
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    contents: { 'app.js': [/^import \* as sass from 'sass';$/m] },
    install: { requests: STYLESHEET_REQUESTS }
  })

  describeApp(['--css', 'sass'], {
    files: [...PUBLIC, 'public/stylesheets/style.sass', ...JS_ROUTES, ...PUG, ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    contents: {
      'app.js': [
        /^var sass = require\('sass'\);$/m,
        /^app\.get\('\/stylesheets\/style\.css', async function\(req, res\) \{$/m,
        /sass\.compileAsync\(path\.join\(__dirname, 'public', 'stylesheets', 'style\.sass'\)\)/
      ]
    }
  })

  describe('--api with view or css options', () => {
    const ctx = setupTestEnvironment('express(1) --api conflicts')

    const conflicts = [
      [['--api', '--view', 'ejs'], '--view'],
      [['--view=ejs', '--api'], '--view'],
      [['--api', '--no-view'], '--no-view'],
      [['--api', '--css', 'less'], '--css'],
      [['--api', '--ejs'], '--ejs'],
      [['--api', '--hbs'], '--hbs'],
      [['--api', '--hogan'], '--hogan'],
      [['--api', '--pug'], '--pug']
    ]

    for (const [args, option] of conflicts) {
      it(`should reject express ${args.join(' ')}`, async () => {
        const { code, stdout, stderr } = await runRaw(ctx.dir, args)
        assert.strictEqual(code, 1)
        assert.ok(/Usage: express /.test(stdout))
        assert.ok(stderr.includes(`error: option \`--api' cannot be used with \`${option}'`), stderr)
        assert.ok(stderr.includes('error: an API app has no views and no css'), stderr)
        assert.deepStrictEqual(fs.readdirSync(ctx.dir), [])
      })
    }
  })

  describe('--help', () => {
    const ctx = setupTestEnvironment('express(1) new options --help')

    it('should list the new options', async () => {
      const { stdout } = await run(ctx.dir, ['--help'])
      for (const option of ['--api', '--esm', '--ts', '--typescript', '--test', '--docker']) {
        assert.ok(stdout.includes(option), option)
      }
      assert.ok(/\(defaults to pug\)/.test(stdout))
    })
  })
})

/**
 * A suite for `express <args>`: the files it creates (`spec.files`, in any
 * order), the warnings (`spec.warnings`, none by default), package.json
 * (`type`, `scripts`, `engines`, and the names of the `dependencies` and
 * `devDependencies` when given), the patterns that must and must not be in
 * each file (`contents`, `absent`), tsconfig.json for --ts (`tsconfig`), the
 * patterns in the output (`output`), and, when `install` is given, the
 * installed app (see describeInstalledApp()).
 */

function describeApp(args, spec) {
  describe(`express ${args.join(' ')}`, () => {
    // express(1) esm test for --esm --test: the app is express-1-esm-test
    const ctx = setupTestEnvironment(`express(1) ${args.join(' ').replace(/-/g, '')}`)

    it('should create the app', async () => {
      const { stdout, warnings } = await run(ctx.dir, args)
      ctx.stdout = stdout
      assert.deepStrictEqual(utils.parseCreatedFiles(stdout, ctx.dir).sort(), [...spec.files].sort())
      assert.deepStrictEqual(warnings, spec.warnings || [])
    })

    it('should have a package.json for Express 5 on Node.js 22.18+', () => {
      const pkg = readPackage(ctx.dir)
      assert.strictEqual(pkg.type, spec.type)
      assert.deepStrictEqual(pkg.scripts, spec.scripts)
      assert.deepStrictEqual(pkg.engines, { node: '>=22.18' })
      assert.strictEqual(pkg.dependencies.express, 'npm:@abedmurrar/express@^5.4.1')
      if (spec.dependencies) {
        assert.deepStrictEqual(Object.keys(pkg.dependencies), spec.dependencies)
      }
      if (spec.devDependencies) {
        assert.deepStrictEqual(Object.keys(pkg.devDependencies), [...spec.devDependencies].sort())
      } else {
        assert.strictEqual(pkg.devDependencies, undefined)
      }
    })

    if (spec.contents || spec.absent) {
      it('should have the expected code', () => {
        for (const [file, patterns] of Object.entries(spec.contents || {})) {
          const text = fs.readFileSync(path.join(ctx.dir, file), 'utf8')
          for (const pattern of patterns) assert.ok(pattern.test(text), `${file} should match ${pattern}`)
        }
        for (const [file, patterns] of Object.entries(spec.absent || {})) {
          const text = fs.readFileSync(path.join(ctx.dir, file), 'utf8')
          for (const pattern of patterns) assert.ok(!pattern.test(text), `${file} should not match ${pattern}`)
        }
      })
    }

    if (spec.tsconfig) {
      it('should have a tsconfig.json for type stripping', () => {
        const { compilerOptions } = JSON.parse(fs.readFileSync(path.join(ctx.dir, 'tsconfig.json'), 'utf8'))
        assert.strictEqual(compilerOptions.noEmit, true)
        assert.strictEqual(compilerOptions.allowImportingTsExtensions, true)
        assert.strictEqual(compilerOptions.erasableSyntaxOnly, true)
        assert.strictEqual(compilerOptions.verbatimModuleSyntax, true)
        assert.strictEqual(compilerOptions.strict, true)
      })
    }

    if (spec.output) {
      // the prompt is `>` when launched from cmd.exe (Windows CI), else `$`
      it('should print the instructions', () => {
        for (const pattern of spec.output) assert.ok(pattern.test(ctx.stdout), `output should match ${pattern}`)
      })
    }

    if (spec.install) {
      describeInstalledApp(ctx, spec.install)
    }
  })
}
