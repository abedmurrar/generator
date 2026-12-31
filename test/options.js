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
const { INTERNAL_MESSAGE, describeInstalledApp, readPackage, run, runRaw, testEnvironments } = require('./support/cli')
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
  ['should generate a 404', '/does_not_exist', 404, /<h1>Not Found<\/h1>/],
  ['should show the message of an internal error', '/users/throw', 500, new RegExp(`<h1>${INTERNAL_MESSAGE}</h1>`)]
]
// outside development, a 500 shows the standard message, not the error's
const VIEW_PRODUCTION_REQUESTS = [
  ['should generate a 404', '/does_not_exist', 404, /<h1>Not Found<\/h1>/],
  [
    'should hide the message of an internal error',
    '/users/throw',
    500,
    withoutInternalMessage(/<h1>Internal Server Error<\/h1>/)
  ]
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
  ['should generate a JSON 404', '/does_not_exist', 404, /^\{"error":\{"message":"Not Found","stack":"/],
  [
    'should show the message and stack of an internal error',
    '/users/throw',
    500,
    new RegExp(`^\\{"error":\\{"message":"${INTERNAL_MESSAGE}","stack":"Error: ${INTERNAL_MESSAGE}`)
  ]
]
const API_PRODUCTION_REQUESTS = [
  ['should generate a JSON 404 without the stack', '/does_not_exist', 404, /^\{"error":\{"message":"Not Found"\}\}$/],
  [
    'should hide the message of an internal error',
    '/users/throw',
    500,
    /^\{"error":\{"message":"Internal Server Error"\}\}$/
  ],
  [
    'should show the message of a client error (err.expose)',
    async (app) => {
      const res = await fetch(app.url('/users'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{'
      })
      const body = await res.json()
      assert.strictEqual(res.status, 400)
      assert.notStrictEqual(body.error.message, 'Bad Request')
      assert.match(body.error.message, /JSON/)
      assert.strictEqual(body.error.stack, undefined)
    }
  ]
]

// --css sass: in development the stylesheet is compiled on each request;
// otherwise once, then cached. Errors go to the error handler.
const SASS_FILE = 'public/stylesheets/style.sass'
const SASS_ERROR = 'body\n  color: $undefined-variable\n'
const SASS_DEVELOPMENT_REQUESTS = [
  ['should respond with stylesheet', '/stylesheets/style.css', 200, /sans-serif/],
  [
    'should compile the stylesheet again on each request',
    async (app, ctx) => {
      editFile(ctx, SASS_FILE, (text) => text.replace('sans-serif', 'monospace'))
      const res = await fetch(app.url('/stylesheets/style.css'))
      assert.strictEqual(res.status, 200)
      assert.match(await res.text(), /monospace/)
    }
  ],
  [
    'should send a Sass error to the error handler',
    async (app, ctx) => {
      const original = editFile(ctx, SASS_FILE, () => SASS_ERROR)
      const res = await fetch(app.url('/stylesheets/style.css'))
      const text = await res.text()
      editFile(ctx, SASS_FILE, () => original.replace('monospace', 'sans-serif'))
      assert.strictEqual(res.status, 500)
      assert.match(text, /Undefined variable/)
    }
  ]
]
const SASS_PRODUCTION_REQUESTS = [
  [
    'should send a Sass error to the error handler',
    async (app, ctx) => {
      const original = editFile(ctx, SASS_FILE, () => SASS_ERROR)
      const res = await fetch(app.url('/stylesheets/style.css'))
      const text = await res.text()
      editFile(ctx, SASS_FILE, () => original)
      assert.strictEqual(res.status, 500)
      assert.match(text, withoutInternalMessage(/<h1>Internal Server Error<\/h1>/, /Undefined variable/))
    }
  ],
  ['should compile the stylesheet once it is fixed', '/stylesheets/style.css', 200, /sans-serif/],
  [
    'should send the compiled stylesheet again, without compiling it',
    async (app, ctx) => {
      const original = editFile(ctx, SASS_FILE, (text) => text.replace('sans-serif', 'monospace'))
      const res = await fetch(app.url('/stylesheets/style.css'))
      const text = await res.text()
      editFile(ctx, SASS_FILE, () => original)
      assert.strictEqual(res.status, 200)
      assert.match(text, /sans-serif/)
      assert.doesNotMatch(text, /monospace/)
    }
  ]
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
        /^import http from 'node:http';$/m,
        /^ {2}res\.locals\.message = development \|\| err\.expose \? err\.message : http\.STATUS_CODES\[status\];$/m,
        /^export default app;$/m
      ],
      'bin/www': [/^import app from '\.\.\/app\.js';$/m, /^const debug = debugLib\('express-1-esm-test:server'\);$/m],
      'routes/index.js': [/^export default router;$/m],
      'test/app.test.js': [/^import app from '\.\.\/app\.js';$/m, /app\.listen\(0\)/, /<title>Express<\\\/title>/]
    },
    output: [/[$>] npm test/],
    install: { npmTest: true, throwingRoute: true, requests: VIEW_REQUESTS, production: VIEW_PRODUCTION_REQUESTS }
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
    install: {
      typecheck: true,
      npmTest: true,
      throwingRoute: true,
      requests: VIEW_REQUESTS,
      production: VIEW_PRODUCTION_REQUESTS
    }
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
      'app.js': [
        /^app\.use\(express\.json\(\)\);$/m,
        /^ {2}res\.json\(\{$/m,
        /^ {6}message: development \|\| err\.expose \? err\.message : http\.STATUS_CODES\[status\],$/m,
        /^ {6}stack: development \? err\.stack : undefined$/m,
        /^app\.use\('\/users', usersRouter\);$/m
      ],
      'routes/users.js': [/res\.json\(\[/]
    },
    absent: { 'app.js': [/path/, /cookie/, /urlencoded/, /static/, /render/, /indexRouter/] },
    install: { throwingRoute: true, requests: API_REQUESTS, production: API_PRODUCTION_REQUESTS }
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
    contents: {
      'app.ts': [
        /^import http from 'node:http';$/m,
        /^ {6}message: development \|\| err\.expose \? err\.message : http\.STATUS_CODES\[status\],$/m
      ],
      'test/app.test.ts': [/GET \/users responds with the users as JSON/]
    },
    tsconfig: true,
    install: {
      typecheck: true,
      npmTest: true,
      throwingRoute: true,
      requests: API_REQUESTS,
      production: API_PRODUCTION_REQUESTS
    }
  })

  describeApp(['--api', '--esm', '--test'], {
    files: ['routes', 'routes/users.js', ...JS_APP, 'test', 'test/app.test.js'],
    type: 'module',
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www', test: 'node --test' },
    dependencies: ['debug', 'express', 'http-errors', 'morgan'],
    install: { npmTest: true, throwingRoute: true, requests: API_REQUESTS, production: API_PRODUCTION_REQUESTS }
  })

  describeApp(['--api', '--no-css', '--git', '--docker'], {
    files: ['routes', 'routes/users.js', ...JS_APP, '.gitignore', 'Dockerfile', '.dockerignore'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' }
  })

  describeApp(['--test'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP, 'test', 'test/app.test.js'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www', test: 'node --test' },
    contents: {
      'app.js': [
        /^var http = require\('http'\);$/m,
        /^ {2}res\.locals\.message = development \|\| err\.expose \? err\.message : http\.STATUS_CODES\[status\];$/m,
        /^ {2}res\.locals\.error = development \? err : \{\};$/m
      ],
      'test/app.test.js': [/^var app = require\('\.\.\/app'\);$/m]
    },
    install: { npmTest: true, throwingRoute: true, requests: VIEW_REQUESTS, production: VIEW_PRODUCTION_REQUESTS }
  })

  describeApp(['--express', '5', '--api'], {
    files: ['routes', 'routes/users.js', ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' }
  })

  describeApp(['--express', '6'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' }
  })

  describeApp(['--express=6', '--ts', '--api'], {
    files: ['routes', 'routes/users.ts', ...TS_APP],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/http-errors'],
    typesNode: '^24.19.5'
  })

  describeApp(['--docker'], {
    files: [...PUBLIC, 'public/stylesheets/style.css', ...JS_ROUTES, ...PUG, ...JS_APP, 'Dockerfile', '.dockerignore'],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    contents: {
      Dockerfile: [
        /^FROM node:24-alpine$/m,
        /^# a new app has package-lock\.json only once `npm install` has run$/m,
        /^COPY package\.json package-lock\.json \.\/$/m,
        /^RUN npm ci --omit=dev$/m,
        /^USER node$/m,
        /^EXPOSE 3000$/m,
        /^CMD \["node", "\.\/bin\/www"\]$/m
      ],
      '.dockerignore': [/^node_modules$/m]
    },
    output: [
      /build the Docker image \(after npm install, which writes package-lock\.json\):/,
      /[$>] docker build -t express-1-docker \./
    ]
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
    warnings: [],
    type: 'module',
    scripts: { start: 'node ./bin/www.ts', dev: 'node --watch ./bin/www.ts', typecheck: 'tsc' },
    devDependencies: [...TS_TYPES, '@types/cookie-parser', '@types/http-errors', '@types/less'],
    contents: {
      'app.ts': [
        /^import dust from 'dustjs-linkedin';$/m,
        /^import fs from 'node:fs\/promises';$/m,
        /dust\.loadSource\(dust\.compile\(await fs\.readFile\(file, 'utf8'\), file\)\);/,
        /await less\.render\(await fs\.readFile\(file, 'utf8'\), \{ filename: file \}\)/
      ],
      'modules.d.ts': [/^declare module 'dustjs-linkedin';$/m],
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
    contents: {
      'app.ts': [/^import \* as sass from 'sass';$/m, /^let css: string \| undefined;$/m, /sass\.compileAsync\(/]
    },
    install: { typecheck: true, requests: STYLESHEET_REQUESTS, production: SASS_PRODUCTION_REQUESTS }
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
    contents: { 'app.js': [/^import \* as sass from 'sass';$/m, /^let css;$/m] },
    install: { requests: SASS_DEVELOPMENT_REQUESTS }
  })

  describeApp(['--css', 'sass'], {
    files: [...PUBLIC, 'public/stylesheets/style.sass', ...JS_ROUTES, ...PUG, ...JS_APP],
    scripts: { start: 'node ./bin/www', dev: 'node --watch ./bin/www' },
    contents: {
      'app.js': [
        /^var sass = require\('sass'\);$/m,
        /^var css;$/m,
        /^app\.get\('\/stylesheets\/style\.css', async function\(req, res\) \{$/m,
        /^ {2}if \(css === undefined \|\| req\.app\.get\('env'\) === 'development'\) \{$/m,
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

  describe('unknown --view and --css values', () => {
    const ctx = setupTestEnvironment('express(1) unknown engines')

    const unknown = [
      [['--view', 'handlebars'], '-v, --view <engine>', 'handlebars', 'dust, ejs, hbs, hjs, jade, pug, twig, vash'],
      [['-v', 'EJS'], '-v, --view <engine>', 'EJS', 'dust, ejs, hbs, hjs, jade, pug, twig, vash'],
      [['--view=true'], '-v, --view <engine>', 'true', 'dust, ejs, hbs, hjs, jade, pug, twig, vash'],
      [['--css', 'scss'], '-c, --css <engine>', 'scss', 'less, stylus, compass, sass'],
      [['-c', 'css'], '-c, --css <engine>', 'css', 'less, stylus, compass, sass'],
      [['--api', '--css=tailwind'], '-c, --css <engine>', 'tailwind', 'less, stylus, compass, sass']
    ]

    for (const [args, option, value, engines] of unknown) {
      it(`should reject express ${args.join(' ')}`, async () => {
        const { code, stdout, stderr } = await runRaw(ctx.dir, args)
        assert.strictEqual(code, 1)
        assert.ok(/Usage: express /.test(stdout))
        assert.ok(stderr.includes(`error: option \`${option}' has an unknown engine \`${value}'`), stderr)
        assert.ok(stderr.includes(`error: use one of: ${engines}`), stderr)
        assert.deepStrictEqual(fs.readdirSync(ctx.dir), [])
      })
    }
  })

  describe('bad --express values', () => {
    const ctx = setupTestEnvironment('express(1) bad --express')

    const bad = [
      [['--express', '7'], "option `--express <version>' has an unknown version `7'"],
      [['--express=6.x'], "option `--express <version>' has an unknown version `6.x'"],
      [['--express', 'next'], "option `--express <version>' has an unknown version `next'"],
      [['--express'], "option `--express <version>' argument missing"],
      [['--express', '--git'], "option `--express <version>' argument missing"],
      [['--no-express'], "unknown option `--no-express'"]
    ]

    for (const [args, message] of bad) {
      it(`should reject express ${args.join(' ')}`, async () => {
        const { code, stdout, stderr } = await runRaw(ctx.dir, args)
        assert.strictEqual(code, 1)
        assert.ok(/Usage: express /.test(stdout))
        assert.ok(stderr.includes(`error: ${message}`), stderr)
        if (message.includes('unknown version')) assert.ok(stderr.includes('error: use one of: 5, 6'), stderr)
        assert.deepStrictEqual(fs.readdirSync(ctx.dir), [])
      })
    }
  })

  describe('the order of the routes and the public files', () => {
    const ctx = setupTestEnvironment('files-order')

    for (const [args, file, filesLast] of [
      [['--view=pug'], 'app.js', true],
      [['--view=ejs', '--esm', '--css=less'], 'app.js', true],
      [['--view=hbs', '--ts'], 'app.ts', true],
      // the home page is a file, and the index route has the same path
      [['--no-view'], 'app.js', false]
    ]) {
      it(`should look for files ${filesLast ? 'after' : 'before'} the routes with ${args.join(' ')}`, async () => {
        const dir = path.join(ctx.dir, args.join(''))
        await run(ctx.dir, [...args, dir])
        const code = fs.readFileSync(path.join(dir, file), 'utf8')
        const [files, index, users] = ['express.static(', "app.use('/', indexRouter)", "app.use('/users', "].map(
          (text) => {
            assert.strictEqual(code.split(text).length, 2, `${text} once`)
            return code.indexOf(text)
          }
        )
        assert.strictEqual(files > users, filesLast)
        assert.strictEqual(files > index, filesLast)
        // and before the 404
        if (filesLast) assert.ok(files < code.indexOf('createError(404)'))
      })
    }
  })

  describe('--help', () => {
    const ctx = setupTestEnvironment('express(1) new options --help')

    it('should list the new options', async () => {
      const { stdout } = await run(ctx.dir, ['--help'])
      for (const option of ['--api', '--esm', '--ts', '--typescript', '--test', '--docker', '--express <version>']) {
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

    // --express 6: the fork's 6.x line on Node.js 24+, else 5.x on Node.js 22.18+
    const next = args.some((arg, i) => arg === '--express=6' || (arg === '--express' && args[i + 1] === '6'))
    it(`should have a package.json for the fork's ${next ? '6.x line on Node.js 24+' : '5.x on Node.js 22.18+'}`, () => {
      const pkg = readPackage(ctx.dir)
      assert.strictEqual(pkg.type, spec.type)
      assert.deepStrictEqual(pkg.scripts, spec.scripts)
      assert.deepStrictEqual(pkg.engines, { node: next ? '>=24' : '>=22.18' })
      assert.strictEqual(
        pkg.dependencies.express,
        next ? 'npm:@abedmurrar/express@^6.0.0-rc.10' : 'npm:@abedmurrar/express@^5.5.19'
      )
      if (spec.typesNode) assert.strictEqual(pkg.devDependencies['@types/node'], spec.typesNode)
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

/**
 * Change `file` in the app in `ctx.dir` to what `change` returns for its
 * text; returns the text it had.
 */

function editFile(ctx, file, change) {
  const location = path.join(ctx.dir, file)
  const text = fs.readFileSync(location, 'utf8')
  fs.writeFileSync(location, change(text))
  return text
}

/**
 * A pattern that matches what `pattern` matches, when the text has neither
 * INTERNAL_MESSAGE nor `hidden` (when given).
 */

function withoutInternalMessage(pattern, hidden) {
  const absent = hidden ? `${INTERNAL_MESSAGE}|${hidden.source}` : INTERNAL_MESSAGE
  return new RegExp(`^(?![\\s\\S]*(?:${absent}))[\\s\\S]*${pattern.source}`)
}
