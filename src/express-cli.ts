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
 * The command line, as parsed by parseArguments().
 */

interface Options {
  /** positional arguments */
  _: string[]
  /** unknown options, as they were written */
  '!': string[]
  css: string | boolean
  view: string | boolean
  ejs: boolean
  force: boolean
  git: boolean
  hbs: boolean
  help: boolean
  hogan: boolean
  pug: boolean
  version: boolean
}

type BooleanOption = 'ejs' | 'force' | 'git' | 'hbs' | 'help' | 'hogan' | 'pug' | 'version'
type StringOption = 'css' | 'view'

const BOOLEAN_OPTIONS: readonly string[] = ['ejs', 'force', 'git', 'hbs', 'help', 'hogan', 'pug', 'version']
const STRING_OPTIONS: readonly string[] = ['css', 'view']

const PARSE_ARGS_OPTIONS = {
  css: { type: 'string', short: 'c' },
  ejs: { type: 'boolean', short: 'e' },
  force: { type: 'boolean', short: 'f' },
  git: { type: 'boolean' },
  hbs: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' },
  hogan: { type: 'boolean', short: 'H' },
  pug: { type: 'boolean' },
  version: { type: 'boolean' },
  view: { type: 'string', short: 'v' }
} as const

/**
 * A template loaded by loadTemplate(), with the locals it is rendered with.
 */

interface Template {
  locals: Record<string, unknown>
  render: () => string
}

/**
 * The view engine settings app.js.ejs reads.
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
  scripts: Record<string, string>
  dependencies: Record<string, string>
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

  // Package
  const pkg: Package = {
    name: name,
    version: '0.0.0',
    private: true,
    scripts: {
      start: 'node ./bin/www'
    },
    dependencies: {
      debug: '~2.6.9',
      express: '~4.17.1'
    }
  }

  // JavaScript
  const app = loadTemplate('js/app.js')
  const www = loadTemplate('js/www')

  // App name
  www.locals.name = name

  // App modules
  const localModules: Record<string, string> = Object.create(null)
  const modules: Record<string, string> = Object.create(null)
  const mounts: Mount[] = []
  const uses: string[] = []
  app.locals.localModules = localModules
  app.locals.modules = modules
  app.locals.mounts = mounts
  app.locals.uses = uses

  // Request logger
  modules.logger = 'morgan'
  uses.push("logger('dev')")
  pkg.dependencies.morgan = '~1.10.0'

  // Body parsers
  uses.push('express.json()')
  uses.push('express.urlencoded({ extended: false })')

  // Cookie parser
  modules.cookieParser = 'cookie-parser'
  uses.push('cookieParser()')
  pkg.dependencies['cookie-parser'] = '~1.4.5'

  if (dir !== '.') {
    mkdir(dir, '.')
  }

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

  // copy route templates
  mkdir(dir, 'routes')
  copyTemplateMulti('js/routes', `${dir}/routes`, '.js')

  if (options.view) {
    // Copy view templates
    mkdir(dir, 'views')
    pkg.dependencies['http-errors'] = '~1.7.2'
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
    // Copy extra public files
    copyTemplate('js/index.html', path.join(dir, 'public/index.html'))
  }

  // CSS Engine support
  switch (options.css) {
    case 'compass':
      modules.compass = 'node-compass'
      uses.push("compass({ mode: 'expanded' })")
      pkg.dependencies['node-compass'] = '0.2.3'
      break
    case 'less':
      modules.lessMiddleware = 'less-middleware'
      uses.push("lessMiddleware(path.join(__dirname, 'public'))")
      pkg.dependencies['less-middleware'] = '~2.2.1'
      break
    case 'sass':
      modules.sassMiddleware = 'node-sass-middleware'
      uses.push(
        "sassMiddleware({\n  src: path.join(__dirname, 'public'),\n  dest: path.join(__dirname, 'public'),\n  indentedSyntax: true, // true = .sass and false = .scss\n  sourceMap: true\n})"
      )
      pkg.dependencies['node-sass-middleware'] = '0.11.0'
      break
    case 'stylus':
      modules.stylus = 'stylus'
      uses.push("stylus.middleware(path.join(__dirname, 'public'))")
      pkg.dependencies.stylus = '0.54.5'
      break
  }

  // Index router mount
  localModules.indexRouter = './routes/index'
  mounts.push({ path: '/', code: 'indexRouter' })

  // User router mount
  localModules.usersRouter = './routes/users'
  mounts.push({ path: '/users', code: 'usersRouter' })

  // Template support
  let view: ViewLocals | false
  switch (options.view) {
    case 'dust':
      modules.adaro = 'adaro'
      view = {
        engine: 'dust',
        render: 'adaro.dust()'
      }
      pkg.dependencies.adaro = '~1.0.4'
      break
    case 'ejs':
      view = { engine: 'ejs' }
      pkg.dependencies.ejs = '~2.6.1'
      break
    case 'hbs':
      view = { engine: 'hbs' }
      pkg.dependencies.hbs = '~4.0.4'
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
      pkg.dependencies.pug = '2.0.0-beta11'
      break
    case 'twig':
      view = { engine: 'twig' }
      pkg.dependencies.twig = '~0.10.3'
      break
    case 'vash':
      view = { engine: 'vash' }
      pkg.dependencies.vash = '~0.12.6'
      break
    default:
      view = false
      break
  }
  app.locals.view = view

  // Static files
  uses.push("express.static(path.join(__dirname, 'public'))")

  if (options.git) {
    copyTemplate('js/gitignore', path.join(dir, '.gitignore'))
  }

  // sort dependencies like npm(1)
  pkg.dependencies = sortedObject(pkg.dependencies)

  // write files
  write(path.join(dir, 'app.js'), app.render())
  write(path.join(dir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
  mkdir(dir, 'bin')
  write(path.join(dir, 'bin/www'), www.render(), MODE_0755)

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

    // Default view engine
    if (options.view === true) {
      warning(
        "the default view engine will not be jade in future releases\nuse `--view=jade' or `--help' for additional options"
      )
      options.view = 'jade'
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
    view: true,
    ejs: false,
    force: false,
    git: false,
    hbs: false,
    help: false,
    hogan: false,
    pug: false,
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
      const name = token.name

      if (STRING_OPTIONS.includes(name)) {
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
      } else if (
        name.startsWith('no-') &&
        (BOOLEAN_OPTIONS.includes(name.slice(3)) || STRING_OPTIONS.includes(name.slice(3)))
      ) {
        options[name.slice(3) as BooleanOption | StringOption] = false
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
  console.log(
    '    -v, --view <engine>  add view <engine> support (dust|ejs|hbs|hjs|jade|pug|twig|vash) (defaults to jade)'
  )
  console.log('        --no-view        use static html instead of view engine')
  console.log(
    '    -c, --css <engine>   add stylesheet <engine> support (less|stylus|compass|sass) (defaults to plain css)'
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
