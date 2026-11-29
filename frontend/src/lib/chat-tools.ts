/**
 * Electron desktop tool-use bridge for the main chatbot.
 * Enables the chat assistant to run terminal commands (window.voidTerminal)
 * and control the Electron agent browser (window.voidAgent) directly inside chat.
 */
import { getBridge, type PageObservation, type VoidAgentBridge } from './agent'

export interface VoidTerminalBridge {
  isDesktop: true
  cwd(): Promise<string>
  run(command: string): Promise<{ code: number; cwd: string; output?: string }>
  onData(cb: (data: string) => void): () => void
}

export interface VoidFilesBridge {
  isDesktop: true
  read(filePath: string): Promise<{ ok: boolean; path?: string; content?: string; error?: string }>
  write(filePath: string, content: string): Promise<{ ok: boolean; path?: string; bytes?: number; created?: boolean; createdDir?: string; error?: string }>
  edit(filePath: string, target: string, replacement: string): Promise<{ ok: boolean; path?: string; error?: string }>
  list(dirPath?: string): Promise<{ ok: boolean; dir?: string; items?: Array<{ name: string; isDirectory: boolean; size: number }>; error?: string }>
  exists(filePath: string): Promise<{ exists: boolean; path?: string }>
  cd(dirPath: string): Promise<{ ok: boolean; from?: string; cwd: string; error?: string }>
  mkdir(dirPath: string): Promise<{ ok: boolean; path?: string; created?: boolean; error?: string }>
  pickDir(): Promise<{ ok: boolean; canceled?: boolean; dir?: string; files?: string[]; totalCount?: number; truncated?: boolean; error?: string }>
  scanDir(dirPath?: string): Promise<{ ok: boolean; dir?: string; files?: string[]; totalCount?: number; truncated?: boolean; error?: string }>
  saveAs(defaultName: string, content: string, extension: string): Promise<{ ok: boolean; path?: string; error?: string }>
}

/** File extension (no dot) for a code block's language label. Falls back to the label or "txt". */
export function extensionForLanguage(language: string): string {
  const map: Record<string, string> = {
    python: 'py', py: 'py', javascript: 'js', js: 'js', node: 'js',
    typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx',
    c: 'c', 'c++': 'cpp', cpp: 'cpp', go: 'go', rust: 'rs', rs: 'rs', java: 'java',
    powershell: 'ps1', ps1: 'ps1', bash: 'sh', sh: 'sh', shell: 'sh',
    php: 'php', ruby: 'rb', rb: 'rb', html: 'html', css: 'css', json: 'json',
    yaml: 'yaml', yml: 'yml', sql: 'sql', markdown: 'md', md: 'md', text: 'txt',
  }
  const key = (language || '').toLowerCase().trim()
  return map[key] || (/^[a-z0-9]{1,8}$/.test(key) ? key : 'txt')
}

export interface DetectedApp {
  id: string
  name: string
  path: string
  category?: string
}

export interface VoidAppsBridge {
  isDesktop: true
  detect(): Promise<DetectedApp[]>
  pick(): Promise<{ ok: boolean; path?: string; name?: string }>
  launch(execPath: string, args?: string | string[]): Promise<{ ok: boolean; pid?: number; error?: string }>
  listRunning(): Promise<{ ok: boolean; windows: Array<{ process: string; title: string }>; error?: string }>
  focus(windowTitle: string): Promise<{ ok: boolean; error?: string }>
  sendKeys(keys: string, windowTitle?: string): Promise<{ ok: boolean; error?: string }>
}

export interface DetectedRuntime {
  id: string
  name: string
  command: string
  version: string
  installed: boolean
  extensions: string[]
}

export interface RuntimeExecResult {
  ok: boolean
  exitCode: number
  stdout: string
  stderr: string
  runtime: string
  durationMs: number
  path?: string
}

export interface InteractiveStart { ok: boolean; id?: string; runtime?: string; exitCode?: number; error?: string }
export interface InteractiveData { id: string; stream: 'stdout' | 'stderr'; chunk: string }
export interface InteractiveExit { id: string; exitCode: number; runtime: string; durationMs: number; error?: string }

