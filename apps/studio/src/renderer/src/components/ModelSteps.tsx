// The "New model" and "Open" steps, shared by the welcome screen and the
// Models dialog so both create and open models the same way. Styled with the
// theme variables (.msteps-*); the welcome card pins them to its light look.

import React, { useMemo, useState } from 'react'
import { documents, StorageFullError, type DocumentMeta } from '../store/documentStore'
import { buildFintechSampleRaw } from '../store/fintechSample'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { formatRoute, openInDesigner } from '../route'
import { openFirstView, toggleInspector } from '../navigation'
import { repoOfInput } from '@radical/ci-reader'
import { githubProblem, githubToken, keepGithubToken, readGithubModel, useGithubReading } from '../persistence/github'
import { availableMetamodels } from '@radical/common/metamodel'
import { radicalViewpoints } from '@radical/common/ai/forge'
import { metamodelViews } from '@radical/common/viewStructure'
import { parseStructurizrDsl } from '@radical/common/formats/structurizrDsl'
import type { DiagramData } from '@radical/common/c4'
import { host } from '../platform/host'
import { webFileSupported, webFolderSupported } from '../persist/webFolder'
import { aiReady, loadAISettings } from '../ai/settings'
import { confirmForeignFolder } from './confirmForeignFolder'

/** Markdown folders open in Electron and in Chromium browsers (File System
 *  Access API). */
export const folderSupported = !!host().openFolder || webFolderSupported()

/** A model kept in a file it is saved back to: Electron, and Chromium
 *  browsers (File System Access API). Elsewhere a file is import / export. */
export const fileSupported = !!host().saveDiagram || webFileSupported()
/** A model on GitHub is read by the browser itself: in a browser and on the desktop, not in the VS Code
 *  extension, whose page may not ask other hosts. */
export const githubSupported = host().kind !== 'vscode'

/** Where "New model" keeps the model. The last choice is remembered per
 *  browser. */
type Storage = 'browser' | 'file' | 'folder'
const STORAGE_KEY = 'radical-new-model-storage'

const STORAGE_OPTIONS: { id: Storage; name: string; description: string }[] = [
  {
    id: 'browser',
    name: 'In this browser',
    description: 'Nothing to pick. Export a file to share it.',
  },
  ...(fileSupported ? [{
    id: 'file' as const,
    name: 'In a file',
    description: 'One .radical file you pick; every change is saved to it.',
  }] : []),
  ...(folderSupported ? [{
    id: 'folder' as const,
    name: 'In a folder',
    description: 'Markdown files in a folder you pick: ready for git, Claude Code and MCP.',
  }] : []),
]

function loadStorageChoice(): Storage {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return STORAGE_OPTIONS.find(o => o.id === stored)?.id ?? 'browser'
  } catch {
    return 'browser'
  }
}

function saveStorageChoice(storage: Storage): void {
  try {
    localStorage.setItem(STORAGE_KEY, storage)
  } catch {
    // Not remembered; the choice still applies now.
  }
}

/** Adds a browser model and opens it; says why when browser storage refused it. */
function createInBrowser(name: string, data: DiagramData): DocumentMeta | null {
  try {
    return documents.createLSDocument(name, data)
  } catch (e) {
    window.alert((e as Error).message)
    return null
  }
}

/** Opens a model. A file or folder opened in an earlier session needs access
 *  granted again; the click that got here is the gesture the browser asks for. */
export async function openDocument(id: string): Promise<void> {
  if (documents.awaitsReconnect(id)) await documents.reconnect(id)
  // The model open already (a Hub link's welcome lists it): it is not
  // loaded again, so it shows its first view here.
  if (id === documents.getActiveId()) openFirstView()
  documents.setActiveId(id)
}

/** Today's time, or the day for anything older. */
export function shortDate(ts: number): string {
  const d = new Date(ts)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// ─── Icons ───────────────────────────────────────────────────────────────────

export function BrowserIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="1.5" y="2" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.3"/>
      <line x1="1.5" y1="5" x2="12.5" y2="5" stroke="currentColor" strokeWidth="1.3"/>
    </svg>
  )
}

export function FileIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M3 1.5h5l3 3v8H3z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
      <path d="M8 1.5v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
    </svg>
  )
}

export function FolderIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M1.5 3.5a1 1 0 0 1 1-1h3l1.5 1.5h4.5a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
    </svg>
  )
}

/** A repository: a branch with a commit on it. */
export function GitHubIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="3.5" cy="3" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
      <circle cx="3.5" cy="11" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
      <circle cx="10.5" cy="5" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
      <path d="M3.5 4.5v5M10.5 6.5c0 2-2.5 2.2-7 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
    </svg>
  )
}

function SparkleIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
      <path d="M4.5 1.5l.9 2.1L7.5 4.5l-2.1.9-.9 2.1-.9-2.1L1.5 4.5l2.1-.9z"/>
      <path d="M10.5 6.5l.65 1.35L12.5 8.5l-1.35.65-.65 1.35-.65-1.35L8.5 8.5l1.35-.65z"/>
    </svg>
  )
}

function DslIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M5 3.5L1.5 7 5 10.5M9 3.5L12.5 7 9 10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}

/** A model's storage as an icon. */
export function SourceIcon({ source }: { source: DocumentMeta['source'] }): React.ReactElement {
  return source === 'md' ? <FolderIcon /> : source === 'fs' ? <FileIcon /> : source === 'gh' ? <GitHubIcon /> : <BrowserIcon />
}

// ─── Rows ────────────────────────────────────────────────────────────────────

interface RowProps {
  icon: React.ReactNode
  name: string
  meta?: string
  onClick: () => void
  autoFocus?: boolean
  title?: string
}

/** One clickable line: a model, or a place to open one from. */
export function StepRow({ icon, name, meta, onClick, autoFocus, title }: RowProps): React.ReactElement {
  return (
    <button type="button" className="msteps-row" onClick={onClick} autoFocus={autoFocus} title={title}>
      <span className="msteps-row-icon">{icon}</span>
      <span className="msteps-row-name">{name}</span>
      {meta && <span className="msteps-row-meta">{meta}</span>}
    </button>
  )
}

/** A model to open, with its storage and when it last changed. */
export function ModelRow({ doc, onOpen, autoFocus }: {
  doc: DocumentMeta
  onOpen: () => void
  autoFocus?: boolean
}): React.ReactElement {
  return (
    <StepRow
      icon={<SourceIcon source={doc.source} />}
      name={doc.name}
      meta={shortDate(doc.lastModified)}
      onClick={() => void openDocument(doc.id).then(onOpen)}
      autoFocus={autoFocus}
      title={`Last edited ${new Date(doc.lastModified).toLocaleString()}`}
    />
  )
}

// ─── New model ───────────────────────────────────────────────────────────────

/** Metamodel, its views and storage for a new model, then Create (or
 *  Radical Forge once AI is set up). `onDone` runs once the model is open. */
