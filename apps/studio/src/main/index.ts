import { app, shell, BrowserWindow, ipcMain, dialog, net } from 'electron'
import { basename, join, resolve } from 'path'
import { watchFile, unwatchFile } from 'fs'
import { access, readdir, readFile as readFileAsync, writeFile as writeFileAsync, mkdir } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { MdFolderSession, mergeMdFolderFiles } from '@radical/common/formats/mdFolderSync'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'
import { readFindingFiles, writeFindingFile } from '@radical/node-files/crucibleFiles'
import { readCheckFiles, readEditorStateFile, readFederationFiles, writeCheckConfig, writeEditorStateFile, writeRepositoryFile, writeSelectionFile } from '@radical/node-files/selectionFile'
import { FORGE_RUN_FILE } from '@radical/common/formats/forgeRunStatus'
import { ASSAY_RUN_FILE } from '@radical/common/formats/assayRunStatus'
import { AGENT_ACTIVITY_FILE } from '@radical/common/formats/agentActivity'
import { MODEL_BASE_FILE } from '@radical/common/formats/modelBase'
import { DiskDiscussions } from '@radical/node-files/discussions'
import { repositoryModel } from '@radical/node-files/repositoryLayout'
import { modelBelow, noModelIn } from '@radical/common/modelFolders'
import { MD_MANIFEST_FILE } from '@radical/common/formats/mdFolder'
import { DiscussionConflict, type DiscussionAction } from '@radical/common/discussions'
import type { HttpRequest } from '@radical/host-bridge'
import { httpRequest } from '@radical/host-bridge/http'
import { DESKTOP_CSP } from './csp'

const discussionFolders = new Map<string, DiskDiscussions>()
function discussionsFor(folderPath: string): DiskDiscussions {
  const key = resolve(folderPath)
  let adapter = discussionFolders.get(key)
  if (!adapter) { adapter = new DiskDiscussions(key); discussionFolders.set(key, adapter) }
  return adapter
}

/** One session per model folder, kept for the app's lifetime: it remembers
 *  what the renderer last read, so writes never clobber outside edits. */
const folderSessions = new Map<string, MdFolderSession>()

/** The folder of the active md document, polled for outside edits. */
let watchedFolder: string | null = null
const FOLDER_POLL_MS = 1000

function folderSession(folderPath: string): MdFolderSession {
  const key = resolve(folderPath)
  let session = folderSessions.get(key)
  if (!session) {
    // Opened as its cache has it, the files listed right after (folderVerified).
    session = new MdFolderSession(diskFolderStorage(key), { openFromCache: true })
    session.onExternalChange = (paths) => {
      if (!watchedFolder || resolve(watchedFolder) !== key) return
      for (const win of BrowserWindow.getAllWindows()) {
        win.webContents.send('folder:external-change', { folderPath: watchedFolder, paths })
      }
    }
    folderSessions.set(key, session)
  }
  return session
}

// ── CLI-specified model file (--file /path/to/model.c4.json or RADICAL_FILE env) ──
function getWatchedFilePath(): string | null {
  const idx = process.argv.indexOf('--file')
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1]
  return process.env['RADICAL_FILE'] || null
}
const _watchedFilePath = getWatchedFilePath()

// Track when we last wrote to a path ourselves so we can suppress the
// "echo" watcher event that would otherwise reload the same content.
const _lastWrittenAt = new Map<string, number>()

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: false,
    titleBarStyle: 'default',
    title: 'radical.studio',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
    if (is.dev) mainWindow.webContents.openDevTools()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    // Apply CSP only in production (dev HMR needs inline scripts and eval)
    // Keep the original headers — dropping Content-Type makes Chromium refuse
    // the renderer's module scripts and the window stays blank.
    mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [DESKTOP_CSP]
        }
      })
    })
  }
}

