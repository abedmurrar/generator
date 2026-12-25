'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const WARNINGS_REGEXP = /[\r\n]((?:\x20{2}warning: [^\r\n]+\r?\n)+)\r?\n/g

module.exports.childEnvironment = childEnvironment
module.exports.parseCreatedFiles = parseCreatedFiles
module.exports.parseWarnings = parseWarnings
module.exports.stripColors = stripColors
module.exports.stripWarnings = stripWarnings
module.exports.tmpDir = tmpDir

/**
 * The environment for npm and the generated apps: this one without npm's
 * variables, without NODE_V8_COVERAGE, so that the coverage run (test-ci)
 * collects coverage of the CLI only, not of npm or the apps, and without
 * NODE_TEST_CONTEXT, so that an app's own `node --test` reports as usual.
 */

function childEnvironment() {
  const env = Object.create(null)

  for (const key in process.env) {
    if (key.slice(0, 4) !== 'npm_' && key !== 'NODE_V8_COVERAGE' && key !== 'NODE_TEST_CONTEXT') {
      env[key] = process.env[key]
    }
  }

  return env
}

function parseCreatedFiles(output, dir) {
  const files = []
  const lines = output.split(/[\r\n]+/)

  for (const line of lines) {
    const match = /create.*?: (.*)$/.exec(line)

    if (match) {
      let file = match[1]

      if (dir) {
        file = path.resolve(dir, file)
        file = path.relative(dir, file)
      }

      file = file.replace(/\\/g, '/')
      files.push(file)
    }
  }

  return files
}

function parseWarnings(str) {
  const warnings = []

  for (const match of str.matchAll(WARNINGS_REGEXP)) {
    warnings.push(
      match[1]
        .split(/\r?\n/)
        .slice(0, -1)
        .map((line) => line.slice(11))
        .join('\n')
    )
  }

  return warnings
}

function stripColors(str) {
  return str.replace(/\x1b\[(\d+)m/g, '_color_$1_')
}

function stripWarnings(str) {
  return str.replace(WARNINGS_REGEXP, '')
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'express-generator-'))
}
