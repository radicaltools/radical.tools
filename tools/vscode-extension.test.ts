// The VS Code extension (apps/vscode/src/extension.ts), run as VS Code runs
// it: activate(), then its commands and its custom editor. The `vscode`
// module is a stand-in that keeps what the extension asks of the editor (the
// messages, the panels, the status bar item, the output channel); the files
// are real, in a temporary folder, and so is the process the extension
// starts for `npm run build:web` (a script standing in for npm).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface Panel {
  viewType: string
  title: string
  showOptions: { viewColumn: number; preserveFocus: boolean }
  webview: { html: string; options?: unknown }
  posted: Record<string, unknown>[]
  revealed: unknown[][]
  disposed: boolean
  /** A message from Studio in the webview. */
  receive(message: Record<string, unknown>): Promise<void>
  dispose(): void
}

const vs = vi.hoisted(() => {
  const fresh = () => ({
    config: {} as Record<string, string>,
    workspaceFolder: null as string | null,
    activeFile: null as string | null,
    /** What the user answers to a question (showInformationMessage). */
    answer: undefined as string | undefined,
    questions: [] as unknown[][],
    warnings: [] as string[],
    errors: [] as string[],
    commands: new Map<string, () => unknown>(),
    editors: new Map<string, { resolveCustomTextEditor(document: unknown, panel: unknown, token: unknown): Promise<void> }>(),
    panels: [] as Panel[],
    output: null as null | { name: string; text: string; shown: boolean },
    statusBar: null as null | { text: string; tooltip: string; command: string; visible: boolean },
  })
  const box = { state: fresh() }

  /** A webview panel, as createWebviewPanel returns it and as the custom
   *  editor is handed one. */
  function panel(viewType: string, title: string, showOptions: Panel['showOptions']): Panel & Record<string, unknown> {
    let onMessage: (message: unknown) => unknown = () => {}
    const closed: (() => void)[] = []
    const made: Panel & Record<string, unknown> = {
      viewType, title, showOptions,
      posted: [],
      revealed: [],
      disposed: false,
      webview: {
        html: '',
        cspSource: 'vscode-webview:',
        asWebviewUri: (uri: { fsPath: string }) => `vscode-webview://${uri.fsPath}`,
        postMessage: (message: Record<string, unknown>) => { made.posted.push(message); return Promise.resolve(true) },
        onDidReceiveMessage: (listener: (message: unknown) => unknown) => { onMessage = listener; return { dispose: () => {} } },
      } as Panel['webview'],
      reveal: (...args: unknown[]) => { made.revealed.push(args) },
      onDidDispose: (listener: () => void) => { closed.push(listener); return { dispose: () => {} } },
      dispose: () => {
        if (made.disposed) return
        made.disposed = true
        for (const listener of closed) listener()
      },
      receive: async (message) => { await onMessage(message) },
    }
    return made
  }

  const disposable = { dispose: () => {} }
  const api = {
    StatusBarAlignment: { Left: 1, Right: 2 },
    ViewColumn: { Active: -1, Beside: -2, One: 1 },
    ProgressLocation: { Notification: 15 },
    Uri: { file: (fsPath: string) => ({ fsPath, toString: () => `file://${fsPath}` }) },
    Range: class { constructor(readonly start: unknown, readonly end: unknown) {} },
    WorkspaceEdit: class { replace(): void {} },
    window: {
      get activeTextEditor() {
        return box.state.activeFile ? { document: { fileName: box.state.activeFile } } : undefined
      },
      createOutputChannel: (name: string) => {
        const channel = { name, text: '', shown: false }
        box.state.output = channel
        return {
          clear: () => { channel.text = '' },
          append: (text: string) => { channel.text += text },
          appendLine: (text: string) => { channel.text += `${text}\n` },
          show: () => { channel.shown = true },
          dispose: () => {},
        }
      },
      createStatusBarItem: () => {
        const item = { text: '', tooltip: '', command: '', visible: false, show() { item.visible = true }, hide() { item.visible = false }, dispose() {} }
        box.state.statusBar = item
        return item
      },
      onDidChangeActiveTextEditor: () => disposable,
      registerCustomEditorProvider: (viewType: string, provider: never) => { box.state.editors.set(viewType, provider); return disposable },
      showInformationMessage: async (...args: unknown[]) => { box.state.questions.push(args); return box.state.answer },
      showWarningMessage: async (message: string) => { box.state.warnings.push(message) },
      showErrorMessage: async (message: string) => { box.state.errors.push(message) },
      withProgress: (_options: unknown, task: () => Promise<unknown>) => task(),
      createWebviewPanel: (viewType: string, title: string, showOptions: Panel['showOptions']) => {
        const made = panel(viewType, title, showOptions)
        box.state.panels.push(made)
        return made
      },
    },
    commands: {
      registerCommand: (id: string, run: () => unknown) => { box.state.commands.set(id, run); return disposable },
    },
    workspace: {
      getConfiguration: () => ({ get: (key: string) => box.state.config[key] }),
      get workspaceFolders() {
        return box.state.workspaceFolder ? [{ uri: { fsPath: box.state.workspaceFolder } }] : undefined
      },
      onDidChangeTextDocument: () => disposable,
      applyEdit: async () => true,
    },
  }
  return { box, fresh, api, panel }
})

