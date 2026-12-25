'use strict'

const { exec } = require('node:child_process')
const net = require('node:net')
const kill = require('tree-kill')
const utils = require('./utils')

/**
 * Runs `npm start` in a generated app on a free port, with the variables
 * in `env` when given, and stops it with its child processes (npm runs the
 * app in a shell).
 */

class AppRunner {
  constructor(dir, env) {
    this.child = null
    this.dir = dir
    this.env = env
    this.host = '127.0.0.1'
    this.port = 0
  }

  url(pathname) {
    return `http://${this.host}:${this.port}${pathname}`
  }

  async start() {
    this.port = await freePort()

    const env = Object.assign(utils.childEnvironment(), this.env)
    env.PORT = String(this.port)

    const child = exec('npm start', { cwd: this.dir, env: env })
    this.child = child
    child.stderr.pipe(process.stderr, { end: false })

    await new Promise((resolve, reject) => {
      let done = false

      child.on('exit', (code) => {
        this.child = null

        if (!done) {
          done = true
          reject(new Error(`Unexpected app exit with code ${code}`))
        }
      })

      const tryConnect = () => {
        if (done || !this.child) return

        const socket = net.connect(this.port, this.host)

        socket.on('connect', () => {
          socket.end()

          if (!done) {
            done = true
            resolve()
          }
        })

        socket.on('error', (err) => {
          socket.destroy()

          if (err.syscall !== 'connect') {
            done = true
            reject(err)
            return
          }

          setTimeout(tryConnect, 50)
        })
      }

      setImmediate(tryConnect)
    })
  }

  async stop() {
    const child = this.child
    if (!child) return

    child.stderr.unpipe()
    child.removeAllListeners('exit')
    this.child = null

    await new Promise((resolve, reject) => {
      kill(child.pid, 'SIGTERM', (err) => (err ? reject(err) : resolve()))
    })
  }
}

/**
 * A port nothing listens on, from the operating system.
 */

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

module.exports = AppRunner
