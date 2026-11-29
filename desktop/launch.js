// One command for desktop dev: start Next dev, wait for it, then launch Electron.
// Kills the dev server when the app window closes.
const { spawn } = require('child_process')
const http = require('http')
const electron = require('electron')

const URL = 'http://localhost:3000'
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'

const ping = () => new Promise((resolve) => {
  const req = http.get(URL, (res) => { res.resume(); resolve(true) })
  req.on('error', () => resolve(false))
  req.setTimeout(1500, () => { req.destroy(); resolve(false) })
})

async function waitForServer(tries = 60) {
  for (let i = 0; i < tries; i++) {
    if (await ping()) return true
    await new Promise((r) => setTimeout(r, 1000))
  }
  return false
}

async function main() {
  const alreadyUp = await ping()
  let dev = null
  if (!alreadyUp) {
    console.log('Starting the VoidTrace dev server...')
    dev = spawn(npmCmd, ['run', 'dev'], { stdio: 'inherit', shell: process.platform === 'win32' })
  }
  if (!(await waitForServer())) {
    console.error('Dev server did not start on', URL)
    if (dev) dev.kill()
    process.exit(1)
  }
  console.log('Launching VoidTrace desktop...')
  const app = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, VT_URL: URL } })
  app.on('close', (code) => { if (dev) dev.kill(); process.exit(code ?? 0) })
}

main()
