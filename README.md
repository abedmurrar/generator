[![Express Logo](https://i.cloudup.com/zfY6lL7eFa-3000x3000.png)](http://expressjs.com/)

[Express'](https://www.npmjs.com/package/express) application generator.

[![CI][ci-image]][ci-url]

## This fork

This is [abedmurrar/generator](https://github.com/abedmurrar/generator), a fork
of [expressjs/generator](https://github.com/expressjs/generator) (by TJ
Holowaychuk and contributors, MIT License) from upstream's master, 65 commits
after the express-generator 4.16.1 release. It generates the same apps, byte
for byte (a test runs upstream's CLI and this one on the same arguments and
compares the output and every generated file), and differs in how it is
built:

  * strict TypeScript in `src/`, compiled to `bin/express-cli.js`
  * Node.js 22 or newer, and one dependency (ejs) in place of five
  * tests on `node:test`, with 100% coverage of the compiled CLI, on Node.js
    22, 24 and 26, on Linux and Windows

See [HISTORY.md](HISTORY.md) for the details. It is not published to npm.

## Installation

From a clone of this repository:

```sh
$ npm install
$ npm run build
$ npm link
```

That puts the `express` command on your `PATH`. (`npm install -g
express-generator` and `npx express-generator` install upstream's package.)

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
    -v, --view <engine>  add view <engine> support (dust|ejs|hbs|hjs|jade|pug|twig|vash) (defaults to jade)
        --no-view        use static html instead of view engine
    -c, --css <engine>   add stylesheet <engine> support (less|stylus|compass|sass) (defaults to plain css)
        --git            add .gitignore
    -f, --force          force on non-empty directory
    -h, --help           output usage information

## Testing

```sh
$ npm test
$ npm run lint
$ npm run typecheck
```

`npm test` builds the CLI, then generates apps, installs their dependencies
with `npm install` and starts them, so it needs network access and takes a
few minutes. `npm run test-ci` also checks for 100% coverage of the CLI.

## License

[MIT](LICENSE)

[ci-image]: https://github.com/abedmurrar/generator/actions/workflows/ci.yml/badge.svg?branch=master
[ci-url]: https://github.com/abedmurrar/generator/actions/workflows/ci.yml
