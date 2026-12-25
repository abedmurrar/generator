4.16.1-fork.0 / unreleased
==========================

  * Fork of express-generator at abedmurrar/generator, from upstream's master
    (65 commits after 4.16.1), generating the same apps byte for byte
    (expressjs/generator, by TJ Holowaychuk and contributors, MIT License)
  * Strict TypeScript in `src/`, compiled to CommonJS in `bin/express-cli.js`
  * Requires Node.js 22 or newer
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
  * No `var`: `const` and `let` (Biome's `noVar` rule)
  * Tests on `node:test`: every case of upstream's test/cmd.js, with the
    global `fetch` in place of supertest, plus the prompt, the cmd.exe
    instructions and the argument parsing. The `--css sass` app's install
    and start tests are skipped: its node-sass-middleware 0.11.0 needs
    node-sass 4, which does not install on Node.js 22+
  * A test that runs upstream's CLI (kept in test/fixtures/upstream, with the
    dependency versions upstream pinned) and this one on the same 45 sets of
    arguments, and compares the exit codes, the output and the generated
    files byte for byte
  * Biome in place of ESLint
  * CI: Node.js 22, 24 and 26 on Linux and Windows, with 100% line, branch
    and function coverage of `bin/express-cli.js`, collected from the CLI's
    child processes
  * Removed appveyor.yml and the CodeQL and Scorecard workflows, which need
    upstream's AppVeyor, CodeQL and Scorecard setup

4.16.1 / 2019-05-03
===================

  * Last release of upstream's express-generator; its master went on to the
    65 commits this fork starts from