export interface VoidRuntimesBridge {
  isDesktop: true
  detect(): Promise<DetectedRuntime[]>
  runCode(language: string, code: string): Promise<RuntimeExecResult>
  runFile(filePath: string, args?: string | string[]): Promise<RuntimeExecResult>
  // Interactive live session (optional: present only in newer desktop builds).
  // The renderer supplies `id` and starts listening before output can arrive.
  start?(language: string, code: string, id: string): Promise<InteractiveStart>
  sendInput?(id: string, data: string): Promise<{ ok: boolean; error?: string }>
  stop?(id: string): Promise<{ ok: boolean }>
  onData?(cb: (p: InteractiveData) => void): () => void
  onExit?(cb: (p: InteractiveExit) => void): () => void
}

export interface VoidOllamaBridge {
  isDesktop: true
  status(): Promise<{
    installed: boolean
    binaryPath: string | null
    running: boolean
    offlineDir: string
    installedModels: string[]
    offlineFiles: string[]
  }>
  start(): Promise<{ ok: boolean; message?: string; error?: string }>
  pull(modelName?: string): Promise<{ ok: boolean; stdout?: string; stderr?: string; model?: string; offlineDir?: string; error?: string }>
  listModels(): Promise<string[]>
}

export const getTerminalBridge = (): VoidTerminalBridge | null =>
  (typeof window !== 'undefined' &&
    (window as unknown as { voidTerminal?: VoidTerminalBridge }).voidTerminal) ||
  null

export const getFilesBridge = (): VoidFilesBridge | null =>
  (typeof window !== 'undefined' &&
    (window as unknown as { voidFiles?: VoidFilesBridge }).voidFiles) ||
  null

export const getAppsBridge = (): VoidAppsBridge | null =>
  (typeof window !== 'undefined' &&
    (window as unknown as { voidApps?: VoidAppsBridge }).voidApps) ||
  null

export const getRuntimesBridge = (): VoidRuntimesBridge | null =>
  (typeof window !== 'undefined' &&
    (window as unknown as { voidRuntimes?: VoidRuntimesBridge }).voidRuntimes) ||
  null

export const getOllamaBridge = (): VoidOllamaBridge | null =>
  (typeof window !== 'undefined' &&
    (window as unknown as { voidOllama?: VoidOllamaBridge }).voidOllama) ||
  null

export function getDesktopCapabilities() {
  const hasBrowser = !!getBridge()
  const hasTerminal = !!getTerminalBridge()
  const hasFiles = !!getFilesBridge()
  const hasApps = !!getAppsBridge()
  const hasRuntimes = !!getRuntimesBridge()
  const hasOllama = !!getOllamaBridge()
  return {
    hasTerminal,
    hasBrowser,
    hasFiles,
    hasApps,
    hasRuntimes,
    hasOllama,
    isDesktop: hasTerminal || hasBrowser || hasFiles || hasApps || hasRuntimes || hasOllama,
  }
}

export type DesktopToolName =
  | 'terminal_run'
  | 'terminal_cwd'
  | 'browser_open'
  | 'browser_close'
  | 'browser_navigate'
  | 'browser_observe'
  | 'browser_click'
  | 'browser_type'
  | 'browser_press_enter'
  | 'browser_scroll'
  | 'browser_back'
  | 'file_read'
  | 'file_write'
  | 'file_edit'
  | 'file_list'
  | 'change_dir'
  | 'make_dir'
  | 'app_list'
  | 'app_open'
  | 'app_windows'
  | 'app_focus'
  | 'app_send_keys'
  | 'runtime_check'
  | 'code_run'
  | 'file_run'

const TERMINAL_TOOL_LIST: DesktopToolName[] = ['terminal_run', 'terminal_cwd']
const BROWSER_TOOL_LIST: DesktopToolName[] = [
  'browser_open',
  'browser_close',
  'browser_navigate',
  'browser_observe',
  'browser_click',
  'browser_type',
  'browser_press_enter',
  'browser_scroll',
  'browser_back',
]
const FILE_TOOL_LIST: DesktopToolName[] = ['file_read', 'file_write', 'file_edit', 'file_list', 'change_dir', 'make_dir']
const APP_TOOL_LIST: DesktopToolName[] = ['app_list', 'app_open', 'app_windows', 'app_focus', 'app_send_keys']
const RUNTIME_TOOL_LIST: DesktopToolName[] = ['runtime_check', 'code_run', 'file_run']

const TERMINAL_TOOLS = new Set<DesktopToolName>(TERMINAL_TOOL_LIST)
const BROWSER_TOOLS = new Set<DesktopToolName>(BROWSER_TOOL_LIST)
const FILE_TOOLS = new Set<DesktopToolName>(FILE_TOOL_LIST)
const APP_TOOLS = new Set<DesktopToolName>(APP_TOOL_LIST)
const RUNTIME_TOOLS = new Set<DesktopToolName>(RUNTIME_TOOL_LIST)
const ALL_TOOLS = new Set<DesktopToolName>([
  ...TERMINAL_TOOL_LIST,
  ...BROWSER_TOOL_LIST,
  ...FILE_TOOL_LIST,
  ...APP_TOOL_LIST,
  ...RUNTIME_TOOL_LIST,
])

