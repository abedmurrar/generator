Unreleased (fork)
=================

5.2.0 / 2026-12-31
==================

  * Apps with a view engine look for files in `public/` after the routes, not
    before them. `express.static()` looks on the disk for every `GET` that
    gets to it, so each request to a route waited for that too; a small JSON
    answer takes twice the CPU time then. A route now wins over a file with
    the same path. `--no-view` apps keep the files first, as their home page is
    a file
  * New apps ask for Express `^5.5.19`, or `^6.0.0-rc.10` with `--express 6`,
    the first versions with both security fixes of 2026-12-31: long `Accept`
    headers can't keep up to 194 MB in use (GHSA-pp8h-7664-992r), and a second
    body parser doesn't read what comes after a compressed body
    (GHSA-2765-xj8x-cc8p). The old ranges took these versions too, but also
    allowed the ones before them

5.1.0 / 2026-12-26
==================

  * `--express <version>` picks the fork's Express line: 5 (the default,
    `npm:@abedmurrar/express@^5.4.1`, Node.js 22.18 or newer) or 6
    (`npm:@abedmurrar/express@^6.0.0-rc.0`, Node.js 24 or newer, and
    `@types/node` 24 with `--ts`); README.md has a table of the two
  * `--view dust` renders with dustjs-linkedin 3 itself, through an engine in
    app.js, in place of adaro, which pins dustjs-linkedin 2.7 and its
    prototype pollution advisory (GHSA-c6rp-wrp9-qr4q); views are compiled
    once, and on each render in development
  * `--css less` compiles `style.less` with less 4 on request, as `--css sass`
    does, in place of less-middleware, which pins less 3 and its dependencies'
    critical advisory (GHSA-fjxv-7rqg-78g4)
  * Neither option warns of a vulnerability any more: `npm audit --omit=dev`
    finds none in either
  * `package.json` has `bin` and `repository` in the form npm writes (`npm pkg fix`):
    publishing 5.0.0 warned that it "removed" the `bin` script, which it had
    only rewritten from `./bin/express-cli.js` to `bin/express-cli.js`

