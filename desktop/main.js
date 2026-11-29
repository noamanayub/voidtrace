// VoidTrace desktop shell.
// - Main window runs the VoidTrace UI (dev server in dev, bundled ./out in production).
// - A second "agent browser" window is a REAL controllable browser the agent drives.
//   The renderer talks to it only through the allow-listed IPC in preload.js.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const path = require('path')
const http = require('http')
const fs = require('fs')
const os = require('os')
const { spawn, spawnSync } = require('child_process')

let mainWin = null
let agentWin = null

// ---- Minimal static server for the production build (./out) ----
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain' }
function serveStatic(root) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0])
      if (p.endsWith('/')) p += 'index.html'
      let file = path.join(root, p)
      if (!file.startsWith(root)) { res.statusCode = 403; return res.end() }
      if (!fs.existsSync(file) && fs.existsSync(file + '.html')) file += '.html'
      fs.readFile(file, (err, data) => {
        if (err) { res.statusCode = 404; return res.end('Not found') }
        res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream')
        res.end(data)
      })
    })
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/`))
  })
}

async function appUrl() {
  if (process.env.VT_URL) return process.env.VT_URL
  return serveStatic(path.join(__dirname, '..', 'frontend', 'out'))
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, 'icon.ico'),
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'frontend', 'public', 'icon.png'),
  ]
  return candidates.find((p) => fs.existsSync(p))
}

async function createMainWindow() {
  const iconPath = resolveAppIcon()
  mainWin = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    backgroundColor: '#000000',
    title: 'VoidTrace Intelligent',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  const url = await appUrl()
  mainWin.webContents.on('did-finish-load', () => console.log('[VoidTrace] main window loaded:', url))
  mainWin.webContents.on('did-fail-load', (_e, code, desc) => console.error('[VoidTrace] load failed:', code, desc))
  if (process.env.VT_DIAG) {
    mainWin.webContents.on('console-message', (_e, _lvl, msg) => console.log('[renderer]', msg))
    mainWin.webContents.on('render-process-gone', (_e, d) => console.error('[renderer gone]', JSON.stringify(d)))
    mainWin.webContents.on('did-finish-load', () => setTimeout(async () => {
      const info = await mainWin.webContents.executeJavaScript("JSON.stringify({len:document.body.innerHTML.length, text:document.body.innerText.slice(0,160)})").catch((e) => 'exec err: ' + e)
      console.log('[VoidTrace] dom', info)
    }, 4500))
  }
  mainWin.loadURL(url)
  // open <a target=_blank> in the system browser, not inside the app
  mainWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
  mainWin.on('closed', () => { mainWin = null })
}

// ---- Agent browser control ----
function ensureAgentWindow() {
  if (agentWin && !agentWin.isDestroyed()) return agentWin
  const iconPath = resolveAppIcon()
  agentWin = new BrowserWindow({
    width: 1100, height: 800, title: 'VoidTrace Agent Browser', backgroundColor: '#ffffff',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  // Load a real (blank) document immediately. Running JS in a window that has never
  // loaded a page never returns, which would hang the first observe().
  agentWin.loadURL('about:blank')
  agentWin.on('closed', () => { agentWin = null })
  return agentWin
}

const wc = () => ensureAgentWindow().webContents

// Resolve once the page has stopped loading (with a cap so a slow page can't hang us).
const waitLoad = (contents) => new Promise((resolve) => {
  if (!contents.isLoadingMainFrame()) return resolve()
  const done = () => { clearTimeout(t); contents.off('did-stop-loading', done); resolve() }
  const t = setTimeout(done, 20000)
  contents.once('did-stop-loading', done)
})

// Run the observer, but never before the window has a document ready.
async function observe() {
  const c = wc()
  await waitLoad(c)
  return c.executeJavaScript(OBSERVE_JS, true)
}

// Collect visible text + interactive elements, each tagged with an index the agent can act on.
const OBSERVE_JS = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const sel = 'a,button,input,textarea,select,[role=button],[role=link],[role=textbox],[contenteditable=true]'
  const els = [...document.querySelectorAll(sel)].filter(vis).slice(0, 60)
  const items = els.map((el, i) => {
    el.setAttribute('data-vt-idx', String(i))
    const tag = el.tagName.toLowerCase()
    const label = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || el.value || el.innerText || el.getAttribute('title') || '').trim().replace(/\\s+/g, ' ').slice(0, 80)
    const type = el.getAttribute('type') || tag
    return '[' + i + '] <' + tag + (type && type !== tag ? ' ' + type : '') + '> ' + (label || '(no label)')
  })
  const text = (document.body.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 3000)
  return { url: location.href, title: document.title, elements: items, text }
})()`

ipcMain.handle('agent:open', async () => { ensureAgentWindow().show(); return true })
ipcMain.handle('agent:close', async () => { if (agentWin && !agentWin.isDestroyed()) agentWin.close(); return true })