vi.mock('vscode', () => vs.api)

const EXTENSION = JSON.parse(readFileSync(join(import.meta.dirname, '../apps/vscode/package.json'), 'utf8'))

/** A web build of Studio: its index.html, which the extension turns into
 *  the webview's page. */
const INDEX_HTML = '<!doctype html><html><head><title>Studio</title></head><body><div id="root"></div><script type="module" src="./assets/index.js"></script></body></html>'

let dir = ''
let deactivate: () => void = () => {}

/** The extension, activated from `extensionPath` (a Marketplace install
 *  keeps Studio's web build in its webview/ folder; a checkout has none). */
async function activate(extensionPath: string): Promise<void> {
  const extension = await import('../apps/vscode/src/extension')
  deactivate = extension.deactivate
  extension.activate({ extensionPath, subscriptions: [] } as never)
}

const command = (id: string): Promise<unknown> => Promise.resolve(vs.box.state.commands.get(id)!())

beforeEach(() => {
  vi.resetModules()
  vs.box.state = vs.fresh()
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'radical-vscode-')))
})
afterEach(() => {
  // Closes the panels, which ends their file watchers.
  for (const panel of vs.box.state.panels) panel.dispose()
  deactivate()
  rmSync(dir, { recursive: true, force: true })
})

describe('VS Code extension: no web build of Studio', () => {
  /** A checkout of the repository without a build, and an extension folder
   *  without a bundled one. `npm` is a script that says how it was run and,
   *  unless told to fail, leaves a build where `npm run build:web` does. */
  function checkout(npm: { fails: boolean }): { root: string; extensionPath: string; built: string; ran: string } {
    const root = join(dir, 'checkout')
    const extensionPath = join(dir, 'extension')
    mkdirSync(join(root, 'apps/studio'), { recursive: true })
    mkdirSync(extensionPath, { recursive: true })
    const built = join(root, 'apps/studio/out/renderer/index.html')
    const ran = join(dir, 'npm-ran')
    const script = join(dir, 'npm')
    writeFileSync(script, [
      '#!/bin/sh',
      `echo "npm $* in $(pwd)" | tee "${ran}"`,
      ...(npm.fails
        ? ['echo "error TS2304: Cannot find name" >&2', 'exit 3']
        : ['mkdir -p apps/studio/out/renderer', `printf '%s' '${INDEX_HTML}' > apps/studio/out/renderer/index.html`]),
      '',
    ].join('\n'))
    chmodSync(script, 0o755)
    vs.box.state.config = { projectRoot: root, npmPath: script }
    return { root, extensionPath, built, ran }
  }

  const QUESTION = ['Radical.Tools: web build not found. Build it now? (~20 s)', 'Build', 'Cancel']

  it('offers to build it, runs npm run build:web in the project root with its output in the Radical.Tools channel, then opens the editor', async () => {
    const { root, extensionPath, built } = checkout({ fails: false })
    vs.box.state.answer = 'Build'
    await activate(extensionPath)

    await command('radical.openApp')

    expect(vs.box.state.questions).toEqual([QUESTION])
    expect(existsSync(built)).toBe(true)
    expect(vs.box.state.output).toMatchObject({ name: 'Radical.Tools', shown: true })
    expect(vs.box.state.output!.text).toContain(`npm run build:web in ${root}`)
    expect(vs.box.state.output!.text).toContain('[Radical.Tools] Build complete.')
    // The editor: a panel with the page just built.
    expect(vs.box.state.errors).toEqual([])
    expect(vs.box.state.panels).toHaveLength(1)
    expect(vs.box.state.panels[0].webview.html).toContain('<div id="root"></div>')
    expect(vs.box.state.panels[0].webview.html).toContain(`vscode-webview://${join(root, 'apps/studio/out/renderer/assets/index.js')}`)
  })

  it('shows the build error, and opens no editor, when the build fails', async () => {
    const { extensionPath, built } = checkout({ fails: true })
    vs.box.state.answer = 'Build'
    await activate(extensionPath)

    await command('radical.openApp')

    expect(vs.box.state.questions).toEqual([QUESTION])
    expect(vs.box.state.errors).toEqual(['Radical.Tools build failed: build:web exited with code 3'])
    expect(vs.box.state.output!.text).toContain('error TS2304: Cannot find name')
    expect(existsSync(built)).toBe(false)
    expect(vs.box.state.panels).toEqual([])
  })

  it('builds nothing and opens no editor when the user answers Cancel', async () => {
    const { extensionPath, ran } = checkout({ fails: false })
    vs.box.state.answer = 'Cancel'
    await activate(extensionPath)

    await command('radical.openApp')

    expect(vs.box.state.questions).toEqual([QUESTION])
    expect(existsSync(ran)).toBe(false)
    expect(vs.box.state.panels).toEqual([])
    expect(vs.box.state.errors).toEqual([])
  })

  it('offers the build in the custom editor of a .radical file too, and loads the editor once it is built', async () => {
    const { root, extensionPath } = checkout({ fails: false })
    vs.box.state.answer = 'Build'
    await activate(extensionPath)
    const file = join(root, 'model.radical')
    const editor = vs.panel('radical.editor', 'model.radical', { viewColumn: 1, preserveFocus: false })

    await vs.box.state.editors.get('radical.editor')!.resolveCustomTextEditor(
      { uri: { fsPath: file, toString: () => `file://${file}` }, getText: () => '', positionAt: () => ({}) }, editor, {})

    expect(vs.box.state.questions).toEqual([QUESTION])
    expect(vs.box.state.output!.text).toContain(`npm run build:web in ${root}`)
    expect(editor.webview.html).toContain('<div id="root"></div>')
    expect(editor.webview.html).toContain(`window.__RADICAL_VSCODE__ = ${JSON.stringify({ filePath: file })};`)
  })

  it('has settings for the checkout and for npm: radical.projectRoot and radical.npmPath', () => {
    const settings = EXTENSION.contributes.configuration.properties
    expect(settings['radical.projectRoot']).toMatchObject({ type: 'string', default: '' })
    expect(settings['radical.npmPath']).toMatchObject({ type: 'string', default: 'npm' })
  })
})