app.whenReady().then(() => {
  // An AI provider's API, for the page (#398): see http.ts.
  ipcMain.handle('http:request', (_event, req: HttpRequest) => httpRequest(req, (url, init) => net.fetch(url, init)))
  ipcMain.handle('discussions:load', async (_event, folderPath: string) => {
    try { return { success: true, discussions: await discussionsFor(folderPath).load() } }
    catch (error) { return { success: false, error: (error as Error).message } }
  })
  ipcMain.handle('discussions:act', async (_event, folderPath: string, action: DiscussionAction) => {
    try { return { success: true, discussions: await discussionsFor(folderPath).act(action) } }
    catch (error) { return { success: false, conflict: error instanceof DiscussionConflict, error: (error as Error).message } }
  })
  electronApp.setAppUserModelId('com.radical.diagram')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // ── IPC: native file dialogs ─────────────────────────────────────────────

  ipcMain.handle('dialog:save', async (_event, json: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showSaveDialog(win!, {
      title: 'Save Diagram',
      defaultPath: 'diagram.c4.json',
      filters: [
        { name: 'C4 Diagram', extensions: ['c4.json'] },
        { name: 'Radical model', extensions: ['radical'] },
        { name: 'JSON', extensions: ['json'] },
      ],
    })
    if (result.canceled || !result.filePath) return { success: false }
    await writeFileAsync(result.filePath, json, 'utf-8')
    _lastWrittenAt.set(result.filePath, Date.now())
    return { success: true, filePath: result.filePath }
  })

  ipcMain.handle('dialog:open', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      title: 'Open Diagram',
      filters: [
        { name: 'Radical model', extensions: ['radical', 'c4.json', 'json'] },
      ],
      properties: ['openFile'],
    })
    if (result.canceled || result.filePaths.length === 0) return { success: false }
    const filePath = result.filePaths[0]
    const content = await readFileAsync(filePath, 'utf-8')
    return { success: true, filePath, content }
  })

  // ── IPC: silent file read/write (path already known) ─────────────────────

  ipcMain.handle('file:read', async (_event, filePath: string) => {
    try {
      const content = await readFileAsync(filePath, 'utf-8')
      return { success: true, content }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('file:write', async (_event, filePath: string, json: string) => {
    try {
      await writeFileAsync(filePath, json, 'utf-8')
      _lastWrittenAt.set(filePath, Date.now())
      return { success: true }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // ── IPC: CLI-specified watched file ────────────────────────────────────────

  ipcMain.handle('file:getWatchedPath', () => _watchedFilePath)

  // ── IPC: markdown-folder persistence ─────────────────────────────────────

  ipcMain.handle('folder:open', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      title: 'Open Model Folder',
      properties: ['openDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return { success: false }
    // A repository picked (its .radical/ hidden in the dialog) opens its
    // model; a folder of other files with none is refused, not started.
    const folderPath = await repositoryModel(result.filePaths[0])
    if (!folderPath) return { success: false, error: noModelIn(basename(result.filePaths[0])) }
    try {
      const files = await folderSession(folderPath).readAll()
      return { success: true, folderPath, files }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('folder:pick', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      title: 'Choose Folder for Model',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return { success: false }
    // What it holds, so that no model is written in front of a repository's.
    const folderPath = result.filePaths[0]
    const entries = await readdir(folderPath).catch(() => [])
    const modelAt = await modelBelow(basename(folderPath), (path) => access(join(folderPath, path, MD_MANIFEST_FILE)).then(() => true, () => false))
    return { success: true, folderPath, entries, ...(modelAt ? { modelAt } : {}) }
  })

  ipcMain.handle('folder:read', async (_event, folderPath: string) => {
    try {
      const files = await folderSession(folderPath).readAll()
      return { success: true, files }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle(
    'folder:write',
    async (_event, folderPath: string, files: Record<string, string>) => {
      try {
        await mkdir(folderPath, { recursive: true })
        const res = await folderSession(folderPath).write(files, mergeMdFolderFiles)
        if (!res.ok) {
          return { success: false, conflict: res.conflict, error: 'The folder changed on disk since it was read.' }
        }
        return res.merged ? { success: true, merged: res.merged } : { success: true }
      } catch (e) {
        return { success: false, error: (e as Error).message }
      }
    },
  )

  // The canvas selection, for AI clients (the MCP server) on the same folder.
  // Outside the model files, so it never trips the folder session's checks.
  ipcMain.handle('folder:write-selection', async (_event, folderPath: string, content: string) => {
    try {
      await writeSelectionFile(folderPath, content)
      return { success: true }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // Where an agent's Forge run on the same folder stands (the MCP server
  // writes it), for Studio to show.
  ipcMain.handle('folder:read-forge-run', async (_event, folderPath: string) => {
    try {
      return { success: true, content: await readEditorStateFile(folderPath, FORGE_RUN_FILE) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // Where an agent's Assay run with this folder as its central model stands.
  ipcMain.handle('folder:read-assay-run', async (_event, folderPath: string) => {
    try {
      return { success: true, content: await readEditorStateFile(folderPath, ASSAY_RUN_FILE) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // Whether an agent is writing the same folder over MCP (agentActivity).
  ipcMain.handle('folder:read-agent-activity', async (_event, folderPath: string) => {
    try {
      return { success: true, content: await readEditorStateFile(folderPath, AGENT_ACTIVITY_FILE) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // The model at the git base (radical diff --save-base, get_changes), for
  // the changes of the branch.
  ipcMain.handle('folder:read-model-base', async (_event, folderPath: string) => {
    try {
      return { success: true, content: await readEditorStateFile(folderPath, MODEL_BASE_FILE) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // The models this one depends on (deps.json) and those fetched of them
  // (.state/federation.json, written by radical federation fetch), shown
  // beside the model's own and never written here.
  ipcMain.handle('folder:read-federation', async (_event, folderPath: string) => {
    try {
      return { success: true, ...(await readFederationFiles(folderPath)) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // An md-folder opened as its cache had it: whether its files differed
  // (ADR Model cache beside the model). Its view index, in the cache.
  ipcMain.handle('folder:verified', async (_event, folderPath: string) => {
    const { stale } = await folderSession(folderPath).verified()
    return { stale }
  })
  ipcMain.handle('folder:read-view-index', async (_event, folderPath: string) => {
    return { success: true, content: await folderSession(folderPath).readCacheFile('views.json') }
  })
  ipcMain.handle('folder:write-view-index', async (_event, folderPath: string, content: string) => {
    return { success: await folderSession(folderPath).writeCacheFile('views.json', content) }
  })

  // The model as a Forge run starts on it, where git saved no base.
  ipcMain.handle('folder:write-model-base', async (_event, folderPath: string, content: string) => {
    try {
      await writeEditorStateFile(folderPath, MODEL_BASE_FILE, content)
      return { success: true }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // What radical check keeps beside the model (test results, measurements,
  // check.json, reviews.json), for the Inspector.
  ipcMain.handle('folder:read-check-files', async (_event, folderPath: string) => {
    try {
      return { success: true, ...(await readCheckFiles(folderPath)) }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // Crucible's findings of the repository, for Studio's Crucible place.
  ipcMain.handle('folder:read-findings', async (_event, folderPath: string) => {
    try {
      const found = await readFindingFiles(folderPath)
      return { success: true, folder: found?.folder ?? null, files: found?.files ?? null, suites: found?.suites ?? null }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // A finding's status or notes set in the Crucible place, over the text read only.
  ipcMain.handle('folder:write-finding', async (_event, folderPath: string, id: string, content: string, expected: string) => {
    try {
      const res = await writeFindingFile(folderPath, id, content, expected)
      return { success: true, ...res }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // The Inspector's settings of the repository, saved in its .radical/radical.json.
  ipcMain.handle('folder:write-repository-file', async (_event, folderPath: string, content: string) => {
    try {
      await writeRepositoryFile(folderPath, content)
      return { success: true }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // The Inspector's settings, saved as the model's check.json.
  ipcMain.handle('folder:write-check-config', async (_event, folderPath: string, content: string) => {
    try {
      await writeCheckConfig(folderPath, content)
      return { success: true }
    } catch (e) {
      return { success: false, error: (e as Error).message }
    }
  })

  // ── Folder watcher: poll the active md document's folder ─────────────────
  // Polling, like the --file watcher below: native change events are
  // unreliable on external volumes. A poll only stats the model files and
  // reads the ones whose stamp moved.
  ipcMain.handle('folder:watch', (_event, folderPath: string | null) => {
    watchedFolder = folderPath
  })
  const folderPoll = setInterval(() => {
    if (watchedFolder) {
      folderSession(watchedFolder).poll().catch((e) => console.warn('[main] folder poll failed:', e))
    }
  }, FOLDER_POLL_MS)
  app.on('will-quit', () => clearInterval(folderPoll))

  // ── File watcher: push external changes to renderer ───────────────────────
  // When launched with --file or RADICAL_FILE, watch the file with polling
  // (reliable on all mounts including /Volumes) and push its new content to
  // the renderer whenever it changes outside the app.
  if (_watchedFilePath) {
    watchFile(_watchedFilePath, { interval: 500 }, () => {
      // Suppress the echo caused by our own write (auto-persist → file:write IPC).
      const lastWrite = _lastWrittenAt.get(_watchedFilePath!) ?? 0
      if (Date.now() - lastWrite < 2000) return
      readFileAsync(_watchedFilePath!, 'utf-8')
        .then((content) => {
          const win = BrowserWindow.getAllWindows()[0]
          win?.webContents.send('file:external-change', { filePath: _watchedFilePath, content })
        })
        .catch((e) => console.warn('[main] watchFile read error:', e))
    })
    app.on('will-quit', () => unwatchFile(_watchedFilePath!))
  }

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
