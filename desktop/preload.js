// Exposes a small, allow-listed agent-browser API to the VoidTrace renderer.
// Only these methods are reachable from the web UI; nothing else from Node/Electron leaks in.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('voidAgent', {
  isDesktop: true,
  open: () => ipcRenderer.invoke('agent:open'),
  close: () => ipcRenderer.invoke('agent:close'),
  navigate: (url) => ipcRenderer.invoke('agent:navigate', url),
  observe: () => ipcRenderer.invoke('agent:observe'),
  click: (index) => ipcRenderer.invoke('agent:click', index),
  type: (index, text) => ipcRenderer.invoke('agent:type', index, text),
  pressEnter: () => ipcRenderer.invoke('agent:key', 'Enter'),
  scroll: (direction) => ipcRenderer.invoke('agent:scroll', direction),
  back: () => ipcRenderer.invoke('agent:back'),
})

// Terminal: run() only ever fires from an explicit user click in the UI.
contextBridge.exposeInMainWorld('voidTerminal', {
  isDesktop: true,
  cwd: () => ipcRenderer.invoke('terminal:cwd'),
  run: (command) => ipcRenderer.invoke('terminal:run', command),
  onData: (cb) => {
    const handler = (_e, data) => cb(data)
    ipcRenderer.on('terminal:data', handler)
    return () => ipcRenderer.removeListener('terminal:data', handler)
  },
})

contextBridge.exposeInMainWorld('voidPdf', {
  preview: (options) => ipcRenderer.invoke('pdf:preview', options),
  save: (title, options) => ipcRenderer.invoke('pdf:save', title, options),
})

// File System: safe file operations for agent mode with path normalization.
contextBridge.exposeInMainWorld('voidFiles', {
  isDesktop: true,
  read: (filePath) => ipcRenderer.invoke('file:read', filePath),
  write: (filePath, content) => ipcRenderer.invoke('file:write', filePath, content),
  edit: (filePath, target, replacement) => ipcRenderer.invoke('file:edit', filePath, target, replacement),
  list: (dirPath) => ipcRenderer.invoke('file:list', dirPath),
  exists: (filePath) => ipcRenderer.invoke('file:exists', filePath),
  cd: (dirPath) => ipcRenderer.invoke('file:cd', dirPath),
  mkdir: (dirPath) => ipcRenderer.invoke('file:mkdir', dirPath),
  saveAs: (defaultName, content, extension) => ipcRenderer.invoke('file:saveAs', defaultName, content, extension),
  pickDir: () => ipcRenderer.invoke('file:pickDir'),
  scanDir: (dirPath) => ipcRenderer.invoke('file:scanDir', dirPath),
})

// System Apps: detect, pick, launch, and interact with user-approved system software.
contextBridge.exposeInMainWorld('voidApps', {
  isDesktop: true,
  detect: () => ipcRenderer.invoke('apps:detect'),
  pick: () => ipcRenderer.invoke('apps:pick'),
  launch: (execPath, args) => ipcRenderer.invoke('apps:launch', execPath, args),
  listRunning: () => ipcRenderer.invoke('apps:listRunning'),
  focus: (windowTitle) => ipcRenderer.invoke('apps:focus', windowTitle),
  sendKeys: (keys, windowTitle) => ipcRenderer.invoke('apps:sendKeys', keys, windowTitle),
})

// Compilers & Interpreters: detect installed runtimes (Python, Node, C/C++, Java, Go, Rust, etc.) and run code/files.
contextBridge.exposeInMainWorld('voidRuntimes', {
  isDesktop: true,
  detect: () => ipcRenderer.invoke('runtime:detect'),
  runCode: (language, code, stdin) => ipcRenderer.invoke('runtime:runCode', language, code, stdin),
  runFile: (filePath, args) => ipcRenderer.invoke('runtime:runFile', filePath, args),
  // Interactive session: start a live process, feed it stdin, stream its output, stop it.
  start: (language, code, id) => ipcRenderer.invoke('runtime:start', language, code, id),
  sendInput: (id, data) => ipcRenderer.invoke('runtime:input', id, data),
  stop: (id) => ipcRenderer.invoke('runtime:stop', id),
  onData: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('runtime:data', h); return () => ipcRenderer.removeListener('runtime:data', h) },
  onExit: (cb) => { const h = (_e, p) => cb(p); ipcRenderer.on('runtime:exit', h); return () => ipcRenderer.removeListener('runtime:exit', h) },
})

// Offline Models & Ollama: manage local Ollama service, offline_model storage, pull models, and run offline inferences.
contextBridge.exposeInMainWorld('voidOllama', {
  isDesktop: true,
  status: () => ipcRenderer.invoke('ollama:status'),
  start: () => ipcRenderer.invoke('ollama:start'),
  pull: (modelName) => ipcRenderer.invoke('ollama:pull', modelName),
  listModels: () => ipcRenderer.invoke('ollama:list'),
})