export interface ParsedToolCall {
  tool: DesktopToolName
  input: Record<string, unknown>
}

export interface AllowedAppRef {
  id: string
  name: string
  path: string
  args?: string
  enabled: boolean
}

export interface DesktopToolOptions {
  terminal: boolean
  browser: boolean
  files: boolean
  apps?: boolean
  runtimes?: boolean
  allowedApps?: AllowedAppRef[]
  cwd?: string
  workspaceFiles?: string[]
  workspaceTruncated?: boolean
  agentMode?: boolean
}

/**
 * Builds the system prompt instructions describing available Electron desktop tools.
 */
export function buildDesktopToolsPrompt(opts: DesktopToolOptions): string {
  if (!opts.terminal && !opts.browser && !opts.files && !opts.apps && !opts.runtimes) return ''

  const platform =
    typeof navigator !== 'undefined' && /win/i.test(navigator.platform)
      ? 'Windows PowerShell'
      : 'POSIX bash'

  const sections: string[] = []

  if (opts.cwd && opts.workspaceFiles && opts.workspaceFiles.length > 0) {
    const shown = opts.workspaceFiles.slice(0, 150)
    const extra = opts.workspaceFiles.length > 150 || opts.workspaceTruncated ? '\n- ... (more files available via file_list)' : ''
    sections.push(
      `### Selected Workspace Folder (${opts.cwd})\n` +
        `The user has directly linked this folder to the chat. All relative paths in file and terminal tools resolve inside this folder—no need to cd first.\n` +
        `Files in this folder:\n` +
        shown.map((f) => `- ${f}`).join('\n') +
        extra
    )
  }

  if (opts.files) {
    sections.push(
      `### File Tools (${opts.cwd ? `current directory: ${opts.cwd}` : 'local file system'})\n` +
      `- Read a file:\n` +
      `  <tool_call>{"tool":"file_read","path":"relative/or/absolute/path"}</tool_call>\n` +
      `- Create or write a file (creates parent directories automatically):\n` +
      `  <tool_call>{"tool":"file_write","path":"path/to/file.ext","content":"file content here"}</tool_call>\n` +
      `- Edit/replace text in an existing file:\n` +
      `  <tool_call>{"tool":"file_edit","path":"path/to/file.ext","target":"exact text to find","replacement":"replacement text"}</tool_call>\n` +
      `- List files in a directory:\n` +
      `  <tool_call>{"tool":"file_list","path":"."}</tool_call>\n` +
      `- Change the working directory (relative paths and terminal commands then run from there):\n` +
      `  <tool_call>{"tool":"change_dir","path":"D:\\\\Projects\\\\app"}</tool_call>\n` +
      `- Create a folder (parents are created too):\n` +
      `  <tool_call>{"tool":"make_dir","path":"src/components"}</tool_call>`
    )
  }

  if (opts.terminal) {
    sections.push(
      `### Terminal Tools (${platform}${opts.cwd ? `, current directory: ${opts.cwd}` : ''})\n` +
      `- Run a shell command:\n` +
      `  <tool_call>{"tool":"terminal_run","command":"<command>"}</tool_call>\n` +
      `- Check current working directory:\n` +
      `  <tool_call>{"tool":"terminal_cwd"}</tool_call>`
    )
  }

  if (opts.browser) {
    sections.push(
      `### Browser Tools (controls a real visible Electron browser window)\n` +
      `- Open / show browser window:\n` +
      `  <tool_call>{"tool":"browser_open"}</tool_call>\n` +
      `- Navigate to a URL (e.g. https://www.youtube.com):\n` +
      `  <tool_call>{"tool":"browser_navigate","url":"https://example.com"}</tool_call>\n` +
      `- Observe current page (URL, title, visible text, and indexed elements):\n` +
      `  <tool_call>{"tool":"browser_observe"}</tool_call>\n` +
      `- Click an element by its [index] from the latest observation:\n` +
      `  <tool_call>{"tool":"browser_click","index":3}</tool_call>\n` +
      `- Type text into an input/textarea by its [index]:\n` +
      `  <tool_call>{"tool":"browser_type","index":3,"text":"search query"}</tool_call>\n` +
      `- Press Enter (e.g. to submit a search):\n` +
      `  <tool_call>{"tool":"browser_press_enter"}</tool_call>\n` +
      `- Scroll page ("down" or "up"):\n` +
      `  <tool_call>{"tool":"browser_scroll","direction":"down"}</tool_call>\n` +
      `- Go back to previous page:\n` +
      `  <tool_call>{"tool":"browser_back"}</tool_call>\n` +
      `- Close browser window:\n` +
      `  <tool_call>{"tool":"browser_close"}</tool_call>`
    )
  }

  if (opts.apps) {
    const enabledApps = (opts.allowedApps || []).filter((a) => a.enabled)
    const appListing = enabledApps.length > 0
      ? enabledApps.map((a) => `  - ${a.name} (id: "${a.id}")`).join('\n')
      : '  (No apps enabled yet — tell the user to enable apps in Settings → Apps)'
    sections.push(
      `### System Apps Tools (user-approved desktop software)\n` +
      `Allowed apps:\n${appListing}\n` +
      `- List currently allowed apps:\n` +
      `  <tool_call>{"tool":"app_list"}</tool_call>\n` +
      `- Open an allowed app (by name or id, with optional args/file path):\n` +
      `  <tool_call>{"tool":"app_open","app":"Visual Studio Code","args":"."}</tool_call>\n` +
      `- List currently open desktop windows:\n` +
      `  <tool_call>{"tool":"app_windows"}</tool_call>\n` +
      `- Focus an open window by its title:\n` +
      `  <tool_call>{"tool":"app_focus","title":"Notepad"}</tool_call>\n` +
      `- Send keystrokes/shortcuts to a window (e.g. text, "{ENTER}", "^s" for Ctrl+S):\n` +
      `  <tool_call>{"tool":"app_send_keys","title":"Notepad","keys":"Hello world{ENTER}"}</tool_call>`
    )
  }

  if (opts.runtimes) {
    sections.push(
      `### Compiler & Interpreter Tools (check installed runtimes & execute code/files)\n` +
      `- Check installed compilers & interpreters (Python, Node.js, TypeScript, GCC, G++, Java, Go, Rust, etc.):\n` +
      `  <tool_call>{"tool":"runtime_check"}</tool_call>\n` +
      `- Run inline code directly using an installed interpreter/compiler (python, javascript, typescript, c, cpp, go, rust, java, powershell, bash, php, ruby):\n` +
      `  <tool_call>{"tool":"code_run","language":"python","code":"print(2 + 2)"}</tool_call>\n` +
      `- Run an existing source file (auto-detects compiler/interpreter by extension and runs it in the session directory):\n` +
      `  <tool_call>{"tool":"file_run","path":"script.py","args":""}</tool_call>`
    )
  }

  const agentPreamble = opts.agentMode
    ? `## AGENT MODE ACTIVE\n` +
    `You are operating in Autonomous Agent Mode in the VoidTrace Electron Desktop App.\n` +
    `- You have direct capabilities to inspect files, read files, create files, edit code, run terminal commands, and control the live browser to accomplish tasks end-to-end.\n` +
    `- When asked to do a task like searching YouTube, creating code/files, or checking a project, break it down and invoke the tools step-by-step.\n` +
    `- NOTE: Reading files, writing/editing files, creating folders, and running shell commands will show an approval button in chat for the user to confirm before executing.\n\n`
    : ''

  const sessionDirNote = opts.cwd
    ? `### Active Session Working Directory\n` +
    `Current directory: ${opts.cwd}\n` +
    `This directory persists for the ENTIRE chat session across all follow-up prompts. You are ALREADY inside "${opts.cwd}" — do NOT call change_dir or cd into it again unless the user explicitly asks to switch to a different folder. Use relative paths directly.\n\n`
    : ''

  return (
    `\n\n<desktop_tools>\n` +
    agentPreamble +
    `You are running inside the VoidTrace Electron desktop app and have direct access to the enabled local tools below.\n\n` +
    sessionDirNote +
    sections.join('\n\n') +
    `\n\n### Tool Use Rules\n` +
    `1. Only emit <tool_call> tags when the user's request actually needs the terminal, filesystem, or browser. For normal conversation, answer directly without <tool_call>.\n` +
    `2. Each <tool_call> must contain strictly valid JSON with a "tool" field and its parameters.\n` +
    `3. After emitting <tool_call>...</tool_call>, STOP your reply. The app runs the tool and sends you the real <tool_result>. NEVER write <tool_result> yourself and never guess file contents or directory listings: anything you invent is discarded.\n` +
    `4. Work step by step: one tool call per reply, read the real result, then decide the next step. Before editing a file, read it first. Only call change_dir if you need to move to a DIFFERENT directory than the active session directory above.\n` +
    `5. When finished, reply to the user clearly without any <tool_call> tags, summarizing only what the tool results actually show.\n` +
    `</desktop_tools>\n`
  )
}

