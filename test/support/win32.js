'use strict'

// Loaded with `node --require` before the CLI, so that it sees what
// cmd.exe gives it on Windows: process.platform 'win32' and no `_`
// variable (shells set `_`, cmd.exe does not). Node.js has already loaded
// its own modules for the real platform by then.

Object.defineProperty(process, 'platform', { value: 'win32' })
delete process.env._
