[![Express Logo](https://i.cloudup.com/zfY6lL7eFa-3000x3000.png)](http://expressjs.com/)

[Express'](https://www.npmjs.com/package/express) application generator.

[![CI][ci-image]][ci-url]

## This fork

This is [abedmurrar/generator](https://github.com/abedmurrar/generator), a fork
of [expressjs/generator](https://github.com/expressjs/generator) (by TJ
Holowaychuk and contributors, MIT License) from upstream's master, 65 commits
after the express-generator 4.16.1 release.

The apps it generates:

  * depend on [abedmurrar/express](https://github.com/abedmurrar/express) 5
    under the name `express` (`"express": "npm:@abedmurrar/express@^5.4.1"`),
    so the code keeps `require('express')`, and run on Node.js 22.18 or newer
  * default to pug (jade still works, with a deprecation warning), with
    current versions of every dependency, and `--css sass` on the `sass`
    package
  * show the message of an internal error (a 500) only in development
  * can be TypeScript that Node.js runs directly (`--ts`), ES modules
    (`--esm`), a JSON API (`--api`), with tests on `node:test` (`--test`) and
    with a Dockerfile (`--docker`)
  * can use the fork's 6.x line instead (`--next`)

The generator itself:

  * strict TypeScript in `src/`, compiled to `bin/express-cli.js`
  * Node.js 22 or newer, and one dependency (ejs) in place of five
  * tests on `node:test`, with 100% coverage of the compiled CLI, on Node.js
    22, 24 and 26, on Linux and Windows; CI also installs, starts and
    requests the generated apps, type-checks the TypeScript ones and runs
    their tests

See [HISTORY.md](HISTORY.md) for the details. It is published to npm as
`@abedmurrar/express-generator`.

## Installation

```sh
$ npx @abedmurrar/express-generator myapp
```

or, to keep the `express` command on your `PATH`:

```sh
$ npm install -g @abedmurrar/express-generator
```

(`npm install -g express-generator` and `npx express-generator` install
upstream's 4.x package.) To run it from a clone of this repository instead:
`npm install && npm run build && npm link`.

## Quick Start

The quickest way to get started with express is to utilize the executable `express(1)` to generate an application as shown below:

Create the app:

```bash
$ express --view=hbs /tmp/foo && cd /tmp/foo
```

Install dependencies:

```bash
$ npm install
```

Start your Express.js app at `http://localhost:3000/`:

```bash
$ npm start
```

## Command Line Options

This generator can also be further configured with the following command line flags.

        --version        output the version number
    -e, --ejs            add ejs engine support
        --pug            add pug engine support
        --hbs            add handlebars engine support
    -H, --hogan          add hogan.js engine support
    -v, --view <engine>  add view <engine> support (dust|ejs|hbs|hjs|jade|pug|twig|vash) (defaults to pug)
        --no-view        use static html instead of view engine
    -c, --css <engine>   add stylesheet <engine> support (less|stylus|compass|sass) (defaults to plain css)
        --api            generate a JSON API app (no views, public files or css)
        --esm            use ES modules (import and export)
        --ts             use TypeScript, run by Node.js without a build step (alias: --typescript)
        --test           add tests on node:test
        --docker         add a Dockerfile and .dockerignore
        --next           use the fork's 6.x line (release candidate, Node.js 24 or later)
        --git            add .gitignore
    -f, --force          force on non-empty directory
    -h, --help           output usage information

The options combine: for example `express --ts --api --test --docker my-api`
creates a TypeScript JSON API with tests and a Dockerfile. `--ts` is always
ES modules, so `--esm` adds nothing to it. `--api` cannot be combined with
`--view`, `--no-view`, `--css` or the view engine options, since an API app
has no views and no css. An unknown `--view` or `--css` value is an error.

### Errors

In development (when `NODE_ENV` is unset or `development`), the error page,
or the JSON error of `--api`, shows the error's message and stack. Otherwise
it shows the message only of errors made to be shown (`err.expose`, which
http-errors sets for 4xx statuses, so a 404 still says "Not Found"), and the
status's standard message for the rest: a route that throws gives "Internal
Server Error", not the error's own message.

### TypeScript (`--ts`)

The app is `.ts` files that Node.js runs as they are, by stripping the types
(Node.js 22.18 or newer), so `npm start` needs no build step. tsconfig.json
has `noEmit`, `allowImportingTsExtensions` (imports name `.ts` files),
`erasableSyntaxOnly` (only syntax Node.js can strip: no enums or namespaces),
`verbatimModuleSyntax` and `strict`. `npm run typecheck` runs `tsc`, with
Express's own types and the `@types` packages of the other dependencies;
modules.d.ts declares the few imported packages that have no types
(dustjs-linkedin for `--view dust`, node-compass for `--css compass`).

### Docker (`--docker`)

The Dockerfile runs `npm ci --omit=dev`, which needs package-lock.json: run
`npm install` once before `docker build`. CI builds and runs the images of a
`--docker` app and a `--ts --docker` app.

### The 6.x line (`--next`)

`--next` makes the app depend on the fork's 6.x line, its breaking major,
which is published as release candidates on npm's `next` tag:
`"express": "npm:@abedmurrar/express@^6.0.0-rc.0"`, which takes the later
release candidates and 6.0.0. The app needs Node.js 24 or newer
(`"engines": { "node": ">=24" }`, and `@types/node` 24 with `--ts`). The
generated code is the same: it runs on both lines. What changes between them
is in [MIGRATING-6.md](https://github.com/abedmurrar/express/blob/6.x/MIGRATING-6.md).

### Sass and Less (`--css sass`, `--css less`)

Neither `sass` nor `less` 4 has an Express middleware, so the app has a route
for `/stylesheets/style.css` that compiles `style.sass` or `style.less`: on
each request in development, and once, then from memory, otherwise. A
compile error goes to the error handler. (less-middleware, which upstream
uses, pins less 3, whose dependencies have a critical advisory.)

### Dust (`--view dust`)

dustjs-linkedin has no Express engine of its own, so app.js registers one:
it compiles each view once (on each render in development) and renders it.
adaro, which upstream uses, pins dustjs-linkedin 2.7, whose prototype
pollution advisory (GHSA-c6rp-wrp9-qr4q) is fixed in 3.0.

### View engines

Each engine's current npm version installs and renders the generated views on
Node.js 22, 24 and 26 with Express 5 (CI checks it). jade is deprecated (npm
marks it so: it was renamed to pug), and `--view jade` says so. hjs (`hjs`)
and vash (`vash`) work but have had no release in years.

### Known vulnerabilities

`npm audit --omit=dev` finds nothing in the default app, nor in
dustjs-linkedin 3.0.1 and less 4.9.1, which `--view dust` and `--css less`
now use in place of adaro and less-middleware.

## Testing

```sh
$ npm test
$ npm run lint
$ npm run typecheck
```

`npm test` builds the CLI, then generates apps, installs their dependencies
with `npm install`, starts them, and runs their `typecheck` and `test`
scripts, so it needs network access and takes a few minutes. `npm run
test-ci` also checks for 100% coverage of the CLI. To skip the installs, for
example:

```sh
$ npm run build
$ node --test --test-skip-pattern="installable|npm start|npm test|typecheck|export an express app" test/cmd.js test/options.js
```

## License

[MIT](LICENSE)

[ci-image]: https://github.com/abedmurrar/generator/actions/workflows/ci.yml/badge.svg?branch=master
[ci-url]: https://github.com/abedmurrar/generator/actions/workflows/ci.yml
