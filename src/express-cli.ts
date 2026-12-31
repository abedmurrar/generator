#!/usr/bin/env node

import ejs = require('ejs')
import fs = require('node:fs')
import path = require('node:path')
import readline = require('node:readline')
import util = require('node:util')

const MODE_0666 = 0o666
const MODE_0755 = 0o755
const TEMPLATE_DIR = path.join(__dirname, '..', 'templates')
const VERSION: string = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version

/**
 * The Express lines `--express <version>` takes, and what an app on each
 * depends on: abedmurrar/express, under the name `express`, so the apps keep
 * `require('express')` and `import express from 'express'`; the Node.js
 * versions the line runs on; and the `@types/node` for `--ts`.
 *
 * 5 (the default) is the fork's 5.x line, on npm's `latest` tag; 22.18 is the
 * first Node.js 22 that runs TypeScript files without a flag. 6 is the fork's
 * 6.x line, its breaking major, released as release candidates on npm's
 * `next` tag first (a caret on a prerelease takes the later ones and 6.0.0).
 */

const EXPRESS_LINES = {
  5: { express: 'npm:@abedmurrar/express@^5.5.19', node: '>=22.18', typesNode: '^22.20.8' },
  6: { express: 'npm:@abedmurrar/express@^6.0.0-rc.10', node: '>=24', typesNode: '^24.19.5' }
} as const
type ExpressLine = keyof typeof EXPRESS_LINES
const DEFAULT_EXPRESS_LINE: ExpressLine = 5

/**
 * The values `--view` and `--css` take.
 */

const VIEW_ENGINES: readonly string[] = ['dust', 'ejs', 'hbs', 'hjs', 'jade', 'pug', 'twig', 'vash']
const CSS_ENGINES: readonly string[] = ['less', 'stylus', 'compass', 'sass']

/**
 * The command line, as parsed by parseArguments().
 */

interface Options {
  /** positional arguments */
  _: string[]
  /** unknown options, as they were written */
  '!': string[]
  css: string | boolean
  // the Express line, as given to --express (true: the default line)
  express: string | boolean
  view: string | boolean
  api: boolean
  docker: boolean
  ejs: boolean
  esm: boolean
  force: boolean
  git: boolean
  hbs: boolean
  help: boolean
  hogan: boolean
  pug: boolean
  test: boolean
  ts: boolean
  version: boolean
}

type BooleanOption =
  | 'api'
  | 'docker'
  | 'ejs'
  | 'esm'
  | 'force'
  | 'git'
  | 'hbs'
  | 'help'
  | 'hogan'
  | 'pug'
  | 'test'
  | 'ts'
  | 'version'
type StringOption = 'css' | 'express' | 'view'

const BOOLEAN_OPTIONS: readonly string[] = [
  'api',
  'docker',
  'ejs',
  'esm',
  'force',
  'git',
  'hbs',
  'help',
  'hogan',
  'pug',
  'test',
  'ts',
  'version'
]
const STRING_OPTIONS: readonly string[] = ['css', 'express', 'view']

/**
 * Long option names that are other names of an option.
 */

const OPTION_ALIASES: Readonly<Record<string, string>> = { typescript: 'ts' }

const PARSE_ARGS_OPTIONS = {
  api: { type: 'boolean' },
  css: { type: 'string', short: 'c' },
  docker: { type: 'boolean' },
  ejs: { type: 'boolean', short: 'e' },
  esm: { type: 'boolean' },
  express: { type: 'string' },
  force: { type: 'boolean', short: 'f' },
  git: { type: 'boolean' },
  hbs: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  hogan: { type: 'boolean', short: 'H' },
  pug: { type: 'boolean' },
  test: { type: 'boolean' },
  ts: { type: 'boolean' },
  typescript: { type: 'boolean' },
  version: { type: 'boolean' },
  view: { type: 'string', short: 'v' }
} as const

/**
 * The module format of the generated app: CommonJS, ES modules, or
 * TypeScript (ES modules too), and where each one's templates are.
 */