5.0.0 / 2026-12-25
==================

  * Fork of express-generator at abedmurrar/generator, from upstream's master
    (65 commits after 4.16.1)
    (expressjs/generator, by TJ Holowaychuk and contributors, MIT License)
  * Strict TypeScript in `src/`, compiled to CommonJS in `bin/express-cli.js`
  * Requires Node.js 22 or newer
  * Published to npm as `@abedmurrar/express-generator`, from a version tag by
    `.github/workflows/release.yml` with provenance (RELEASING.md); the
    command is still `express`
  * One dependency, ejs 7, down from five: `util.parseArgs` in place of
    minimist, `fs.mkdirSync` in place of mkdirp, an extension check in place
    of minimatch, and a sort in place of sorted-object
  * Argument parsing differs from minimist's only where minimist did
    something odd:
    - a numeric directory (`express 123`) works; minimist made it a number,
      and the CLI crashed on it
    - a string option given twice (`--css less --css sass`) takes the last
      value; minimist made an array, which meant plain css
    - a short option with its value attached (`-csass`) means `--css sass`;
      minimist read `-c` with no value and unknown options `-s` and `-a`
  * Generated apps:
    - depend on abedmurrar/express 5 under the name `express`
      (`"express": "npm:@abedmurrar/express@^5.4.1"`), so they keep
      `require('express')`
    - have `"engines": { "node": ">=22.18" }` and a `dev` script,
      `node --watch ./bin/www`
    - default to pug, not jade; `--view jade` still works, with a warning
      that jade is deprecated (npm marks it so: it was renamed to pug)
    - get current versions of their dependencies: debug 4, http-errors 2,
      morgan 1.12, cookie-parser 1.4.7, ejs 7, hbs 4.4, pug 3, twig 3,
      vash 0.13, less-middleware 3, stylus 0.64, node-compass 0.2.4; adaro
      1.0.4, hjs 0.0.6 and jade 1.11.0 have no newer versions
    - `--css sass` uses the `sass` package, in place of
      node-sass-middleware and node-sass, which npm marks deprecated and
      which do not install on Node.js 22+: the app compiles the stylesheet
      on each request in development, and once, then cached, otherwise; a
      Sass error goes to the error handler
    - `--css compass` warns that Compass is deprecated (no longer maintained,
      and needs Ruby)
    - `--view dust` and `--css less` still work, with a warning that their
      production dependencies have known vulnerabilities (`npm audit
      --omit=dev`): adaro 1.0.4 depends on dustjs-linkedin 2.7, which has a
      high severity prototype pollution advisory (GHSA-c6rp-wrp9-qr4q), and
      less-middleware 3.1.0 depends on less 3.9, which depends on the
      deprecated `request` package and a form-data with a critical advisory
      (GHSA-fjxv-7rqg-78g4); none of them has a fixed release
    - the error handlers show an error's message outside development only
      when the error is made to be shown (`err.expose`, which http-errors
      sets for 4xx statuses), and the status's standard message otherwise
      (`http.STATUS_CODES`), so the message of an internal error (a 500)
      does not reach clients; in development they show the message and the
      stack, as before
  * An unknown `--view` or `--css` value is a usage error, listing the
    engines; upstream generated an app without views, or with plain css
  * New options:
    - `--ts` (or `--typescript`): a TypeScript app, as ES modules that
      Node.js runs directly (type stripping, no build step), with
      tsconfig.json (`noEmit`, `allowImportingTsExtensions`,
      `erasableSyntaxOnly`, `verbatimModuleSyntax`, `strict`), typescript
      and the type packages as devDependencies, a `typecheck` script, and
      modules.d.ts for the imported packages without types (adaro,
      node-compass)
    - `--esm`: the JavaScript app as ES modules (`"type": "module"`)
    - `--api`: a JSON API app, with `express.json()`, a `/users` route that
      returns JSON, and JSON 404 and error handlers, without views,
      `public/` or css; `--api` with `--view`, `--no-view`, `--css` or a
      view engine option is a usage error
    - `--test`: test/app.test.js (or .ts) on `node:test`, with the global
      `fetch` against `app.listen(0)`, and a `test` script, `node --test`
    - `--docker`: a Dockerfile (node:24-alpine, `npm ci --omit=dev`, runs as
      the `node` user, `EXPOSE 3000`) and .dockerignore; the Dockerfile
      copies package-lock.json, which a new app has once `npm install` has
      run, as the Dockerfile and the printed instructions say
  * No `var` in the CLI: `const` and `let` (Biome's `noVar` rule)
  * Tests on `node:test`: every case of upstream's test/cmd.js, with the
    global `fetch` in place of supertest, plus the prompt, the cmd.exe
    instructions and the argument parsing, and test/options.js for the new
    options: the files of each combination, the rejected combinations, and
    the installed apps, started, type-checked (`--ts`) and tested (`--test`)
  * Before the generated apps changed, a test ran upstream's CLI and this
    one on the same 45 sets of arguments and compared the output and the
    generated files byte for byte; it is gone now that they differ on purpose
  * Biome in place of ESLint
  * CI: Node.js 22, 24 and 26 on Linux and Windows, with 100% line, branch
    and function coverage of `bin/express-cli.js`, collected from the CLI's
    child processes, and a job that builds the images of a `--docker` app
    and a `--ts --docker` app, runs them, and checks that they answer with
    200 and run as the `node` user
  * Removed appveyor.yml and the CodeQL and Scorecard workflows, which need
    upstream's AppVeyor, CodeQL and Scorecard setup

4.16.1 / 2019-05-03
===================

  * Last release of upstream's express-generator; its master went on to the
    65 commits this fork starts from