/**
 * Extracts valid <tool_call>{...}</tool_call> invocations from a model response.
 */
export function parseToolCalls(text: string): ParsedToolCall[] {
  const calls: ParsedToolCall[] = []
  // Some models write <tool_code> instead of <tool_call>; accept both.
  const regex = /<tool_(?:call|code)>\s*([\s\S]*?)\s*<\/tool_(?:call|code)>/gi
  let match: RegExpExecArray | null

  while ((match = regex.exec(cutAtFabricatedResult(text))) !== null) {
    let raw = match[1].trim()
    // Strip optional markdown code fences inside the tag
    raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') continue
      const toolName = String(parsed.tool || parsed.name || '').trim() as DesktopToolName
      if (!ALL_TOOLS.has(toolName)) continue
      const { tool: _t, name: _n, ...rest } = parsed
      calls.push({ tool: toolName, input: rest })
    } catch {
      // Ignore malformed JSON blocks
    }
  }

  return calls
}

/**
 * A model that writes its own <tool_result> is inventing output. Everything from that
 * point on is fiction, so drop it: only calls before it run, and only real results follow.
 */
export function cutAtFabricatedResult(text: string): string {
  const i = text.search(/<tool_result\b/i)
  return i < 0 ? text : text.slice(0, i)
}