type Format = 'cjs' | 'esm' | 'ts'

const FORMAT_TEMPLATES: Readonly<Record<Format, string>> = { cjs: 'js', esm: 'esm', ts: 'ts' }

/**
 * A template loaded by loadTemplate(), with the locals it is rendered with.
 */

interface Template {
  locals: Record<string, unknown>
  render: () => string
}

/**
 * A module the app imports, as `name`; `namespace` imports it with
 * `import * as name` in ES modules.
 */

interface Import {
  name: string
  module: string
  namespace?: boolean
}

/**
 * The view engine settings the app templates read.
 */

interface ViewLocals {
  engine: string
  render?: string
}

interface Mount {
  path: string
  code: string
}

interface Package {
  name: string
  version: string
  private: boolean
  type?: string
  scripts: Record<string, string>
  engines: Record<string, string>
  dependencies: Record<string, string>
  devDependencies?: Record<string, string>
}

// run
main(parseArguments(process.argv.slice(2)), exit)

/**
 * Prompt for confirmation on STDOUT/STDIN
 */

function confirm(msg: string, callback: (ok: boolean) => void): void {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  })

  rl.question(msg, (input) => {
    rl.close()
    callback(/^y|yes|ok|true$/i.test(input))
  })
}

/**
 * Copy file from template directory.
 */

function copyTemplate(from: string, to: string): void {
  write(to, fs.readFileSync(path.join(TEMPLATE_DIR, from), 'utf-8'))
}

/**
 * Copy the files of a template directory that have the given extension.
 */

function copyTemplateMulti(fromDir: string, toDir: string, extension: string): void {
  fs.readdirSync(path.join(TEMPLATE_DIR, fromDir))
    .filter((name) => path.extname(name) === extension)
    .forEach((name) => {
      copyTemplate(path.join(fromDir, name), path.join(toDir, name))
    })
}

/**
 * Create application at the given directory.
 */

