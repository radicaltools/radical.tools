import { contextBridge, ipcRenderer } from 'electron'
import type { FileChange, FolderChange, HostCapabilities } from '@radical/host-bridge'

// The Electron implementation of Studio's host bridge: each capability is one
// IPC channel handled in src/main. The renderer reaches it through host()
// (src/renderer/src/platform/host.ts), never through window.electronAPI.
const api = {
  httpRequest: (req) => ipcRenderer.invoke('http:request', req),
  loadDiscussions: (folderPath) => ipcRenderer.invoke('discussions:load', folderPath),
  actOnDiscussion: (folderPath, action) => ipcRenderer.invoke('discussions:act', folderPath, action),
  saveDiagram: (json) => ipcRenderer.invoke('dialog:save', json),
  openDiagram: () => ipcRenderer.invoke('dialog:open'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  writeFile: (filePath, json) => ipcRenderer.invoke('file:write', filePath, json),
  openFolder: () => ipcRenderer.invoke('folder:open'),
  pickFolder: () => ipcRenderer.invoke('folder:pick'),
  readFolder: (folderPath) => ipcRenderer.invoke('folder:read', folderPath),
  writeFolder: (folderPath, files) => ipcRenderer.invoke('folder:write', folderPath, files),
  watchFolder: (folderPath) => ipcRenderer.invoke('folder:watch', folderPath),
  onFolderChanged: (listener) => {
    ipcRenderer.on('folder:external-change', (_event, data) => listener(data as FolderChange))
  },
  writeSelection: (folderPath, content) => ipcRenderer.invoke('folder:write-selection', folderPath, content),
  readForgeRun: (folderPath) => ipcRenderer.invoke('folder:read-forge-run', folderPath),
  readAssayRun: (folderPath) => ipcRenderer.invoke('folder:read-assay-run', folderPath),
  readAgentActivity: (folderPath) => ipcRenderer.invoke('folder:read-agent-activity', folderPath),
  readModelBase: (folderPath) => ipcRenderer.invoke('folder:read-model-base', folderPath),
  writeModelBase: (folderPath, content) => ipcRenderer.invoke('folder:write-model-base', folderPath, content),
  readFederation: (folderPath) => ipcRenderer.invoke('folder:read-federation', folderPath),
  folderVerified: (folderPath) => ipcRenderer.invoke('folder:verified', folderPath),
  readViewIndex: (folderPath) => ipcRenderer.invoke('folder:read-view-index', folderPath),
  writeViewIndex: (folderPath, content) => ipcRenderer.invoke('folder:write-view-index', folderPath, content),
  readCheckFiles: (folderPath) => ipcRenderer.invoke('folder:read-check-files', folderPath),
  writeCheckConfig: (folderPath, content) => ipcRenderer.invoke('folder:write-check-config', folderPath, content),
  writeRepositoryFile: (folderPath, content) => ipcRenderer.invoke('folder:write-repository-file', folderPath, content),
  readFindings: (folderPath) => ipcRenderer.invoke('folder:read-findings', folderPath),
  writeFinding: (folderPath, id, content, expected) => ipcRenderer.invoke('folder:write-finding', folderPath, id, content, expected),
  getWatchedPath: () => ipcRenderer.invoke('file:getWatchedPath'),
  onFileChanged: (listener) => {
    ipcRenderer.on('file:external-change', (_event, data) => listener(data as FileChange))
  },
} satisfies Required<HostCapabilities>

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electronAPI', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-expect-error: without context isolation the bridge is set by hand; this program does not declare it.
  window.electronAPI = api
}