describe('VS Code extension: a .c4.json file', () => {
  const MODEL = JSON.stringify({ nodes: [{ id: 'shop', type: 'system', label: 'Shop' }], relations: [] })

  /** A Marketplace install (Studio's web build bundled) with model.c4.json
   *  open in the active text editor. */
  async function withActiveFile(): Promise<string> {
    const extensionPath = join(dir, 'extension')
    mkdirSync(join(extensionPath, 'webview'), { recursive: true })
    writeFileSync(join(extensionPath, 'webview/index.html'), INDEX_HTML)
    const file = join(dir, 'model.c4.json')
    writeFileSync(file, MODEL)
    vs.box.state.workspaceFolder = dir
    vs.box.state.activeFile = file
    await activate(extensionPath)
    return file
  }

  it('Open current file is on the editor title of a .c4.json file and on the status bar item', async () => {
    await withActiveFile()

    expect(EXTENSION.contributes.commands.find((c: { command: string }) => c.command === 'radical.openFile').title).toBe('Radical.Tools: Open current file')
    const [button] = EXTENSION.contributes.menus['editor/title']
    expect(button).toMatchObject({ command: 'radical.openFile', group: 'navigation' })
    expect(button.when).toContain('resourceFilename =~ /\\.c4\\.json$/')
    // A custom editor only for .radical: a .c4.json file stays a text file.
    expect(EXTENSION.contributes.customEditors.map((e: { selector: { filenamePattern: string }[] }) => e.selector.map((s) => s.filenamePattern))).toEqual([['*.radical']])

    expect(vs.box.state.commands.has('radical.openFile')).toBe(true)
    expect(vs.box.state.statusBar).toMatchObject({ command: 'radical.openFile', visible: true, text: '$(circuit-board) Radical.Tools', tooltip: 'Open model.c4.json in Radical.Tools' })
  })

  it('opens the visual editor beside the text editor, reveals it when run again, reloads an outside change and writes edits to the file', async () => {
    const file = await withActiveFile()

    await command('radical.openFile')

    // Beside the text, on the bundled web build, told which file it edits.
    expect(vs.box.state.questions).toEqual([])
    expect(vs.box.state.panels).toHaveLength(1)
    const [panel] = vs.box.state.panels
    expect(panel.title).toBe('model.c4.json')
    expect(panel.showOptions).toEqual({ viewColumn: vs.api.ViewColumn.Beside, preserveFocus: false })
    expect(panel.webview.html).toContain(`window.__RADICAL_VSCODE__ = ${JSON.stringify({ filePath: file })};`)
    expect(vs.box.state.statusBar!.text).toBe('$(circuit-board) Radical.Tools $(check)')

    // Run again on the same file: the panel open is revealed, no second one.
    await command('radical.openFile')
    expect(vs.box.state.panels).toHaveLength(1)
    expect(panel.revealed).toEqual([[vs.api.ViewColumn.Beside, false]])

    // Studio reads the file through the extension.
    await panel.receive({ type: 'readFile', id: '1', filePath: file })
    expect(panel.posted).toEqual([{ type: 'readFile:response', id: '1', success: true, content: MODEL }])

    // The file changes on disk outside the editor (the text editor's save,
    // git): Studio is sent its new content. The extension polls the file's
    // modification time; the first poll is the one it compares with.
    await new Promise((r) => setTimeout(r, 700))
    const outside = JSON.stringify({ nodes: [{ id: 'shop', type: 'system', label: 'Shop, renamed in the text editor' }], relations: [] })
    writeFileSync(file, outside)
    utimesSync(file, new Date(), new Date(Date.now() + 60_000))
    await vi.waitFor(() => {
      expect(panel.posted.slice(1)).toEqual([{ type: 'file:external-change', filePath: file, content: outside }])
    }, { timeout: 8000, interval: 100 })

    // An edit in the visual editor goes straight to the file.
    const edited = JSON.stringify({ nodes: [{ id: 'shop', type: 'system', label: 'Shop' }, { id: 'bank', type: 'system', label: 'Bank' }], relations: [] })
    await panel.receive({ type: 'writeFile', filePath: file, content: edited })
    expect(readFileSync(file, 'utf8')).toBe(edited)

    // Closed, the status bar item no longer marks the file as open.
    panel.dispose()
    expect(vs.box.state.statusBar!.text).toBe('$(circuit-board) Radical.Tools')
  }, 20_000)

  it('asks for a .c4.json file when the active file is none', async () => {
    await withActiveFile()
    vs.box.state.activeFile = join(dir, 'notes.json')

    await command('radical.openFile')

    expect(vs.box.state.warnings).toEqual(['Radical.Tools: open a .c4.json file first.'])
    expect(vs.box.state.panels).toEqual([])
  })
})