function createApplication(name: string, dir: string, options: Options, done: (code: number) => void): void {
  console.log()

  const format: Format = options.ts ? 'ts' : options.esm ? 'esm' : 'cjs'
  const templates = FORMAT_TEMPLATES[format]
  const ext = format === 'ts' ? '.ts' : '.js'
  // CommonJS has __dirname; ES modules have import.meta.dirname
  const dirname = format === 'cjs' ? '__dirname' : 'import.meta.dirname'
  // ES modules import local files by their full name
  const localExt = format === 'cjs' ? '' : ext
  const www = format === 'ts' ? 'bin/www.ts' : 'bin/www'
  // main() has checked that a given line is one of EXPRESS_LINES
  const line =
    EXPRESS_LINES[typeof options.express === 'string' ? (options.express as `${ExpressLine}`) : DEFAULT_EXPRESS_LINE]

  // Package
  const pkg: Package = {
    name: name,
    version: '0.0.0',
    private: true,
    ...(format === 'cjs' ? {} : { type: 'module' }),
    scripts: {
      start: `node ./${www}`,
      dev: `node --watch ./${www}`
    },
    engines: {
      node: line.node
    },
    dependencies: {
      debug: '^4.4.3',
      express: line.express
    }
  }
  // written for --ts only, with the types of the dependencies
  const devDependencies: Record<string, string> = Object.create(null)
  // modules the app imports that ship no types (for --ts)
  const untyped: string[] = []

  if (options.test) {
    pkg.scripts.test = 'node --test'
  }

  if (format === 'ts') {
    pkg.scripts.typecheck = 'tsc'
    devDependencies.typescript = '^7.1.2'
    devDependencies['@types/node'] = line.typesNode
    devDependencies['@types/debug'] = '^4.1.13'
  }

  // JavaScript
  const app = loadTemplate(`${templates}/app${ext}`)
  const wwwTemplate = loadTemplate(`${templates}/www`)

  // App name
  wwwTemplate.locals.name = name

  // App modules
  const imports: Import[] = []
  const localModules: Import[] = []
  const mounts: Mount[] = []
  const uses: string[] = []
  app.locals.imports = imports
  app.locals.localModules = localModules
  app.locals.mounts = mounts
  app.locals.uses = uses
  app.locals.path = !options.api
  app.locals.sass = false
  app.locals.less = false
  app.locals.dust = false
  app.locals.files = false

  // Request logger
  imports.push({ name: 'logger', module: 'morgan' })
  uses.push("logger('dev')")
  pkg.dependencies.morgan = '^1.12.1'
  devDependencies['@types/morgan'] = '^1.9.10'

  // Body parsers
  uses.push('express.json()')

  if (!options.api) {
    uses.push('express.urlencoded({ extended: false })')

    // Cookie parser
    imports.push({ name: 'cookieParser', module: 'cookie-parser' })
    uses.push('cookieParser()')
    pkg.dependencies['cookie-parser'] = '^1.4.7'
    devDependencies['@types/cookie-parser'] = '^1.4.10'
  }

  if (dir !== '.') {
    mkdir(dir, '.')
  }

  if (!options.api) {
    mkdir(dir, 'public')
    mkdir(dir, 'public/javascripts')
    mkdir(dir, 'public/images')
    mkdir(dir, 'public/stylesheets')

    // copy css templates
    switch (options.css) {
      case 'less':
        copyTemplateMulti('css', `${dir}/public/stylesheets`, '.less')
        break
      case 'stylus':
        copyTemplateMulti('css', `${dir}/public/stylesheets`, '.styl')
        break
      case 'compass':
        copyTemplateMulti('css', `${dir}/public/stylesheets`, '.scss')
        break
      case 'sass':
        copyTemplateMulti('css', `${dir}/public/stylesheets`, '.sass')
        break
      default:
        copyTemplateMulti('css', `${dir}/public/stylesheets`, '.css')
        break
    }
  }

  // copy route templates
  mkdir(dir, 'routes')
  if (options.api) {
    copyTemplate(`${templates}/api/users${ext}`, path.join(dir, `routes/users${ext}`))
  } else {
    copyTemplateMulti(`${templates}/routes`, `${dir}/routes`, ext)
  }

  if (options.api) {
    app.locals.errors = 'json'
    pkg.dependencies['http-errors'] = '^2.0.1'
    devDependencies['@types/http-errors'] = '^2.0.5'
  } else if (options.view) {
    // Copy view templates
    mkdir(dir, 'views')
    app.locals.errors = 'html'
    pkg.dependencies['http-errors'] = '^2.0.1'
    devDependencies['@types/http-errors'] = '^2.0.5'
    switch (options.view) {
      case 'dust':
        copyTemplateMulti('views', `${dir}/views`, '.dust')
        break
      case 'ejs':
        copyTemplateMulti('views', `${dir}/views`, '.ejs')
        break
      case 'hbs':
        copyTemplateMulti('views', `${dir}/views`, '.hbs')
        break
      case 'hjs':
        copyTemplateMulti('views', `${dir}/views`, '.hjs')
        break
      case 'jade':
        copyTemplateMulti('views', `${dir}/views`, '.jade')
        break
      case 'pug':
        copyTemplateMulti('views', `${dir}/views`, '.pug')
        break
      case 'twig':
        copyTemplateMulti('views', `${dir}/views`, '.twig')
        break
      case 'vash':
        copyTemplateMulti('views', `${dir}/views`, '.vash')
        break
    }
  } else {
    app.locals.errors = false
    // Copy extra public files
    copyTemplate('js/index.html', path.join(dir, 'public/index.html'))
  }

  // CSS Engine support
  switch (options.css) {
    case 'compass':
      imports.push({ name: 'compass', module: 'node-compass' })
      uses.push("compass({ mode: 'expanded' })")
      pkg.dependencies['node-compass'] = '^0.2.4'
      untyped.push('node-compass')
      break
    case 'less':
      // less-middleware pins less 3, whose dependencies have a critical
      // advisory: the app compiles with less 4 on request, as for sass
      imports.push({ name: 'fs', module: 'node:fs/promises' })
      imports.push({ name: 'less', module: 'less' })
      app.locals.less = true
      pkg.dependencies.less = '^4.9.1'
      devDependencies['@types/less'] = '^3.0.8'
      break
    case 'sass':
      // the sass package has no middleware: the app compiles on request
      imports.push({ name: 'sass', module: 'sass', namespace: true })
      app.locals.sass = true
      pkg.dependencies.sass = '^2.3.0'
      break
    case 'stylus':
      imports.push({ name: 'stylus', module: 'stylus' })
      uses.push(`stylus.middleware(path.join(${dirname}, 'public'))`)
      pkg.dependencies.stylus = '^0.64.0'
      devDependencies['@types/stylus'] = '^0.48.43'
      break
  }

  if (!options.api) {
    // Index router mount
    localModules.push({ name: 'indexRouter', module: `./routes/index${localExt}` })
    mounts.push({ path: '/', code: 'indexRouter' })
  }

  // User router mount
  localModules.push({ name: 'usersRouter', module: `./routes/users${localExt}` })
  mounts.push({ path: '/users', code: 'usersRouter' })

  // Template support
  let view: ViewLocals | false
  switch (options.view) {
    case 'dust':
      // adaro pins dustjs-linkedin 2.7, whose prototype pollution advisory
      // 3.0 fixes: the app renders with dustjs-linkedin itself
      if (!imports.some((imp) => imp.name === 'fs')) imports.push({ name: 'fs', module: 'node:fs/promises' })
      imports.push({ name: 'dust', module: 'dustjs-linkedin' })
      app.locals.dust = true
      view = { engine: 'dust' }
      pkg.dependencies['dustjs-linkedin'] = '^3.0.1'
      untyped.push('dustjs-linkedin')
      break
    case 'ejs':
      view = { engine: 'ejs' }
      pkg.dependencies.ejs = '^7.0.2'
      break
    case 'hbs':
      view = { engine: 'hbs' }
      pkg.dependencies.hbs = '^4.4.0'
      break
    case 'hjs':
      view = { engine: 'hjs' }
      pkg.dependencies.hjs = '~0.0.6'
      break
    case 'jade':
      view = { engine: 'jade' }
      pkg.dependencies.jade = '~1.11.0'
      break
    case 'pug':
      view = { engine: 'pug' }
      pkg.dependencies.pug = '^3.0.4'
      break
    case 'twig':
      view = { engine: 'twig' }
      pkg.dependencies.twig = '^3.0.0'
      break
    case 'vash':
      view = { engine: 'vash' }
      pkg.dependencies.vash = '^0.13.0'
      break
    default:
      view = false
      break
  }
  app.locals.view = view

  // Static files: after the routes, which then don't wait for a look at the
  // disk. Without views the home page is a file, and has to come before the
  // index route
  if (!options.api) {
    const files = `express.static(path.join(${dirname}, 'public'))`
    if (view) app.locals.files = files
    else uses.push(files)
  }

  if (options.git) {
    copyTemplate('js/gitignore', path.join(dir, '.gitignore'))
  }

  // sort modules (local ones are added in order) and dependencies like npm(1)
  imports.sort((a, b) => (a.name < b.name ? -1 : 1))
  pkg.dependencies = sortedObject(pkg.dependencies)
  if (format === 'ts') {
    pkg.devDependencies = sortedObject(devDependencies)
  }

  // write files
  write(path.join(dir, `app${ext}`), app.render())
  write(path.join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
  mkdir(dir, 'bin')
  write(path.join(dir, www), wwwTemplate.render(), MODE_0755)

  if (format === 'ts') {
    copyTemplate('ts/tsconfig.json', path.join(dir, 'tsconfig.json'))

    if (untyped.length > 0) {
      const modules = loadTemplate('ts/modules.d.ts')
      modules.locals.modules = untyped.sort()
      write(path.join(dir, 'modules.d.ts'), modules.render())
    }
  }

  if (options.test) {
    const test = loadTemplate(`${templates}/test/app.test${ext}`)
    test.locals.api = options.api
    mkdir(dir, 'test')
    write(path.join(dir, `test/app.test${ext}`), test.render())
  }

  if (options.docker) {
    const dockerfile = loadTemplate('docker/Dockerfile')
    dockerfile.locals.start = `./${www}`
    write(path.join(dir, 'Dockerfile'), dockerfile.render())
    copyTemplate('docker/dockerignore', path.join(dir, '.dockerignore'))
  }

  const prompt = launchedFromCmd() ? '>' : '$'

  if (dir !== '.') {
    console.log()
    console.log('   change directory:')
    console.log('     %s cd %s', prompt, dir)
  }

  console.log()
  console.log('   install dependencies:')
  console.log('     %s npm install', prompt)
  console.log()
  console.log('   run the app:')

  if (launchedFromCmd()) {
    console.log('     %s SET DEBUG=%s:* & npm start', prompt, name)
  } else {
    console.log('     %s DEBUG=%s:* npm start', prompt, name)
  }

  if (format === 'ts') {
    console.log()
    console.log('   check the types:')
    console.log('     %s npm run typecheck', prompt)
  }

  if (options.test) {
    console.log()
    console.log('   run the tests:')
    console.log('     %s npm test', prompt)
  }

  if (options.docker) {
    console.log()
    console.log('   build the Docker image (after npm install, which writes package-lock.json):')
    console.log('     %s docker build -t %s .', prompt, name)
  }

  console.log()

  done(0)
}

/**
 * Create an app name from a directory path, fitting npm naming requirements.
 */

function createAppName(pathName: string): string {
  return path
    .basename(pathName)
    .replace(/[^A-Za-z0-9.-]+/g, '-')
    .replace(/^[-_.]+|-+$/g, '')
    .toLowerCase()
}

/**
 * Check if the given directory `dir` is empty.
 */

function emptyDirectory(dir: string, fn: (empty: boolean) => void): void {
  fs.readdir(dir, (err, files) => {
    if (err && err.code !== 'ENOENT') throw err
    fn(!files || !files.length)
  })
}

/**
 * Display an error.
 */

function error(message: string): void {
  console.error()
  message.split('\n').forEach((line) => {
    console.error('  error: %s', line)
  })
  console.error()
}

/**
 * Graceful exit for async STDIO
 */

function exit(code: number): void {
  // flush output for Node.js Windows pipe bug
  // https://github.com/joyent/node/issues/6247 is just one bug example
  // https://github.com/visionmedia/mocha/issues/333 has a good discussion
  let draining = 0
  const streams = [process.stdout, process.stderr]

  function done(): void {
    if (!draining--) process.exit(code)
  }

  streams.forEach((stream) => {
    // submit empty write request and wait for completion
    draining += 1
    stream.write('', done)
  })

  done()
}

/**
 * The first option given with `--api` that it cannot be combined with, as
 * written in the usage, if any: an API has no views and no css.
 */

function apiConflict(options: Options): string | undefined {
  if (typeof options.view === 'string') return '--view'
  if (options.view === false) return '--no-view'
  if (typeof options.css === 'string') return '--css'
  if (options.ejs) return '--ejs'
  if (options.hbs) return '--hbs'
  if (options.hogan) return '--hogan'
  if (options.pug) return '--pug'
  return undefined
}

/**
 * Determine if launched from cmd.exe
 */

function launchedFromCmd(): boolean {
  return process.platform === 'win32' && process.env._ === undefined
}

/**
 * Load template file.
 */

function loadTemplate(name: string): Template {
  const contents = fs.readFileSync(path.join(TEMPLATE_DIR, `${name}.ejs`), 'utf-8')
  const locals: Record<string, unknown> = Object.create(null)

  function render(): string {
    return ejs.render(contents, locals, {
      escape: util.inspect
    })
  }

  return {
    locals: locals,
    render: render
  }
}

/**
 * Main program.
 */

function main(options: Options, done: (code: number) => void): void {
  const conflict = options.api ? apiConflict(options) : undefined

  // top-level argument direction
  if (options['!'].length > 0) {
    usage()
    error(`unknown option \`${options['!'][0]}'`)
    done(1)
  } else if (options.help) {
    usage()
    done(0)
  } else if (options.version) {
    version()
    done(0)
  } else if (options.css === '') {
    usage()
    error("option `-c, --css <engine>' argument missing")
    done(1)
  } else if (options.view === '') {
    usage()
    error("option `-v, --view <engine>' argument missing")
    done(1)
  } else if (typeof options.view === 'string' && !VIEW_ENGINES.includes(options.view)) {
    usage()
    error(unknownEngine('-v, --view <engine>', options.view, VIEW_ENGINES))
    done(1)
  } else if (typeof options.css === 'string' && !CSS_ENGINES.includes(options.css)) {
    usage()
    error(unknownEngine('-c, --css <engine>', options.css, CSS_ENGINES))
    done(1)
  } else if (options.express === '') {
    usage()
    error("option `--express <version>' argument missing")
    done(1)
  } else if (typeof options.express === 'string' && !Object.hasOwn(EXPRESS_LINES, options.express)) {
    usage()
    error(
      `option \`--express <version>' has an unknown version \`${options.express}'\nuse one of: ${Object.keys(EXPRESS_LINES).join(', ')}`
    )
    done(1)
  } else if (conflict) {
    usage()
    error(`option \`--api' cannot be used with \`${conflict}'\nan API app has no views and no css`)
    done(1)
  } else {
    // Path
    const destinationPath = options._[0] || '.'

    // App name
    const appName = createAppName(path.resolve(destinationPath)) || 'hello-world'

    // View engine
    if (options.view === true) {
      if (options.ejs) {
        options.view = 'ejs'
        warning("option `--ejs' has been renamed to `--view=ejs'")
      }

      if (options.hbs) {
        options.view = 'hbs'
        warning("option `--hbs' has been renamed to `--view=hbs'")
      }

      if (options.hogan) {
        options.view = 'hjs'
        warning("option `--hogan' has been renamed to `--view=hjs'")
      }

      if (options.pug) {
        options.view = 'pug'
        warning("option `--pug' has been renamed to `--view=pug'")
      }
    }

    // Default view engine; none for an API
    if (options.view === true) {
      options.view = options.api ? false : 'pug'
    }

    // Deprecated engines
    if (options.view === 'jade') {
      warning(
        "the jade view engine is deprecated: jade has been renamed to pug\nuse `--view=pug' or `--help' for additional options"
      )
    }

    if (options.css === 'compass') {
      warning(
        "the compass css engine is deprecated: Compass is no longer maintained, and needs Ruby\nuse `--css=sass' or `--help' for additional options"
      )
    }

    // Generate application
    emptyDirectory(destinationPath, (empty) => {
      if (empty || options.force) {
        createApplication(appName, destinationPath, options, done)
      } else {
        confirm('destination is not empty, continue? [y/N] ', (ok) => {
          if (ok) {
            process.stdin.destroy()
            createApplication(appName, destinationPath, options, done)
          } else {
            console.error('aborting')
            done(1)
          }
        })
      }
    })
  }
}

/**
 * Make the given dir relative to base.
 */

function mkdir(base: string, dir: string): void {
  const loc = path.join(base, dir)

  console.log(`   \x1b[36mcreate\x1b[0m : ${loc}${path.sep}`)
  fs.mkdirSync(loc, { recursive: true, mode: MODE_0755 })
}

/**
 * Parse the command line with util.parseArgs(), the way upstream's
 * minimist options did: `--no-<option>` turns an option off, a string
 * option followed by another option (`--css --git`) has an empty value,
 * and unknown options are collected in `!` as they were written.
 */

function parseArguments(argv: string[]): Options {
  const options: Options = {
    _: [],
    '!': [],
    css: true,
    express: true,
    view: true,
    api: false,
    docker: false,
    ejs: false,
    esm: false,
    force: false,
    git: false,
    hbs: false,
    help: false,
    hogan: false,
    pug: false,
    test: false,
    ts: false,
    version: false
  }

  parseInto(options, argv)

  return options
}

/**
 * Parse `argv` into `options`; see parseArguments().
 */

function parseInto(options: Options, argv: string[]): void {
  const { tokens } = util.parseArgs({
    args: argv,
    options: PARSE_ARGS_OPTIONS,
    strict: false,
    allowPositionals: true,
    tokens: true
  })

  for (const token of tokens) {
    if (token.kind === 'positional') {
      options._.push(token.value)
    } else if (token.kind === 'option') {
      const negated = token.name.startsWith('no-')
      const written = negated ? token.name.slice(3) : token.name
      const name = OPTION_ALIASES[written] ?? written

      if (negated && name !== 'express' && (BOOLEAN_OPTIONS.includes(name) || STRING_OPTIONS.includes(name))) {
        options[name as BooleanOption | StringOption] = false
      } else if (negated) {
        options['!'].push(argv[token.index] as string)
      } else if (STRING_OPTIONS.includes(name)) {
        if (token.value === undefined) {
          options[name as StringOption] = ''
        } else if (!token.inlineValue && /^--?[^-]/.test(token.value)) {
          // the next argument is an option, not this option's value
          options[name as StringOption] = ''
          parseInto(options, argv.slice(token.index + 1))
          return
        } else {
          options[name as StringOption] = token.value
        }
      } else if (BOOLEAN_OPTIONS.includes(name)) {
        options[name as BooleanOption] = token.value !== 'false'
      } else {
        options['!'].push(argv[token.index] as string)
      }
    }
  }
}

/**
 * Sort the keys of an object, like sorted-object did.
 */

function sortedObject(obj: Record<string, string>): Record<string, string> {
  // keys are unique, so no two compare equal
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/**
 * The error for an unknown `--view` or `--css` value.
 */

function unknownEngine(option: string, value: string, engines: readonly string[]): string {
  return `option \`${option}' has an unknown engine \`${value}'\nuse one of: ${engines.join(', ')}`
}

/**
 * Display the usage.
 */

function usage(): void {
  console.log('')
  console.log('  Usage: express [options] [dir]')
  console.log('')
  console.log('  Options:')
  console.log('')
  console.log('    -e, --ejs            add ejs engine support')
  console.log('        --pug            add pug engine support')
  console.log('        --hbs            add handlebars engine support')
  console.log('    -H, --hogan          add hogan.js engine support')
  console.log(`    -v, --view <engine>  add view <engine> support (${VIEW_ENGINES.join('|')}) (defaults to pug)`)
  console.log('        --no-view        use static html instead of view engine')
  console.log(
    `    -c, --css <engine>   add stylesheet <engine> support (${CSS_ENGINES.join('|')}) (defaults to plain css)`
  )
  console.log('        --api            generate a JSON API app (no views, public files or css)')
  console.log('        --esm            use ES modules (import and export)')
  console.log('        --ts             use TypeScript, run by Node.js without a build step (alias: --typescript)')
  console.log('        --test           add tests on node:test')
  console.log('        --docker         add a Dockerfile and .dockerignore')
  console.log(
    `        --express <version>  use the fork's <version>.x line (${Object.keys(EXPRESS_LINES).join('|')}) (defaults to ${DEFAULT_EXPRESS_LINE}; 6 needs Node.js 24 or later)`
  )
  console.log('        --git            add .gitignore')
  console.log('    -f, --force          force on non-empty directory')
  console.log('    --version            output the version number')
  console.log('    -h, --help           output usage information')
}

/**
 * Display the version.
 */

function version(): void {
  console.log(VERSION)
}

/**
 * Display a warning.
 */

function warning(message: string): void {
  console.error()
  message.split('\n').forEach((line) => {
    console.error('  warning: %s', line)
  })
  console.error()
}

/**
 * echo str > file.
 */

function write(file: string, str: string, mode?: number): void {
  fs.writeFileSync(file, str, { mode: mode ?? MODE_0666 })
  console.log(`   \x1b[36mcreate\x1b[0m : ${file}`)
}