ipcMain.handle('agent:navigate', async (_e, url) => {
  const c = wc()
  try { await c.loadURL(/^https?:\/\//.test(url) ? url : 'https://' + url) } catch { /* some sites abort the main load; observe what we have */ }
  await waitLoad(c)
  return observe()
})

ipcMain.handle('agent:observe', async () => observe())

ipcMain.handle('agent:click', async (_e, index) => {
  const c = wc()
  const ok = await c.executeJavaScript(`(() => { const el = document.querySelector('[data-vt-idx="${Number(index)}"]'); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true })()`, true)
  await waitLoad(c)
  return { ok, ...(await c.executeJavaScript(OBSERVE_JS, true)) }
})

ipcMain.handle('agent:type', async (_e, index, text) => {
  const c = wc()
  const safe = JSON.stringify(String(text))
  const ok = await c.executeJavaScript(`(() => {
    const el = document.querySelector('[data-vt-idx="${Number(index)}"]');
    if (!el) return false;
    el.focus();
    const set = Object.getOwnPropertyDescriptor(el.__proto__, 'value')?.set
      || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (set) {
      set.call(el, ${safe});
    } else {
      el.value = ${safe};
    }
    if (el.isContentEditable) el.innerText = ${safe};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`, true)
  return { ok, ...(await c.executeJavaScript(OBSERVE_JS, true)) }
})

ipcMain.handle('agent:key', async (_e, key) => {
  const c = wc()
  if (key === 'Enter') {
    c.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
    c.sendInputEvent({ type: 'char', keyCode: '\r' })
    c.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
    // Fallback for form submissions
    await c.executeJavaScript(`(() => {
      const active = document.activeElement;
      if (active && active.form) {
        if (typeof active.form.requestSubmit === 'function') active.form.requestSubmit();
        else active.form.submit();
      }
    })()`).catch(() => { })
  }
  await waitLoad(c)
  return c.executeJavaScript(OBSERVE_JS, true)
})

ipcMain.handle('agent:scroll', async (_e, direction) => {
  const c = wc()
  const delta = direction === 'up' ? -600 : 600
  await c.executeJavaScript(`window.scrollBy(0, ${delta})`, true)
  return observe()
})

ipcMain.handle('agent:back', async () => {
  const c = wc()
  if (c.canGoBack()) {
    c.goBack()
    await waitLoad(c)
  }
  return observe()
})

// ---- Terminal ----
// Runs a command, streams output via terminal:data, and returns captured output.
// Each command runs in its own shell, so `cd` wouldn't normally carry over. We append a
// marker that prints the resulting directory, capture it, and start the next command there.
const CWD_MARK = '__VT_CWD_7f3a__:'
let termCwd = os.homedir()
ipcMain.handle('terminal:cwd', async () => termCwd)
ipcMain.handle('terminal:run', async (e, command) => {
  if (typeof command !== 'string' || !command.trim()) return { code: -1, cwd: termCwd, output: '' }
  const isWin = process.platform === 'win32'
  const sh = isWin ? 'powershell.exe' : 'bash'
  const wrapped = isWin
    ? `${command}; Write-Output "${CWD_MARK}$((Get-Location).Path)"`
    : `${command}; printf '${CWD_MARK}%s\\n' "$PWD"`
  const args = isWin ? ['-NoProfile', '-NonInteractive', '-Command', wrapped] : ['-lc', wrapped]
  return new Promise((resolve) => {
    let child, buf = '', finished = false
    const done = (code, extraNote = '') => {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      const m = buf.match(new RegExp(CWD_MARK + '(.*)'))
      if (m && m[1].trim()) termCwd = m[1].trim()
      const cleanOutput = buf
        .replace(new RegExp(CWD_MARK + '[^\\r\\n]*\\r?\\n?', 'g'), '')
        .trim()
      const maxChars = 16000
      const truncated = cleanOutput.length > maxChars
        ? cleanOutput.slice(0, maxChars) + `\n... [truncated ${cleanOutput.length - maxChars} chars]`
        : cleanOutput
      const finalOutput = extraNote ? (truncated ? `${truncated}\n${extraNote}` : extraNote) : truncated
      e.sender.send('terminal:data', `\n[exit ${code}]\n`)
      resolve({ code, cwd: termCwd, output: finalOutput })
    }
    const timeout = setTimeout(() => {
      try { child?.kill() } catch { }
      e.sender.send('terminal:data', '\n[timed out after 60s]\n')
      done(-1, '[Command timed out after 60s]')
    }, 60000)
    try {
      child = spawn(sh, args, { cwd: termCwd })
    } catch (err) {
      e.sender.send('terminal:data', `\n[could not start shell: ${err.message}]\n`)
      return done(-1, `[could not start shell: ${err.message}]`)
    }
    const onData = (d) => { const s = d.toString(); buf += s; e.sender.send('terminal:data', s) }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('error', (err) => { e.sender.send('terminal:data', `\n[error: ${err.message}]\n`); done(-1, `[error: ${err.message}]`) })
    child.on('close', (code) => done(code ?? -1))
  })
})

// ---- File System Tools for Agent Mode ----
function resolveFilePath(p) {
  if (!p || typeof p !== 'string') return termCwd
  return path.isAbsolute(p) ? path.normalize(p) : path.normalize(path.join(termCwd, p))
}

ipcMain.handle('file:read', async (_e, filePath) => {
  try {
    const fullPath = resolveFilePath(filePath)
    if (!fs.existsSync(fullPath)) {
      return { ok: false, error: `File not found: ${fullPath}` }
    }
    const stat = fs.statSync(fullPath)
    if (stat.isDirectory()) {
      return { ok: false, error: `Path is a directory, not a file: ${fullPath}` }
    }
    const content = fs.readFileSync(fullPath, 'utf8')
    const maxChars = 50000
    const truncated = content.length > maxChars
      ? content.slice(0, maxChars) + `\n... [truncated ${content.length - maxChars} chars]`
      : content
    return { ok: true, path: fullPath, content: truncated }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('file:write', async (_e, filePath, content) => {
  try {
    const fullPath = resolveFilePath(filePath)
    const dir = path.dirname(fullPath)
    const createdDir = !fs.existsSync(dir)
    if (createdDir) {
      fs.mkdirSync(dir, { recursive: true })
    }
    const created = !fs.existsSync(fullPath)
    const data = typeof content === 'string' ? content : String(content ?? '')
    fs.writeFileSync(fullPath, data, 'utf8')
    return { ok: true, path: fullPath, bytes: Buffer.byteLength(data, 'utf8'), created, createdDir: createdDir ? dir : undefined }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('file:edit', async (_e, filePath, target, replacement) => {
  try {
    const fullPath = resolveFilePath(filePath)
    if (!fs.existsSync(fullPath)) {
      return { ok: false, error: `File not found: ${fullPath}` }
    }
    const original = fs.readFileSync(fullPath, 'utf8')
    if (!original.includes(target)) {
      return { ok: false, error: `Target string not found in ${fullPath}` }
    }
    const updated = original.split(target).join(replacement)
    fs.writeFileSync(fullPath, updated, 'utf8')
    return { ok: true, path: fullPath }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('file:list', async (_e, dirPath) => {
  try {
    const fullDir = resolveFilePath(dirPath || '.')
    if (!fs.existsSync(fullDir)) {
      return { ok: false, error: `Directory not found: ${fullDir}` }
    }
    const stat = fs.statSync(fullDir)
    if (!stat.isDirectory()) {
      return { ok: false, error: `Path is not a directory: ${fullDir}` }
    }
    const entries = fs.readdirSync(fullDir, { withFileTypes: true })
    const items = entries.slice(0, 100).map((d) => {
      let size = 0
      try {
        if (!d.isDirectory()) {
          size = fs.statSync(path.join(fullDir, d.name)).size
        }
      } catch { }
      return {
        name: d.name,
        isDirectory: d.isDirectory(),
        size,
      }
    })
    return { ok: true, dir: fullDir, items }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// Shares termCwd with the terminal, so relative file paths and shell commands follow the same directory.
ipcMain.handle('file:cd', async (_e, dirPath) => {
  const fullDir = resolveFilePath(dirPath)
  if (!fs.existsSync(fullDir) || !fs.statSync(fullDir).isDirectory()) {
    return { ok: false, error: `Directory not found: ${fullDir}`, cwd: termCwd }
  }
  const from = termCwd
  termCwd = fullDir
  return { ok: true, from, cwd: termCwd }
})

ipcMain.handle('file:mkdir', async (_e, dirPath) => {
  try {
    const fullDir = resolveFilePath(dirPath)
    const existed = fs.existsSync(fullDir)
    if (existed && !fs.statSync(fullDir).isDirectory()) {
      return { ok: false, error: `A file already exists at: ${fullDir}` }
    }
    fs.mkdirSync(fullDir, { recursive: true })
    return { ok: true, path: fullDir, created: !existed }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('file:exists', async (_e, filePath) => {
  try {
    const fullPath = resolveFilePath(filePath)
    return { exists: fs.existsSync(fullPath), path: fullPath }
  } catch {
    return { exists: false }
  }
})

// Recursively scan a workspace folder (bounded depth & file count, skipping heavy build/vendor dirs).
const SCAN_SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'out', 'build', '__pycache__', '.venv', 'venv', '.idea', '.vs'])
function scanFolderTree(rootDir, maxDepth = 3, maxFiles = 200) {
  const files = []
  let truncated = false
  function walk(dir, relPrefix, depth) {
    if (files.length >= maxFiles) { truncated = true; return }
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    entries.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1))
    for (const ent of entries) {
      if (files.length >= maxFiles) { truncated = true; return }
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name
      if (ent.isDirectory()) {
        if (SCAN_SKIP_DIRS.has(ent.name)) continue
        if (depth < maxDepth) {
          walk(path.join(dir, ent.name), rel, depth + 1)
        } else {
          files.push(`${rel}/`)
        }
      } else {
        files.push(rel)
      }
    }
  }
  walk(rootDir, '', 0)
  return { files, truncated }
}

// Native folder picker: lets the user link any folder to the current chat session and cd into it immediately.
ipcMain.handle('file:pickDir', async () => {
  const win = BrowserWindow.getFocusedWindow() || (mainWin && !mainWin.isDestroyed() ? mainWin : undefined)
  const opts = {
    title: 'Select workspace folder for this chat',
    defaultPath: termCwd,
    properties: ['openDirectory', 'createDirectory'],
  }
  const { filePaths, canceled } = win
    ? await dialog.showOpenDialog(win, opts)
    : await dialog.showOpenDialog(opts)
  if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true }
  const selected = path.resolve(filePaths[0])
  termCwd = selected
  const { files, truncated } = scanFolderTree(selected)
  return { ok: true, dir: selected, files, totalCount: files.length, truncated }
})

ipcMain.handle('file:scanDir', async (_e, dirPath) => {
  try {
    const fullDir = resolveFilePath(dirPath)
    if (!fs.existsSync(fullDir) || !fs.statSync(fullDir).isDirectory()) {
      return { ok: false, error: `Directory not found: ${fullDir}`, files: [] }
    }
    const { files, truncated } = scanFolderTree(fullDir)
    return { ok: true, dir: fullDir, files, totalCount: files.length, truncated }
  } catch (err) {
    return { ok: false, error: err.message, files: [] }
  }
})

// Save a code block to a user-chosen location, defaulting to the right extension for its language.
ipcMain.handle('file:saveAs', async (_e, defaultName, content, extension) => {
  const ext = String(extension || 'txt').replace(/^\./, '')
  const { filePath, canceled } = await dialog.showSaveDialog(mainWin, {
    title: 'Save code to file',
    defaultPath: `${defaultName || 'snippet'}.${ext}`,
    filters: [{ name: `${ext.toUpperCase()} file`, extensions: [ext] }, { name: 'All files', extensions: ['*'] }],
  })
  if (canceled || !filePath) return { ok: false }
  try {
    fs.writeFileSync(filePath, typeof content === 'string' ? content : String(content ?? ''), 'utf8')
    return { ok: true, path: filePath }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

function buildElectronPdfOptions(opts = {}) {
  const validSizes = new Set(['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'Legal', 'Letter', 'Tabloid'])
  let pageSize = 'A4'
  if (typeof opts.pageSize === 'string' && validSizes.has(opts.pageSize)) {
    pageSize = opts.pageSize
  } else if (
    opts.pageSize &&
    typeof opts.pageSize === 'object' &&
    Number(opts.pageSize.width) > 0 &&
    Number(opts.pageSize.height) > 0
  ) {
    // Electron printToPDF accepts custom width/height in inches
    pageSize = {
      width: Math.max(2, Math.min(24, Number(opts.pageSize.width))),
      height: Math.max(2, Math.min(36, Number(opts.pageSize.height))),
    }
  }

  const mmToInches = (mm, fallbackMm = 12) => {
    const n = Number(mm)
    const clamped = Number.isFinite(n) ? Math.max(0, Math.min(60, n)) : fallbackMm
    return clamped / 25.4
  }

  const m = opts.margins || {}
  const scaleRaw = Number(opts.scale)
  const scale = Number.isFinite(scaleRaw) ? Math.max(0.5, Math.min(1.5, scaleRaw)) : 1

  return {
    printBackground: opts.printBackground !== false,
    landscape: Boolean(opts.landscape),
    pageSize,
    scale,
    preferCSSPageSize: false,
    margins: {
      marginType: 'custom',
      top: mmToInches(m.top, 18),
      right: mmToInches(m.right, 18),
      bottom: mmToInches(m.bottom, 18),
      left: mmToInches(m.left, 18),
    },
  }
}

ipcMain.handle('pdf:preview', async (_e, opts) => {
  try {
    const pdfOpts = buildElectronPdfOptions(opts)
    const data = await mainWin.webContents.printToPDF(pdfOpts)
    return {
      ok: true,
      base64: data.toString('base64'),
      bytes: data.length,
    }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('pdf:save', async (_e, title, opts) => {
  const safeName = String(title || 'chat').replace(/[<>:"/\\|?*]+/g, '-').slice(0, 80)
  const { filePath, canceled } = await dialog.showSaveDialog(mainWin, {
    title: 'Save chat as PDF',
    defaultPath: `${safeName}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  if (canceled || !filePath) return { ok: false, canceled: true }
  try {
    const pdfOpts = buildElectronPdfOptions(opts)
    const data = await mainWin.webContents.printToPDF(pdfOpts)
    fs.writeFileSync(filePath, data)
    return { ok: true, path: filePath, bytes: data.length }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// ---- System Apps (user-approved software integration) ----
function whichCommand(cmd) {
  try {
    const tool = process.platform === 'win32' ? 'where' : 'which'
    const res = spawnSync(tool, [cmd], { encoding: 'utf8', timeout: 2500, windowsHide: true })
    if (res.status === 0 && res.stdout) {
      const first = res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean)
      if (first) return first
    }
  } catch { }
  return null
}

function firstExisting(candidates) {
  for (const c of candidates) {
    if (!c) continue
    if (fs.existsSync(c)) return c
  }
  return null
}

ipcMain.handle('apps:detect', async () => {
  const isWin = process.platform === 'win32'
  const local = process.env.LOCALAPPDATA || ''
  const pf = process.env.ProgramFiles || 'C:\\Program Files'
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const windir = process.env.WINDIR || 'C:\\Windows'

  const catalog = isWin
    ? [
      { id: 'vscode', name: 'Visual Studio Code', category: 'Editor', cmd: 'code', paths: [path.join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'), path.join(pf, 'Microsoft VS Code', 'Code.exe')] },
      { id: 'cursor', name: 'Cursor', category: 'Editor', cmd: 'cursor', paths: [path.join(local, 'Programs', 'cursor', 'Cursor.exe')] },
      { id: 'notepad', name: 'Notepad', category: 'Editor', cmd: 'notepad', paths: [path.join(windir, 'System32', 'notepad.exe')] },
      { id: 'chrome', name: 'Google Chrome', category: 'Browser', paths: [path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe')] },
      { id: 'edge', name: 'Microsoft Edge', category: 'Browser', paths: [path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')] },
      { id: 'firefox', name: 'Mozilla Firefox', category: 'Browser', paths: [path.join(pf, 'Mozilla Firefox', 'firefox.exe'), path.join(pf86, 'Mozilla Firefox', 'firefox.exe')] },
      { id: 'explorer', name: 'File Explorer', category: 'System', paths: [path.join(windir, 'explorer.exe')] },
      { id: 'wt', name: 'Windows Terminal', category: 'Terminal', cmd: 'wt', paths: [path.join(local, 'Microsoft', 'WindowsApps', 'wt.exe')] },
      { id: 'powershell', name: 'PowerShell', category: 'Terminal', cmd: 'powershell', paths: [path.join(windir, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')] },
      { id: 'calc', name: 'Calculator', category: 'Utility', cmd: 'calc', paths: [path.join(windir, 'System32', 'calc.exe')] },
      { id: 'mspaint', name: 'Paint', category: 'Utility', cmd: 'mspaint', paths: [path.join(windir, 'System32', 'mspaint.exe')] },
      { id: 'spotify', name: 'Spotify', category: 'Media', paths: [path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe')] },
      { id: 'vlc', name: 'VLC Media Player', category: 'Media', paths: [path.join(pf, 'VideoLAN', 'VLC', 'vlc.exe'), path.join(pf86, 'VideoLAN', 'VLC', 'vlc.exe')] },
      { id: 'discord', name: 'Discord', category: 'Chat', paths: [path.join(local, 'Discord', 'Update.exe')] },
    ]
    : [
      { id: 'vscode', name: 'Visual Studio Code', category: 'Editor', cmd: 'code', paths: ['/Applications/Visual Studio Code.app', '/usr/bin/code'] },
      { id: 'chrome', name: 'Google Chrome', category: 'Browser', cmd: 'google-chrome', paths: ['/Applications/Google Chrome.app', '/usr/bin/google-chrome'] },
      { id: 'firefox', name: 'Firefox', category: 'Browser', cmd: 'firefox', paths: ['/Applications/Firefox.app', '/usr/bin/firefox'] },
    ]

  const found = []
  for (const item of catalog) {
    const resolved = firstExisting(item.paths) || (item.cmd ? whichCommand(item.cmd) : null)
    if (resolved) {
      found.push({ id: item.id, name: item.name, path: resolved, category: item.category })
    }
  }
  return found
})

ipcMain.handle('apps:pick', async () => {
  const filters = process.platform === 'win32'
    ? [{ name: 'Applications', extensions: ['exe', 'bat', 'cmd', 'lnk'] }, { name: 'All Files', extensions: ['*'] }]
    : [{ name: 'Applications', extensions: ['*'] }]
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, {
    title: 'Select Application Executable',
    properties: ['openFile'],
    filters,
  })
  if (canceled || !filePaths?.length) return { ok: false }
  const picked = filePaths[0]
  const name = path.basename(picked, path.extname(picked))
  return { ok: true, path: picked, name }
})

ipcMain.handle('apps:launch', async (_e, execPath, rawArgs) => {
  try {
    if (!execPath || typeof execPath !== 'string') return { ok: false, error: 'Missing executable path' }
    const args = Array.isArray(rawArgs)
      ? rawArgs.map(String)
      : (typeof rawArgs === 'string' && rawArgs.trim() ? rawArgs.trim().match(/(?:[^\s"]+|"[^"]*")+/g)?.map((s) => s.replace(/^"|"$/g, '')) || [] : [])

    // macOS .app bundles launch via `open -a`
    if (process.platform === 'darwin' && execPath.endsWith('.app')) {
      const child = spawn('open', ['-a', execPath, ...args], { cwd: termCwd, detached: true, stdio: 'ignore' })
      child.unref()
      return { ok: true, pid: child.pid }
    }
    const child = spawn(execPath, args, { cwd: termCwd, detached: true, stdio: 'ignore', windowsHide: false })
    child.unref()
    return { ok: true, pid: child.pid }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('apps:listRunning', async () => {
  try {
    if (process.platform === 'win32') {
      const ps = `Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object -First 40 ProcessName, MainWindowTitle | ConvertTo-Json -Compress`
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 5000, windowsHide: true })
      if (res.status !== 0) return { ok: false, error: res.stderr || 'Failed to list windows', windows: [] }
      const raw = (res.stdout || '').trim()
      if (!raw) return { ok: true, windows: [] }
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      return {
        ok: true,
        windows: list.map((w) => ({ process: String(w.ProcessName || ''), title: String(w.MainWindowTitle || '') })),
      }
    }
    return { ok: true, windows: [] }
  } catch (err) {
    return { ok: false, error: err.message, windows: [] }
  }
})

ipcMain.handle('apps:focus', async (_e, windowTitle) => {
  try {
    if (!windowTitle || typeof windowTitle !== 'string') return { ok: false, error: 'Missing windowTitle' }
    if (process.platform === 'win32') {
      const safe = windowTitle.replace(/'/g, "''")
      const ps = `$ws = New-Object -ComObject WScript.Shell; $ok = $ws.AppActivate('${safe}'); if ($ok) { Write-Output 'OK' } else { Write-Output 'NOT_FOUND' }`
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 5000, windowsHide: true })
      const ok = (res.stdout || '').trim() === 'OK'
      return { ok, error: ok ? undefined : `Window not found: ${windowTitle}` }
    }
    return { ok: false, error: 'Window focus is currently supported on Windows.' }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('apps:sendKeys', async (_e, keys, windowTitle) => {
  try {
    if (typeof keys !== 'string' || !keys.length) return { ok: false, error: 'Missing keys' }
    if (process.platform === 'win32') {
      const safeKeys = keys.replace(/'/g, "''")
      const focusPart = windowTitle
        ? `$null = $ws.AppActivate('${String(windowTitle).replace(/'/g, "''")}'); Start-Sleep -Milliseconds 250; `
        : ''
      const ps = `$ws = New-Object -ComObject WScript.Shell; ${focusPart}$ws.SendKeys('${safeKeys}'); Write-Output 'OK'`
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 5000, windowsHide: true })
      const ok = res.status === 0 && (res.stdout || '').includes('OK')
      return { ok, error: ok ? undefined : (res.stderr || 'Failed to send keys') }
    }
    return { ok: false, error: 'SendKeys is currently supported on Windows.' }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

// ---- Compilers & Interpreters (Runtime Detection + Code/File Execution) ----
function probeCommand(cmd, args = ['--version']) {
  try {
    const res = spawnSync(cmd, args, { encoding: 'utf8', timeout: 2500, windowsHide: true, shell: process.platform === 'win32' })
    const out = `${res.stdout || ''}\n${res.stderr || ''}`.trim()
    if (res.status === 0 && out) {
      return { installed: true, version: out.split(/\r?\n/)[0].trim().slice(0, 120) }
    }
  } catch { }
  return { installed: false, version: '' }
}

function detectAllRuntimes() {
  const specs = [
    { id: 'python', name: 'Python', commands: [['python', '--version'], ['python3', '--version'], ['py', '--version']], extensions: ['.py'] },
    { id: 'node', name: 'Node.js', commands: [['node', '--version']], extensions: ['.js', '.mjs', '.cjs'] },
    { id: 'typescript', name: 'TypeScript (tsx)', commands: [['tsx', '--version'], ['npx', 'tsx', '--version']], extensions: ['.ts', '.tsx'] },
    { id: 'gcc', name: 'GCC (C)', commands: [['gcc', '--version']], extensions: ['.c'] },
    { id: 'gpp', name: 'G++ (C++)', commands: [['g++', '--version']], extensions: ['.cpp', '.cc', '.cxx'] },
    { id: 'java', name: 'Java (JDK)', commands: [['javac', '-version']], extensions: ['.java'] },
    { id: 'go', name: 'Go', commands: [['go', 'version']], extensions: ['.go'] },
    { id: 'rust', name: 'Rust (rustc)', commands: [['rustc', '--version']], extensions: ['.rs'] },
    { id: 'dotnet', name: '.NET SDK', commands: [['dotnet', '--version']], extensions: ['.cs'] },
    { id: 'php', name: 'PHP', commands: [['php', '--version']], extensions: ['.php'] },
    { id: 'ruby', name: 'Ruby', commands: [['ruby', '--version']], extensions: ['.rb'] },
    { id: 'powershell', name: 'PowerShell', commands: [['powershell', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']], extensions: ['.ps1'] },
  ]

  return specs.map((spec) => {
    for (const [cmd, ...args] of spec.commands) {
      const p = probeCommand(cmd, args)
      if (p.installed) {
        return { id: spec.id, name: spec.name, command: cmd, version: p.version, installed: true, extensions: spec.extensions }
      }
    }
    return { id: spec.id, name: spec.name, command: spec.commands[0][0], version: '', installed: false, extensions: spec.extensions }
  })
}

function runProcessAsync(cmd, args, cwd, timeoutMs = 30000, extraEnv = {}, stdin = '') {
  return new Promise((resolve) => {
    const t0 = Date.now()
    let stdout = '', stderr = '', finished = false
    const done = (exitCode, extraErr) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      const cap = (s) => (s.length > 16000 ? s.slice(0, 16000) + `\n... [truncated ${s.length - 16000} chars]` : s)
      resolve({
        ok: exitCode === 0 && !extraErr,
        exitCode,
        stdout: cap(stdout.trim()),
        stderr: cap((extraErr ? `${stderr}\n${extraErr}` : stderr).trim()),
        durationMs: Date.now() - t0,
      })
    }
    let child
    try {
      child = spawn(cmd, args, { cwd, windowsHide: true, shell: process.platform === 'win32', env: { ...process.env, ...extraEnv } })
    } catch (err) {
      return done(-1, err.message)
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { }
      done(-1, `Timed out after ${Math.round(timeoutMs / 1000)}s`)
    }, timeoutMs)
    child.stdout.on('data', (d) => { stdout += d.toString() })
    child.stderr.on('data', (d) => { stderr += d.toString() })
    child.on('error', (err) => done(-1, err.message))
    child.on('close', (code) => done(code ?? -1))
    // Feed the provided input and signal EOF. Always closing stdin means a program that
    // reads input with nothing supplied gets EOF immediately instead of hanging until timeout.
    try {
      child.stdin.on('error', () => {}) // ignore EPIPE if the process exits before reading
      child.stdin.end(stdin)
    } catch { }
  })
}

function resolvePythonCmd() {
  for (const cmd of ['python', 'python3', 'py']) {
    if (probeCommand(cmd, ['--version']).installed) return cmd
  }
  return null
}

async function executeSourceFile(fullPath, lang, extraArgs = [], cwd = termCwd, stdin = '') {
  const normLang = (lang || '').toLowerCase().trim()
  const ext = path.extname(fullPath).toLowerCase()
  const kind = normLang || ({
    '.py': 'python', '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
    '.ts': 'typescript', '.tsx': 'typescript', '.c': 'c', '.cpp': 'cpp', '.cc': 'cpp', '.cxx': 'cpp',
    '.go': 'go', '.rs': 'rust', '.java': 'java', '.ps1': 'powershell', '.sh': 'bash', '.php': 'php', '.rb': 'ruby',
  }[ext] || '')

  if (kind === 'python' || kind === 'py') {
    const py = resolvePythonCmd()
    if (!py) return { ok: false, exitCode: -1, stdout: '', stderr: 'Python is not installed or not on PATH.', runtime: 'python', durationMs: 0 }
    return { ...(await runProcessAsync(py, [fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: py }
  }
  if (kind === 'javascript' || kind === 'js' || kind === 'node') {
    if (!probeCommand('node').installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'Node.js is not installed.', runtime: 'node', durationMs: 0 }
    return { ...(await runProcessAsync('node', [fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'node' }
  }
  if (kind === 'typescript' || kind === 'ts') {
    const hasTsx = probeCommand('tsx').installed
    const cmd = hasTsx ? 'tsx' : 'npx'
    const args = hasTsx ? [fullPath, ...extraArgs] : ['tsx', fullPath, ...extraArgs]
    return { ...(await runProcessAsync(cmd, args, cwd, 30000, {}, stdin)), runtime: 'tsx' }
  }
  if (kind === 'c' || kind === 'cpp' || kind === 'c++') {
    const compiler = kind === 'c' ? 'gcc' : 'g++'
    if (!probeCommand(compiler).installed) return { ok: false, exitCode: -1, stdout: '', stderr: `${compiler} compiler is not installed.`, runtime: compiler, durationMs: 0 }
    const outBin = path.join(os.tmpdir(), `vt_bin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${process.platform === 'win32' ? '.exe' : ''}`)
    const comp = await runProcessAsync(compiler, [fullPath, '-o', outBin], cwd)
    if (!comp.ok) return { ...comp, runtime: compiler }
    try {
      const run = await runProcessAsync(outBin, extraArgs, cwd, 30000, {}, stdin)
      return { ...run, runtime: compiler }
    } finally {
      try { fs.unlinkSync(outBin) } catch { }
    }
  }
  if (kind === 'go') {
    if (!probeCommand('go', ['version']).installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'Go is not installed.', runtime: 'go', durationMs: 0 }
    return { ...(await runProcessAsync('go', ['run', fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'go' }
  }
  if (kind === 'rust' || kind === 'rs') {
    if (!probeCommand('rustc').installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'Rust (rustc) is not installed.', runtime: 'rustc', durationMs: 0 }
    const outBin = path.join(os.tmpdir(), `vt_rs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${process.platform === 'win32' ? '.exe' : ''}`)
    const comp = await runProcessAsync('rustc', [fullPath, '-o', outBin], cwd)
    if (!comp.ok) return { ...comp, runtime: 'rustc' }
    try {
      const run = await runProcessAsync(outBin, extraArgs, cwd, 30000, {}, stdin)
      return { ...run, runtime: 'rustc' }
    } finally {
      try { fs.unlinkSync(outBin) } catch { }
    }
  }
  if (kind === 'java') {
    if (!probeCommand('javac', ['-version']).installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'Java JDK (javac) is not installed.', runtime: 'java', durationMs: 0 }
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt_java_'))
    try {
      const comp = await runProcessAsync('javac', ['-d', outDir, fullPath], cwd)
      if (!comp.ok) return { ...comp, runtime: 'javac' }
      const className = path.basename(fullPath, '.java')
      const run = await runProcessAsync('java', ['-cp', outDir, className, ...extraArgs], cwd, 30000, {}, stdin)
      return { ...run, runtime: 'java' }
    } finally {
      try { fs.rmSync(outDir, { recursive: true, force: true }) } catch { }
    }
  }
  if (kind === 'powershell' || kind === 'ps1') {
    return { ...(await runProcessAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'powershell' }
  }
  if (kind === 'bash' || kind === 'sh') {
    return { ...(await runProcessAsync('bash', [fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'bash' }
  }
  if (kind === 'php') {
    if (!probeCommand('php').installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'PHP is not installed.', runtime: 'php', durationMs: 0 }
    return { ...(await runProcessAsync('php', [fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'php' }
  }
  if (kind === 'ruby' || kind === 'rb') {
    if (!probeCommand('ruby').installed) return { ok: false, exitCode: -1, stdout: '', stderr: 'Ruby is not installed.', runtime: 'ruby', durationMs: 0 }
    return { ...(await runProcessAsync('ruby', [fullPath, ...extraArgs], cwd, 30000, {}, stdin)), runtime: 'ruby' }
  }

  return { ok: false, exitCode: -1, stdout: '', stderr: `Unsupported language or file extension: ${kind || ext}`, runtime: 'unknown', durationMs: 0 }
}

ipcMain.handle('runtime:detect', async () => detectAllRuntimes())

ipcMain.handle('runtime:runCode', async (_e, language, code, stdin = '') => {
  const norm = String(language || '').toLowerCase().trim()
  const extMap = {
    python: '.py', py: '.py',
    javascript: '.js', js: '.js', node: '.js',
    typescript: '.ts', ts: '.ts',
    c: '.c', cpp: '.cpp', 'c++': '.cpp',
    go: '.go', rust: '.rs', rs: '.rs',
    java: '.java', powershell: '.ps1', ps1: '.ps1',
    bash: '.sh', sh: '.sh', php: '.php', ruby: '.rb', rb: '.rb',
  }
  const ext = extMap[norm]
  if (!ext) {
    return { ok: false, exitCode: -1, stdout: '', stderr: `Unsupported language: ${language}`, runtime: norm, durationMs: 0 }
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt_run_'))
  const fileName = ext === '.java' ? 'Main.java' : `snippet${ext}`
  const tmpFile = path.join(tmpDir, fileName)
  try {
    fs.writeFileSync(tmpFile, String(code ?? ''), 'utf8')
    return await executeSourceFile(tmpFile, norm, [], termCwd, String(stdin ?? ''))
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { }
  }
})

// ---- Interactive runtime sessions (live stdin/stdout, like a terminal) ----
const RUN_EXT_MAP = {
  python: '.py', py: '.py', javascript: '.js', js: '.js', node: '.js',
  typescript: '.ts', ts: '.ts', c: '.c', cpp: '.cpp', 'c++': '.cpp',
  go: '.go', rust: '.rs', rs: '.rs', java: '.java', powershell: '.ps1', ps1: '.ps1',
  bash: '.sh', sh: '.sh', php: '.php', ruby: '.rb', rb: '.rb',
}
const interactiveProcs = new Map() // id -> child

// Spawn a long-lived piped process for the given source file. Compiled languages compile first.
async function spawnInteractive(fullPath, normLang, cwd) {
  const spawnPipe = (cmd, args) => spawn(cmd, args, { cwd, windowsHide: true, shell: process.platform === 'win32', env: process.env })
  if (normLang === 'python' || normLang === 'py') {
    const py = resolvePythonCmd()
    if (!py) return { error: 'Python is not installed or not on PATH.', runtime: 'python' }
    return { child: spawnPipe(py, ['-u', fullPath]), runtime: py } // -u: unbuffered so input() prompts appear immediately
  }
  if (normLang === 'javascript' || normLang === 'js' || normLang === 'node') {
    if (!probeCommand('node').installed) return { error: 'Node.js is not installed.', runtime: 'node' }
    return { child: spawnPipe('node', [fullPath]), runtime: 'node' }
  }
  if (normLang === 'typescript' || normLang === 'ts') {
    const hasTsx = probeCommand('tsx').installed
    return { child: hasTsx ? spawnPipe('tsx', [fullPath]) : spawnPipe('npx', ['tsx', fullPath]), runtime: 'tsx' }
  }
  if (normLang === 'go') {
    if (!probeCommand('go', ['version']).installed) return { error: 'Go is not installed.', runtime: 'go' }
    return { child: spawnPipe('go', ['run', fullPath]), runtime: 'go' }
  }
  if (normLang === 'c' || normLang === 'cpp' || normLang === 'c++') {
    const compiler = normLang === 'c' ? 'gcc' : 'g++'
    if (!probeCommand(compiler).installed) return { error: `${compiler} is not installed.`, runtime: compiler }
    const outBin = path.join(os.tmpdir(), `vt_bin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${process.platform === 'win32' ? '.exe' : ''}`)
    const comp = await runProcessAsync(compiler, [fullPath, '-o', outBin], cwd)
    if (!comp.ok) return { compileError: comp, runtime: compiler }
    return { child: spawnPipe(outBin, []), runtime: compiler, cleanup: () => { try { fs.unlinkSync(outBin) } catch { } } }
  }
  if (normLang === 'rust' || normLang === 'rs') {
    if (!probeCommand('rustc').installed) return { error: 'Rust (rustc) is not installed.', runtime: 'rustc' }
    const outBin = path.join(os.tmpdir(), `vt_rs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${process.platform === 'win32' ? '.exe' : ''}`)
    const comp = await runProcessAsync('rustc', [fullPath, '-o', outBin], cwd)
    if (!comp.ok) return { compileError: comp, runtime: 'rustc' }
    return { child: spawnPipe(outBin, []), runtime: 'rustc', cleanup: () => { try { fs.unlinkSync(outBin) } catch { } } }
  }
  if (normLang === 'java') {
    if (!probeCommand('javac', ['-version']).installed) return { error: 'Java JDK (javac) is not installed.', runtime: 'java' }
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt_java_'))
    const comp = await runProcessAsync('javac', ['-d', outDir, fullPath], cwd)
    if (!comp.ok) { try { fs.rmSync(outDir, { recursive: true, force: true }) } catch { } ; return { compileError: comp, runtime: 'javac' } }
    const className = path.basename(fullPath, '.java')
    return { child: spawnPipe('java', ['-cp', outDir, className]), runtime: 'java', cleanup: () => { try { fs.rmSync(outDir, { recursive: true, force: true }) } catch { } } }
  }
  if (normLang === 'powershell' || normLang === 'ps1') {
    return { child: spawnPipe('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fullPath]), runtime: 'powershell' }
  }
  if (normLang === 'bash' || normLang === 'sh') return { child: spawnPipe('bash', [fullPath]), runtime: 'bash' }
  if (normLang === 'php') {
    if (!probeCommand('php').installed) return { error: 'PHP is not installed.', runtime: 'php' }
    return { child: spawnPipe('php', [fullPath]), runtime: 'php' }
  }
  if (normLang === 'ruby' || normLang === 'rb') {
    if (!probeCommand('ruby').installed) return { error: 'Ruby is not installed.', runtime: 'ruby' }
    return { child: spawnPipe('ruby', [fullPath]), runtime: 'ruby' }
  }
  return { error: `Unsupported language: ${normLang}`, runtime: normLang }
}

ipcMain.handle('runtime:start', async (e, language, code, clientId) => {
  const norm = String(language || '').toLowerCase().trim()
  const ext = RUN_EXT_MAP[norm]
  if (!ext) return { ok: false, error: `Unsupported language: ${language}`, runtime: norm }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt_run_'))
  const tmpFile = path.join(tmpDir, ext === '.java' ? 'Main.java' : `snippet${ext}`)
  const rmTmp = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { } }
  try {
    fs.writeFileSync(tmpFile, String(code ?? ''), 'utf8')
    const spec = await spawnInteractive(tmpFile, norm, termCwd)
    if (spec.error) { rmTmp(); return { ok: false, error: spec.error, runtime: spec.runtime } }
    if (spec.compileError) { rmTmp(); return { ok: false, error: spec.compileError.stderr || 'Compilation failed', exitCode: spec.compileError.exitCode, runtime: spec.runtime } }

    const child = spec.child
    // Use the id the renderer chose so it can start listening before any output arrives;
    // otherwise a program that finishes instantly emits its output/exit before the renderer
    // records the id, and those events get dropped (console stuck on "running").
    const id = clientId ? String(clientId) : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const t0 = Date.now()
    const send = (channel, payload) => { try { if (!e.sender.isDestroyed()) e.sender.send(channel, payload) } catch { } }
    const hardTimer = setTimeout(() => { try { child.kill() } catch { } }, 10 * 60 * 1000) // cap runaway sessions at 10 min
    const cleanup = () => { clearTimeout(hardTimer); rmTmp(); try { spec.cleanup && spec.cleanup() } catch { } ; interactiveProcs.delete(id) }

    child.stdout.on('data', (d) => send('runtime:data', { id, stream: 'stdout', chunk: d.toString() }))
    child.stderr.on('data', (d) => send('runtime:data', { id, stream: 'stderr', chunk: d.toString() }))
    if (child.stdin) child.stdin.on('error', () => { }) // ignore EPIPE if the process already exited
    child.on('error', (err) => { send('runtime:exit', { id, exitCode: -1, error: err.message, durationMs: Date.now() - t0, runtime: spec.runtime }); cleanup() })
    child.on('close', (codeNum) => { send('runtime:exit', { id, exitCode: codeNum == null ? -1 : codeNum, durationMs: Date.now() - t0, runtime: spec.runtime }); cleanup() })

    interactiveProcs.set(id, child)
    return { ok: true, id, runtime: spec.runtime }
  } catch (err) {
    rmTmp()
    return { ok: false, error: err.message, runtime: norm }
  }
})

ipcMain.handle('runtime:input', (_e, id, data) => {
  const child = interactiveProcs.get(id)
  if (!child) return { ok: false, error: 'Session is not running.' }
  try { child.stdin.write(String(data ?? '')); return { ok: true } } catch (err) { return { ok: false, error: err.message } }
})

ipcMain.handle('runtime:stop', (_e, id) => {
  const child = interactiveProcs.get(id)
  if (!child) return { ok: false }
  try { child.kill() } catch { }
  return { ok: true }
})

ipcMain.handle('runtime:runFile', async (_e, filePath, args) => {
  const fullPath = resolveFilePath(filePath)
  if (!fs.existsSync(fullPath)) {
    return { ok: false, exitCode: -1, stdout: '', stderr: `File not found: ${fullPath}`, runtime: 'unknown', durationMs: 0, path: fullPath }
  }
  const argList = Array.isArray(args) ? args.map(String) : (typeof args === 'string' && args.trim() ? args.trim().split(/\s+/) : [])
  const result = await executeSourceFile(fullPath, '', argList, termCwd)
  return { ...result, path: fullPath }
})

// ---- Offline Models & Ollama Integration ----
const OFFLINE_MODELS_DIR = path.resolve(__dirname, '..', 'offline_model')
if (!fs.existsSync(OFFLINE_MODELS_DIR)) {
  try { fs.mkdirSync(OFFLINE_MODELS_DIR, { recursive: true }) } catch { }
}

function findOllamaBinary() {
  const localOffline = path.join(OFFLINE_MODELS_DIR, 'ollama', 'ollama.exe')
  if (fs.existsSync(localOffline)) return localOffline
  const custom = process.env.OLLAMA_PATH
  if (custom && fs.existsSync(custom)) return custom
  const localApp = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe')
  if (fs.existsSync(localApp)) return localApp
  const progFiles = 'C:\\Program Files\\Ollama\\ollama.exe'
  if (fs.existsSync(progFiles)) return progFiles
  const onPath = probeCommand('ollama')
  if (onPath.installed && onPath.path) return onPath.path
  return null
}

function pingOllamaEndpoint(endpoint = 'http://127.0.0.1:11434/api/tags') {
  return new Promise((resolve) => {
    try {
      const u = new URL(endpoint)
      const req = http.request({
        hostname: u.hostname,
        port: u.port || 11434,
        path: u.pathname,
        method: 'GET',
        timeout: 1500,
      }, (res) => {
        let raw = ''
        res.on('data', (d) => { raw += d })
        res.on('end', () => {
          try {
            const json = JSON.parse(raw)
            resolve({ ok: res.statusCode === 200, data: json })
          } catch {
            resolve({ ok: res.statusCode === 200, data: raw })
          }
        })
      })
      req.on('error', () => resolve({ ok: false, error: 'connection refused' }))
      req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'timeout' }) })
      req.end()
    } catch (e) {
      resolve({ ok: false, error: String(e) })
    }
  })
}

ipcMain.handle('ollama:status', async () => {
  const binary = findOllamaBinary()
  const ping = await pingOllamaEndpoint('http://127.0.0.1:11434/api/tags')
  const running = Boolean(ping.ok)

  let localFiles = []
  try {
    if (fs.existsSync(OFFLINE_MODELS_DIR)) {
      localFiles = fs.readdirSync(OFFLINE_MODELS_DIR)
    }
  } catch { }

  const installedModels = (ping.data && Array.isArray(ping.data.models)) ? ping.data.models.map((m) => m.name || m.model || '') : []

  return {
    installed: Boolean(binary),
    binaryPath: binary,
    running,
    offlineDir: OFFLINE_MODELS_DIR,
    installedModels,
    offlineFiles: localFiles,
  }
})

let ollamaServiceProcess = null
let ollamaStarting = null // shared promise so parallel callers (chat + OCR) never launch two servers

const OLLAMA_TAGS_URL = 'http://127.0.0.1:11434/api/tags'

/** True when an ollama process exists, even if it isn't answering yet (still starting up). */
function isOllamaProcessRunning() {
  try {
    const res = process.platform === 'win32'
      ? spawnSync('tasklist', ['/FI', 'IMAGENAME eq ollama.exe', '/NH'], { encoding: 'utf8', timeout: 3000, windowsHide: true })
      : spawnSync('pgrep', ['-x', 'ollama'], { encoding: 'utf8', timeout: 3000 })
    return /ollama/i.test(res.stdout || '')
  } catch {
    return false
  }
}

/** Poll the API until it answers, the launched process dies, or the timeout passes. */
async function waitForOllama(timeoutMs, child) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if ((await pingOllamaEndpoint(OLLAMA_TAGS_URL)).ok) return { ok: true }
    if (child && child.exitCode !== null) return { ok: false, exitCode: child.exitCode }
    await new Promise((r) => setTimeout(r, 500))
  }
  return { ok: false, timedOut: true }
}

async function startOllamaOnce() {
  // 1. Already answering: never launch a second copy.
  if ((await pingOllamaEndpoint(OLLAMA_TAGS_URL)).ok) {
    return { ok: true, alreadyRunning: true, message: 'Ollama service is already running on http://127.0.0.1:11434' }
  }

  // 2. A process exists but isn't answering yet (still loading): wait for it instead of launching another,
  //    which would only fail with "address already in use".
  if (isOllamaProcessRunning()) {
    const waited = await waitForOllama(20000)
    if (waited.ok) return { ok: true, alreadyRunning: true, message: 'Ollama finished starting.' }
    return { ok: false, error: 'Ollama is running but not answering on 127.0.0.1:11434. Close it in Task Manager (ollama.exe) and try again.' }
  }

  // 3. Not running: launch the bundled/installed binary with the offline_model storage.
  const binary = findOllamaBinary()
  if (!binary) {
    return { ok: false, error: 'Ollama is not installed. Run offline_model/setup_offline.ps1 or install Ollama from ollama.com.' }
  }

  let launchError = null
  try {
    ollamaServiceProcess = spawn(binary, ['serve'], {
      env: { ...process.env, OLLAMA_MODELS: OFFLINE_MODELS_DIR, OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_ORIGINS: '*' },
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    })
    // Async launch failures (missing file, no permission) arrive here, not as a throw.
    ollamaServiceProcess.on('error', (err) => { launchError = err })
    ollamaServiceProcess.unref()
  } catch (err) {
    return { ok: false, error: `Could not launch Ollama (${binary}): ${err instanceof Error ? err.message : String(err)}` }
  }

  // Cold start (first run, slow disk) can take well over 6s; callers send a request right after this.
  const waited = await waitForOllama(20000, ollamaServiceProcess)
  if (waited.ok) return { ok: true, message: 'Ollama started successfully with offline_model storage.' }
  if (launchError) return { ok: false, error: `Could not launch Ollama (${binary}): ${launchError.message}` }
  if (waited.exitCode !== undefined) {
    // Port taken by another program is the usual cause of an immediate exit.
    return { ok: false, error: `Ollama exited right after starting (code ${waited.exitCode}). Another program may be using port 11434.` }
  }
  return { ok: false, error: 'Ollama was launched but did not answer within 20 seconds.' }
}

function ensureOllamaStarted() {
  if (!ollamaStarting) {
    ollamaStarting = startOllamaOnce()
      .catch((err) => ({ ok: false, error: err instanceof Error ? err.message : String(err) }))
      .finally(() => { ollamaStarting = null })
  }
  return ollamaStarting
}

ipcMain.handle('ollama:start', async () => ensureOllamaStarted())

ipcMain.handle('ollama:pull', async (_e, modelName = 'iamherebefore/anything-1:3b') => {
  const binary = findOllamaBinary()
  if (!binary) {
    return { ok: false, error: 'Ollama binary not found.' }
  }
  const extraEnv = {
    OLLAMA_MODELS: OFFLINE_MODELS_DIR,
    OLLAMA_HOST: '127.0.0.1:11434',
  }
  try {
    const res = await runProcessAsync(binary, ['pull', modelName], termCwd, 300000, extraEnv)
    return { ...res, model: modelName, offlineDir: OFFLINE_MODELS_DIR }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})

ipcMain.handle('ollama:list', async () => {
  const ping = await pingOllamaEndpoint('http://127.0.0.1:11434/api/tags')
  if (ping.ok && ping.data && Array.isArray(ping.data.models)) {
    return ping.data.models.map((m) => m.name || m.model || '')
  }
  return []
})

app.whenReady().then(() => {
  ensureOllamaStarted().catch(() => {})
  createMainWindow()
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (!mainWin) createMainWindow() })