export type DiffRow = { type: 'add' | 'del' | 'same'; text: string }

/** Line-level diff (LCS) so the UI can show an edit as IDE-style red/green rows. */
export function lineDiff(before: string, after: string): DiffRow[] {
  const a = before.length ? before.split('\n') : []
  const b = after.length ? after.split('\n') : []
  const n = a.length
  const m = b.length
  // lcs[i][j] = length of the longest common subsequence of a[i..] and b[j..].
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const rows: DiffRow[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) { rows.push({ type: 'same', text: a[i] }); i++; j++ }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { rows.push({ type: 'del', text: a[i] }); i++ }
    else { rows.push({ type: 'add', text: b[j] }); j++ }
  }
  while (i < n) { rows.push({ type: 'del', text: a[i] }); i++ }
  while (j < m) { rows.push({ type: 'add', text: b[j] }); j++ }
  return rows
}

/**
 * Removes tool-call blocks (and any invented results) from assistant text for clean display.
 */
export function stripToolCalls(text: string): string {
  return cutAtFabricatedResult(text).replace(/<tool_(?:call|code)>[\s\S]*?<\/tool_(?:call|code)>/gi, '').trim()
}

function formatObservation(obs: PageObservation, ok?: boolean): string {
  const prefix = ok === false ? '[Warning: element index not found]\n' : ''
  const elements = obs.elements?.length ? obs.elements.join('\n') : '(no interactive elements)'
  const text = (obs.text || '').slice(0, 3000)
  return `${prefix}URL: ${obs.url}\nTITLE: ${obs.title}\n\nVISIBLE TEXT:\n${text}\n\nELEMENTS:\n${elements}`
}

/**
 * Executes a single desktop tool via Electron IPC bridges.
 */