export function NewModelStep({ onDone }: { onDone: () => void }): React.ReactElement {
  const presets = availableMetamodels()
  const [presetId, setPresetId] = useState('c4-ddd-governance-builtin')
  const preset = presets.find(p => p.id === presetId) ?? presets[0]
  const metamodel = useMemo(() => preset.build(), [preset])
  // The metamodel's views: the Radical structure of a Forge run, made at
  // once (viewStructure.ts). The list follows the metamodel picked.
  const viewpointChoices = useMemo(() => radicalViewpoints(metamodel), [metamodel])
  const [withViews, setWithViews] = useState(true)
  const [chosenViewpoints, setChosenViewpoints] = useState<string[]>(() => viewpointChoices.filter(c => c.chosen).map(c => c.id))
  const [customising, setCustomising] = useState(false)
  const [storage, setStorage] = useState<Storage>(loadStorageChoice)
  // Forge needs a model to talk to, so it shows only once AI is set up
  // (logo menu → AI providers…).
  const [forgeAvailable] = useState(() => aiReady(loadAISettings()))

  function choosePreset(id: string): void {
    setPresetId(id)
    const next = presets.find(p => p.id === id) ?? presets[0]
    setChosenViewpoints(radicalViewpoints(next.build()).filter(c => c.chosen).map(c => c.id))
  }

  function chooseStorage(next: Storage): void {
    setStorage(next)
    saveStorageChoice(next)
  }

  /** An empty model where the user chose to keep it. False when the pick was
   *  cancelled or the model could not be stored. */
  async function createBlank(): Promise<boolean> {
    const views = withViews ? metamodelViews(metamodel, chosenViewpoints) : []
    const data: DiagramData = { nodes: [], relations: [], metamodel, ...(views.length ? { views } : {}) }
    try {
      if (storage === 'folder') return !!(await documents.createFolderDocument(data, confirmForeignFolder))
      if (storage === 'file') return !!(await documents.createFileDocument(data, 'Untitled model'))
    } catch (e) {
      window.alert((e as Error).message)
      return false
    }
    return !!createInBrowser('Untitled model', data)
  }

  async function handleCreate(withForge: boolean): Promise<void> {
    if (!(await createBlank())) return
    // A new model is there to be edited.
    openInDesigner()
    onDone()
    // Toolbar.tsx listens (same pattern as radical:open-ai-settings).
    if (withForge) window.dispatchEvent(new CustomEvent('radical:open-forge'))
  }

  return (
    <>
      <label className="msteps-field">
        <span className="msteps-label">Metamodel</span>
        <select
          className="msteps-select"
          value={preset.id}
          onChange={e => choosePreset(e.target.value)}
          title={preset.description}
        >
          {presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>

      {viewpointChoices.length > 0 && (
        <div className="msteps-options" role="radiogroup" aria-label="Views">
          <p className="msteps-label">Views</p>
          <label className={`msteps-option${withViews ? ' selected' : ''}`}>
            <input type="radio" name="msteps-views" checked={withViews} onChange={() => setWithViews(true)} />
            <span className="msteps-option-name">Views of the metamodel</span>
            <span className="msteps-option-desc">
              All elements as a structure, and {chosenViewpoints.length} views in {[...new Set(viewpointChoices.filter(c => chosenViewpoints.includes(c.id)).map(c => c.folder.split('/')[0]))].join(', ') || 'no folder'}, one per viewpoint; empty until elements arrive.
            </span>
          </label>
          {withViews && (
            <div className="msteps-viewpoints">
              <button type="button" className="msteps-link" aria-expanded={customising} onClick={() => setCustomising(c => !c)}>
                {customising ? 'Hide the viewpoints' : `Customise… (${chosenViewpoints.length} of ${viewpointChoices.length} viewpoints)`}
              </button>
              {customising && (
                <div className="msteps-viewpoint-list">
                  {[...new Set(viewpointChoices.map(c => c.folder))].map(folder => (
                    <div key={folder} className="msteps-viewpoint-folder" role="group" aria-label={folder}>
                      <div className="msteps-viewpoint-folder-name">{folder}</div>
                      {viewpointChoices.filter(c => c.folder === folder).map(c => (
                        <label key={c.id} className="msteps-viewpoint">
                          <input
                            type="checkbox"
                            checked={chosenViewpoints.includes(c.id)}
                            onChange={e => setChosenViewpoints(v => (e.target.checked
                              ? viewpointChoices.map(x => x.id).filter(id => id === c.id || v.includes(id))
                              : v.filter(id => id !== c.id)))}
                          />
                          {c.label}
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <label className={`msteps-option${withViews ? '' : ' selected'}`}>
            <input type="radio" name="msteps-views" checked={!withViews} onChange={() => setWithViews(false)} />
            <span className="msteps-option-name">Empty</span>
            <span className="msteps-option-desc">No views yet: All elements only. Add views with New view.</span>
          </label>
        </div>
      )}

      {STORAGE_OPTIONS.length > 1 && (
        <div className="msteps-options" role="radiogroup" aria-label="Storage">
          <p className="msteps-label">Storage</p>
          {STORAGE_OPTIONS.map(o => (
            <label key={o.id} className={`msteps-option${storage === o.id ? ' selected' : ''}`}>
              <input
                type="radio"
                name="msteps-storage"
                checked={storage === o.id}
                onChange={() => chooseStorage(o.id)}
              />
              <span className="msteps-option-name">{o.name}</span>
              <span className="msteps-option-desc">{o.description}</span>
            </label>
          ))}
        </div>
      )}

      <div className="msteps-actions">
        <button className="msteps-btn msteps-btn-primary" onClick={() => void handleCreate(false)} autoFocus>
          {storage === 'folder' ? 'Choose folder and create'
            : storage === 'file' ? 'Choose file and create'
            : 'Create model'}
        </button>
        {forgeAvailable && (
          <button
            className="msteps-btn msteps-btn-forge"
            onClick={() => void handleCreate(true)}
            title="Describe a system in plain language and let AI generate requirements, a domain model, fitness functions, Gherkin scenarios, state machines, processes, UI mockups and a C4 model for it"
          >
            <SparkleIcon />
            Create with Radical Forge
          </button>
        )}
      </div>
    </>
  )
}

// ─── Open ────────────────────────────────────────────────────────────────────

/** The sample's System Context view (fintechSampleData.json). */
const SAMPLE_START_VIEW = 'view-ctx'

/** Opens a copy of the Fintech sample on its System Context view rather than
 *  the default canvas, which holds all 78 elements at once and reads as noise
 *  on a first look. `onDone` runs once it is open. With `setRoute`, the view
 *  goes into the URL, for a route sync that has not started yet. */
export function openSample(onDone: () => void, setRoute?: boolean): void {
  // Views of the doc open right now; the sample's arrive as a new object.
  // (The open doc may be an earlier sample copy with the same view ids.)
  const viewsBefore = useDiagramStore.getState().views
  const meta = createInBrowser('Fintech Banking Platform', buildFintechSampleRaw())
  if (!meta) return
  openOnView(meta, viewsBefore, SAMPLE_START_VIEW, onDone, setRoute)
}

/** Opens a model just made in this browser (`meta`) on its view `viewId`,
 *  once the doc has loaded; `viewsBefore` are the views of the doc open
 *  until now. `onDone` runs once it is open. */
function openOnView(
  meta: DocumentMeta,
  viewsBefore: ReturnType<typeof useDiagramStore.getState>['views'],
  viewId: string,
  onDone: () => void,
  setRoute?: boolean,
): void {
  openInDesigner()
  documents.setActiveId(meta.id)
  const loaded = (views: typeof viewsBefore): boolean =>
    views !== viewsBefore && !!views[viewId]

  // The doc loads asynchronously, so wait for the view to exist.
  let done = false
  const finish = (): void => {
    if (done) return
    done = true
    unsub()
    clearTimeout(timer)
    if (loaded(useDiagramStore.getState().views)) {
      if (setRoute) history.replaceState(null, '', formatRoute({ mode: 'designer', view: viewId }))
      else useDiagramStore.getState().setActiveView(viewId)
    }
    onDone()
  }
  const unsub = useDiagramStore.subscribe((s) => { if (loaded(s.views)) finish() })
  const timer = setTimeout(finish, 1500)
}

/** What a Structurizr import left out, as one notice: the first few, then
 *  how many more (all of them are in the console). */
export function dslImportNotice(notRead: string[]): string | null {
  if (!notRead.length) return null
  const shown = notRead.slice(0, 5)
  const more = notRead.length - shown.length
  return `The Structurizr import left out: ${shown.join(' ')}${more > 0 ? ` …and ${more} more (see the browser console).` : ''}`
}

/** How far the reading of a model from GitHub is: its files read, of how many. */
export function GitHubProgress(): React.ReactElement | null {
  const reading = useGithubReading((s) => s.reading)
  if (!reading) return null
  const known = reading.of > 0
  return (
    <div className="github-progress" role="status">
      <div className="github-progress-bar" role="progressbar" aria-label={`Reading ${reading.repo} from GitHub`} aria-valuemin={0} aria-valuemax={known ? reading.of : undefined} aria-valuenow={known ? reading.read : undefined}>
        <i style={{ width: known ? `${Math.round((reading.read / reading.of) * 100)}%` : '8%' }} />
      </div>
      <span className="github-progress-text">{known ? `${reading.read.toLocaleString('en')} of ${reading.of.toLocaleString('en')} files` : 'Looking for the model…'}</span>
    </div>
  )
}

/** A model being read from GitHub where no Open step shows it: opened by a link, or again after a reload. */
export function GitHubReadingNotice(): React.ReactElement | null {
  const reading = useGithubReading((s) => s.reading)
  if (!reading || reading.inForm) return null
  return (
    <div className="github-reading">
      <b>Reading {reading.repo} from GitHub…</b>
      <GitHubProgress />
    </div>
  )
}

/** The repository to read a model from, and the person's token for GitHub when they give one. The model
 *  opens in Viewer with the Inspector, which is what it is opened from GitHub for. */
function GitHubStep({ onDone }: { onDone: () => void }): React.ReactElement {
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [kept, setKept] = useState(() => githubToken() !== null)
  const [reading, setReading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function open(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const named = repoOfInput(repo)
    if (!named) { setProblem('Name the repository as owner/name, or paste its address on GitHub.'); return }
    if (token.trim()) keepGithubToken(token)
    setReading(true)
    setProblem(null)
    try {
      // Read before it is listed: a repository that is not there, or keeps no model, is said here.
      await readGithubModel(named, undefined, { inForm: true })
    } catch (e) {
      setProblem(githubProblem(e))
      setReading(false)
      return
    }
    const meta = documents.openGitHubDocument(named)
    documents.setActiveId(meta.id)
    toggleInspector(true)
    onDone()
  }

  return (
    <form className="msteps-github" onSubmit={(e) => void open(e)}>
      <label className="msteps-field">
        <span className="msteps-label">Repository</span>
        <input className="msteps-input" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" autoFocus spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-describedby="msteps-github-note" />
      </label>
      {kept ? (
        <p className="msteps-note">
          A token for GitHub is kept in this browser.{' '}
          <button type="button" className="msteps-link" onClick={() => { keepGithubToken(null); setKept(false) }}>Forget it</button>
        </p>
      ) : (
        <label className="msteps-field">
          <span className="msteps-label">Token (optional)</span>
          <input className="msteps-input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" spellCheck={false} />
        </label>
      )}
      <p className="msteps-note" id="msteps-github-note">
        The model is read from GitHub and cannot be changed here. A public repository needs no token; a read-only one
        opens private repositories and adds the test results of CI. It is kept in this browser and sent to GitHub only.
      </p>
      {problem && <p className="msteps-note msteps-problem" role="alert">{problem}</p>}
      {reading && <GitHubProgress />}
      <div className="msteps-actions">
        <button type="submit" className="msteps-btn msteps-btn-primary" disabled={reading}>{reading ? 'Reading from GitHub…' : 'Open read-only'}</button>
      </div>
    </form>
  )
}

/** Places to open a model from: a file, a folder, a Structurizr DSL file or
 *  the sample. `before` goes first (the welcome screen's browser models).
 *  `onDone` runs once a model is open. With `setRoute`, the sample's start
 *  view also goes into the URL, for a route sync that has not started yet. */
export function OpenSources({ onDone, before, setRoute, autoFocus }: {
  onDone: () => void
  before?: React.ReactNode
  setRoute?: boolean
  autoFocus?: boolean
}): React.ReactElement {
  function handleFile(): void {
    documents.importFromFile().then((meta) => {
      if (meta) onDone()
    }, (e: Error) => window.alert(e.message))
  }

  // An empty folder opens as an empty model, so this is also how to start a
  // model that the MCP server or Claude Code will work on.
  function handleFolder(): void {
    documents.importFromFolder().then((meta) => {
      if (meta) onDone()
    }, (e: Error) => window.alert(e.message))
  }

  function handleDsl(): void {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.dsl,.txt'
    input.style.display = 'none'
    document.body.appendChild(input)
    input.onchange = (): void => {
      const file = input.files?.[0]
      document.body.removeChild(input)
      if (!file) return
      const reader = new FileReader()
      reader.onload = (e): void => {
        const content = e.target?.result as string
        if (!content) return
        try {
          const result = parseStructurizrDsl(content)
          // Named after the workspace, else the file without its extension.
          const name = result.name || file.name.replace(/\.[^.]+$/, '') || 'Imported DSL'
          const viewsBefore = useDiagramStore.getState().views
          const meta = documents.createLSDocument(name, {
            nodes: result.nodes, relations: result.relations, sequences: result.sequences, views: result.views,
          } as DiagramData)
          // What it could not read is said, not dropped in silence.
          if (result.notRead.length) console.info('[DSL import] left out:\n' + result.notRead.join('\n'))
          const notice = dslImportNotice(result.notRead)
          const told = (): void => {
            if (notice) useDiagramStore.getState().pushNotification(notice, 'warning')
            onDone()
          }
          // The workspace's first view opens, as Structurizr shows it first.
          if (result.views.length) openOnView(meta, viewsBefore, result.views[0].id, told)
          else {
            openInDesigner()
            told()
          }
        } catch (err) {
          if (err instanceof StorageFullError) {
            window.alert(err.message)
            return
          }
          console.warn('[DSL import] failed:', err)
          window.alert('Could not parse the DSL file. See the browser console for details.')
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  const [github, setGithub] = useState(false)

  return (
    <div className="msteps-rows">
      {before}
      <StepRow icon={<FileIcon />} name="File…" onClick={handleFile} autoFocus={autoFocus} />
      {folderSupported && (
        <StepRow
          icon={<FolderIcon />}
          name="Folder…"
          onClick={handleFolder}
          title="Open a Radical Markdown model folder, or an empty folder to start one"
        />
      )}
      {githubSupported && (
        <StepRow
          icon={<GitHubIcon />}
          name="GitHub repository…"
          meta="read-only"
          onClick={() => setGithub((open) => !open)}
          title="Read the model a GitHub repository keeps, with its Inspector. Nothing is changed there."
        />
      )}
      {github && <GitHubStep onDone={onDone} />}
      <StepRow icon={<DslIcon />} name="Structurizr DSL…" onClick={handleDsl} title="Import a Structurizr DSL workspace into a new model in this browser" />
      {/* The fastest way to see what the tool does: no AI key, no blank canvas. */}
      <StepRow icon={<SparkleIcon />} name="Sample model" meta="Fintech Banking Platform" onClick={() => openSample(onDone, setRoute)} />
    </div>
  )
}