export async function executeDesktopTool(
  call: ParsedToolCall,
  enabled: { terminal: boolean; browser: boolean; files?: boolean; apps?: boolean; runtimes?: boolean; allowedApps?: AllowedAppRef[] },
): Promise<{ ok: boolean; output: string }> {
  const { tool, input } = call

  if (FILE_TOOLS.has(tool)) {
    if (enabled.files === false) {
      return { ok: false, output: 'File system access is currently disabled by the user.' }
    }
    const files = getFilesBridge()
    if (!files) {
      return { ok: false, output: 'File system bridge is only available in the Electron desktop app.' }
    }
    try {
      if (tool === 'file_read') {
        const filePath = String(input.path || '').trim()
        if (!filePath) return { ok: false, output: 'Missing "path" parameter.' }
        const res = await files.read(filePath)
        return { ok: res.ok, output: res.ok ? (res.content ?? '') : `Error reading file: ${res.error}` }
      }
      if (tool === 'file_write') {
        const filePath = String(input.path || '').trim()
        if (!filePath) return { ok: false, output: 'Missing "path" parameter.' }
        const content = typeof input.content === 'string' ? input.content : String(input.content ?? '')
        const res = await files.write(filePath, content)
        if (!res.ok) return { ok: false, output: `Error writing file: ${res.error}` }
        const dirNote = res.createdDir ? `Created folder ${res.createdDir}\n` : ''
        return { ok: true, output: `${dirNote}${res.created ? 'Created' : 'Updated'} file ${res.path} (${res.bytes} bytes)` }
      }
      if (tool === 'file_edit') {
        const filePath = String(input.path || '').trim()
        if (!filePath) return { ok: false, output: 'Missing "path" parameter.' }
        const target = String(input.target ?? '')
        const replacement = String(input.replacement ?? '')
        const res = await files.edit(filePath, target, replacement)
        return { ok: res.ok, output: res.ok ? `Successfully edited ${res.path}` : `Error editing file: ${res.error}` }
      }
      if (tool === 'file_list') {
        const dirPath = String(input.path || '.').trim()
        const res = await files.list(dirPath)
        if (!res.ok) return { ok: false, output: `Error listing directory: ${res.error}` }
        const rows = (res.items || []).map((it) => `${it.isDirectory ? '[DIR] ' : '      '}${it.name}${it.isDirectory ? '' : ` (${it.size} B)`}`)
        return { ok: true, output: `Directory: ${res.dir}\n\n${rows.join('\n') || '(empty directory)'}` }
      }
      if (tool === 'change_dir') {
        const dirPath = String(input.path || '').trim()
        if (!dirPath) return { ok: false, output: 'Missing "path" parameter.' }
        const res = await files.cd(dirPath)
        return { ok: res.ok, output: res.ok ? `Changed directory: ${res.from} -> ${res.cwd}` : `Error changing directory: ${res.error}` }
      }
      if (tool === 'make_dir') {
        const dirPath = String(input.path || '').trim()
        if (!dirPath) return { ok: false, output: 'Missing "path" parameter.' }
        const res = await files.mkdir(dirPath)
        if (!res.ok) return { ok: false, output: `Error creating folder: ${res.error}` }
        return { ok: true, output: res.created ? `Created folder ${res.path}` : `Folder already exists: ${res.path}` }
      }
    } catch (e) {
      return { ok: false, output: `File system error: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  if (TERMINAL_TOOLS.has(tool)) {
    if (!enabled.terminal) {
      return { ok: false, output: 'Terminal access is currently disabled by the user.' }
    }
    const term = getTerminalBridge()
    if (!term) {
      return { ok: false, output: 'Terminal bridge is only available in the Electron desktop app.' }
    }
    try {
      if (tool === 'terminal_cwd') {
        const cwd = await term.cwd()
        return { ok: true, output: `Current working directory: ${cwd}` }
      }
      if (tool === 'terminal_run') {
        const command = String(input.command || '').trim()
        if (!command) return { ok: false, output: 'Missing "command" parameter.' }
        const res = await term.run(command)
        const out = (res.output || '').trim() || '(no output)'
        return {
          ok: res.code === 0,
          output: `Exit code: ${res.code}\nCWD: ${res.cwd}\n\n${out}`,
        }
      }
    } catch (e) {
      return { ok: false, output: `Terminal error: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  if (BROWSER_TOOLS.has(tool)) {
    if (!enabled.browser) {
      return { ok: false, output: 'Browser access is currently disabled by the user.' }
    }
    const bridge: VoidAgentBridge | null = getBridge()
    if (!bridge) {
      return { ok: false, output: 'Browser bridge is only available in the Electron desktop app.' }
    }
    try {
      if (tool === 'browser_open') {
        await bridge.open()
        const obs = await bridge.observe()
        return { ok: true, output: `Browser window opened.\n${formatObservation(obs)}` }
      }
      if (tool === 'browser_close') {
        await bridge.close()
        return { ok: true, output: 'Browser window closed.' }
      }
      // Ensure window is open/visible before interacting
      await bridge.open()

      if (tool === 'browser_navigate') {
        const url = String(input.url || '').trim()
        if (!url) return { ok: false, output: 'Missing "url" parameter.' }
        const obs = await bridge.navigate(url)
        return { ok: true, output: formatObservation(obs) }
      }
      if (tool === 'browser_observe') {
        const obs = await bridge.observe()
        return { ok: true, output: formatObservation(obs) }
      }
      if (tool === 'browser_click') {
        const index = Number(input.index)
        if (!Number.isFinite(index)) return { ok: false, output: 'Invalid "index" parameter.' }
        const res = await bridge.click(index)
        return { ok: res.ok, output: formatObservation(res, res.ok) }
      }
      if (tool === 'browser_type') {
        const index = Number(input.index)
        if (!Number.isFinite(index)) return { ok: false, output: 'Invalid "index" parameter.' }
        const text = String(input.text ?? '')
        const res = await bridge.type(index, text)
        return { ok: res.ok, output: formatObservation(res, res.ok) }
      }
      if (tool === 'browser_press_enter') {
        const obs = await bridge.pressEnter()
        return { ok: true, output: formatObservation(obs) }
      }
      if (tool === 'browser_scroll') {
        const dir = input.direction === 'up' ? 'up' : 'down'
        if (bridge.scroll) {
          const obs = await bridge.scroll(dir)
          return { ok: true, output: formatObservation(obs) }
        }
        const obs = await bridge.observe()
        return { ok: true, output: formatObservation(obs) }
      }
      if (tool === 'browser_back') {
        if (bridge.back) {
          const obs = await bridge.back()
          return { ok: true, output: formatObservation(obs) }
        }
        const obs = await bridge.observe()
        return { ok: true, output: formatObservation(obs) }
      }
    } catch (e) {
      return { ok: false, output: `Browser error: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  if (APP_TOOLS.has(tool)) {
    if (enabled.apps === false) {
      return { ok: false, output: 'System Apps access is currently disabled by the user.' }
    }
    const appsBridge = getAppsBridge()
    if (!appsBridge) {
      return { ok: false, output: 'System Apps bridge is only available in the Electron desktop app.' }
    }
    const approved = (enabled.allowedApps || []).filter((a) => a.enabled)
    try {
      if (tool === 'app_list') {
        if (approved.length === 0) {
          return { ok: true, output: 'No system apps are enabled. Ask the user to enable apps in Settings → Apps.' }
        }
        return {
          ok: true,
          output: 'Allowed system apps:\n' + approved.map((a) => `- ${a.name} (id: ${a.id}) -> ${a.path}`).join('\n'),
        }
      }
      if (tool === 'app_open') {
        const query = String(input.app || input.name || input.id || '').trim().toLowerCase()
        if (!query) return { ok: false, output: 'Missing "app" parameter.' }
        const matched = approved.find(
          (a) => a.id.toLowerCase() === query || a.name.toLowerCase() === query || a.name.toLowerCase().includes(query),
        )
        if (!matched) {
          return {
            ok: false,
            output: `App "${input.app}" is not in the user's allowed apps list. Enable it in Settings → Apps first.`,
          }
        }
        const combinedArgs = [matched.args, input.args ? String(input.args) : ''].filter(Boolean).join(' ')
        const res = await appsBridge.launch(matched.path, combinedArgs || undefined)
        return {
          ok: res.ok,
          output: res.ok ? `Launched ${matched.name}${combinedArgs ? ` (${combinedArgs})` : ''}` : `Failed to launch ${matched.name}: ${res.error}`,
        }
      }
      if (tool === 'app_windows') {
        const res = await appsBridge.listRunning()
        if (!res.ok) return { ok: false, output: `Could not list windows: ${res.error}` }
        const rows = res.windows.map((w) => `- [${w.process}] ${w.title}`)
        return { ok: true, output: rows.length ? `Open windows:\n${rows.join('\n')}` : 'No visible application windows found.' }
      }
      if (tool === 'app_focus') {
        const title = String(input.title || '').trim()
        if (!title) return { ok: false, output: 'Missing "title" parameter.' }
        const res = await appsBridge.focus(title)
        return { ok: res.ok, output: res.ok ? `Focused window: ${title}` : `Could not focus "${title}": ${res.error}` }
      }
      if (tool === 'app_send_keys') {
        const keys = String(input.keys ?? '')
        if (!keys) return { ok: false, output: 'Missing "keys" parameter.' }
        const title = input.title ? String(input.title) : undefined
        const res = await appsBridge.sendKeys(keys, title)
        return { ok: res.ok, output: res.ok ? `Sent keys to ${title || 'active window'}` : `SendKeys failed: ${res.error}` }
      }
    } catch (e) {
      return { ok: false, output: `Apps error: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  if (RUNTIME_TOOLS.has(tool)) {
    if (enabled.runtimes === false) {
      return { ok: false, output: 'Compiler & Interpreter execution is currently disabled by the user.' }
    }
    const rtBridge = getRuntimesBridge()
    if (!rtBridge) {
      return { ok: false, output: 'Runtime bridge is only available in the Electron desktop app.' }
    }
    try {
      if (tool === 'runtime_check') {
        const list = await rtBridge.detect()
        const installed = list.filter((r) => r.installed)
        const missing = list.filter((r) => !r.installed)
        const lines = [
          'Installed compilers & interpreters:',
          ...(installed.length ? installed.map((r) => `  ✓ ${r.name} (${r.command}): ${r.version} [${r.extensions.join(', ')}]`) : ['  (none found)']),
          '',
          'Not installed:',
          ...(missing.length ? missing.map((r) => `  ✗ ${r.name}`) : ['  (none)']),
        ]
        return { ok: true, output: lines.join('\n') }
      }
      if (tool === 'code_run') {
        const language = String(input.language || '').trim()
        const code = String(input.code ?? '')
        if (!language || !code) return { ok: false, output: 'Both "language" and "code" parameters are required.' }
        const res = await rtBridge.runCode(language, code)
        const parts = [`Runtime: ${res.runtime} | Exit code: ${res.exitCode} | ${res.durationMs}ms`]
        if (res.stdout) parts.push(`STDOUT:\n${res.stdout}`)
        if (res.stderr) parts.push(`STDERR:\n${res.stderr}`)
        if (!res.stdout && !res.stderr) parts.push('(no output)')
        return { ok: res.ok, output: parts.join('\n\n') }
      }
      if (tool === 'file_run') {
        const filePath = String(input.path || '').trim()
        if (!filePath) return { ok: false, output: 'Missing "path" parameter.' }
        const args = input.args ? String(input.args) : undefined
        const res = await rtBridge.runFile(filePath, args)
        const parts = [`File: ${res.path || filePath} | Runtime: ${res.runtime} | Exit code: ${res.exitCode} | ${res.durationMs}ms`]
        if (res.stdout) parts.push(`STDOUT:\n${res.stdout}`)
        if (res.stderr) parts.push(`STDERR:\n${res.stderr}`)
        if (!res.stdout && !res.stderr) parts.push('(no output)')
        return { ok: res.ok, output: parts.join('\n\n') }
      }
    } catch (e) {
      return { ok: false, output: `Runtime error: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  return { ok: false, output: `Unknown tool: ${tool}` }
}

/**
 * Human-readable one-line label for UI tool activity badges.
 */
export function formatToolSummary(tool: string, input: Record<string, unknown>): string {
  switch (tool) {
    case 'file_read':
      return `Read ${String(input.path || '')}`
    case 'file_write':
      return `Write ${String(input.path || '')}`
    case 'file_edit':
      return `Edit ${String(input.path || '')}`
    case 'file_list':
      return `List ${String(input.path || '.')}`
    case 'change_dir':
      return `cd ${String(input.path || '')}`
    case 'make_dir':
      return `Create folder ${String(input.path || '')}`
    case 'app_list':
      return 'List allowed apps'
    case 'app_open':
      return `Open ${String(input.app || input.name || 'app')}${input.args ? ` ${String(input.args)}` : ''}`
    case 'app_windows':
      return 'List open windows'
    case 'app_focus':
      return `Focus window "${String(input.title || '')}"`
    case 'app_send_keys':
      return `Send keys to ${String(input.title || 'active window')}`
    case 'runtime_check':
      return 'Check installed compilers & interpreters'
    case 'code_run':
      return `Run ${String(input.language || 'code')} snippet`
    case 'file_run':
      return `Run file ${String(input.path || '')}`
    case 'terminal_run':
      return `$ ${String(input.command || '')}`
    case 'terminal_cwd':
      return 'Check working directory'
    case 'browser_open':
      return 'Open browser'
    case 'browser_close':
      return 'Close browser'
    case 'browser_navigate':
      return `Navigate ${String(input.url || '')}`
    case 'browser_observe':
      return 'Inspect page'
    case 'browser_click':
      return `Click element [${input.index}]`
    case 'browser_type':
      return `Type into [${input.index}]: "${String(input.text ?? '').slice(0, 60)}"`
    case 'browser_press_enter':
      return 'Press Enter'
    case 'browser_scroll':
      return `Scroll ${input.direction === 'up' ? 'up' : 'down'}`
    case 'browser_back':
      return 'Go back'
    default:
      return tool
  }
}
