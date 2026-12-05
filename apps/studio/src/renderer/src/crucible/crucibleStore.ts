// ─── The Crucible place: the findings of the open model's repository ────────
//
// ADR "Crucible findings are a place of the rail". Crucible's findings are
// Markdown files that radical fuzz, radical explore and radical harden write
// (.radical/crucible/findings/F-0001.md). Studio reads them through the
// document store (the desktop app's main process, or a browser folder opened
// by its repository), parses them with the code the CLI writes them with,
// and writes back only a status a person sets (open, question, intended)
// and the notes, and only over the text it read.

import { create } from 'zustand'
import { findingFromMarkdown, findingToMarkdown, type Finding, type FindingStatus } from '@radical/crucible/format'
import { parseSuiteSpec, type SuiteSpec } from '@radical/crucible/spec'
import { documents } from '../store/documentStore'
import { onDocumentLoaded } from '../persistence/autosave'
import { toggleInspector, useInspectorNav } from '../navigation'
import { closePresentations } from '../presentationsPlace'
import { useDiagramStore } from '@radical/ui/store/diagramStore'

/** The statuses, in the order the place lists them. */
export const STATUSES: readonly FindingStatus[] = ['open', 'question', 'hardened', 'fixed', 'intended']
/** The statuses a person sets in Studio; hardened and fixed are radical harden's. */
export const STUDIO_STATUSES: readonly FindingStatus[] = ['open', 'question', 'intended']
export const SOURCES: readonly Finding['source'][] = ['fuzz', 'explore', 'sense']

/** How often the findings are read again: while the place is open, and
 *  while it is not (for the count on the rail). */
const POLL_OPEN_MS = 3000
const POLL_CLOSED_MS = 20000

interface CrucibleState {
  /** The place is open (in place of the view, its filters in the left panel). */
  open: boolean
  /** The document the findings were read for; null until they are. */
  readFor: string | null
  /** The findings folder, from the repository's root. */
  folder: string | null
  /** Why there are no findings to show, when there are none. */
  none: 'no-settings' | 'unreachable' | null
  /** Each finding's file as read, by id. */
  texts: Record<string, string>
  /** The findings that read, newest first. */
  findings: Finding[]
  /** Files that did not read as a finding. */
  unreadable: string[]
  statuses: Record<FindingStatus, boolean>
  sources: Record<Finding['source'], boolean>
  query: string
  picked: string | null
  /** What the last save said, for the finding it was about. */
  notice: { id: string; text: string; tone: 'ok' | 'warn' | 'bad' } | null
  /** The tab shown: the findings, or the suites' specs. */
  tab: 'findings' | 'suites'
  /** The suite specs of .radical/crucible/suites, each read or what is wrong with it. */
  suites: SuiteEntry[]
  /** The suite shown, by its spec's path. */
  pickedSuite: string | null
}

/** A suite spec as the place shows it. */
export interface SuiteEntry {
  path: string
  spec: SuiteSpec | null
  problems: string[]
}

/** The suite specs read from their texts, by path. */
export function readSuites(texts: Record<string, string>): SuiteEntry[] {
  return Object.entries(texts).sort(([a], [b]) => a.localeCompare(b)).map(([path, text]) => ({ path, ...parseSuiteSpec(text, path) }))
}

const allOn = <K extends string>(keys: readonly K[]): Record<K, boolean> => Object.fromEntries(keys.map((k) => [k, true])) as Record<K, boolean>

export const useCrucibleStore = create<CrucibleState>(() => ({
  open: false, readFor: null, folder: null, none: null, texts: {}, findings: [], unreadable: [],
  statuses: allOn(STATUSES), sources: allOn(SOURCES), query: '', picked: null, notice: null,
  tab: 'findings', suites: [], pickedSuite: null,
}))

/** Findings to look at: open or in question. */
export function toLookAt(findings: readonly Finding[]): number {
  return findings.filter((f) => f.status === 'open' || f.status === 'question').length
}

/** The findings the filters let through. */
export function filtered(s: Pick<CrucibleState, 'findings' | 'statuses' | 'sources' | 'query'>): Finding[] {
  const q = s.query.trim().toLowerCase()
  return s.findings.filter((f) => s.statuses[f.status] !== false && s.sources[f.source] !== false
    && (!q || `${f.id} ${f.title} ${f.rule} ${f.notes ?? ''}`.toLowerCase().includes(q)))
}

function parse(texts: Record<string, string>): { findings: Finding[]; unreadable: string[] } {
  const findings: Finding[] = []
  const unreadable: string[] = []
  for (const [id, text] of Object.entries(texts)) {
    try {
      const f = findingFromMarkdown(text)
      findings.push({ ...f, id: f.id || id })
    } catch { unreadable.push(id) }
  }
  findings.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }))
  return { findings, unreadable }
}

let lastKey = ''

/** Reads the findings of the active document again. */
export async function readFindingsNow(): Promise<void> {
  const id = documents.getActiveId()
  if (!id) return
  const res = await documents.readFindings(id).catch(() => null)
  if (documents.getActiveId() !== id || !res) return
  if ('none' in res) {
    lastKey = ''
    useCrucibleStore.setState({ readFor: id, folder: null, none: res.none, texts: {}, findings: [], unreadable: [], suites: [] })
    return
  }
  const key = `${id}\n${res.folder}\n${[...Object.entries(res.files), ...Object.entries(res.suites)].map(([k, v]) => `${k}:${v.length}:${v}`).join('\n')}`
  if (key === lastKey && useCrucibleStore.getState().readFor === id) return
  lastKey = key
  useCrucibleStore.setState({ readFor: id, folder: res.folder, none: null, texts: res.files, ...parse(res.files), suites: readSuites(res.suites) })
}

/** Opens or closes the place. */
export function toggleCrucible(open = !useCrucibleStore.getState().open): void {
  // One place at a time: the Inspector and Presentations give way to it.
  if (open) {
    if (useInspectorNav.getState().open) toggleInspector(false)
    closePresentations()
  }
  useCrucibleStore.setState({ open })
  if (open) void readFindingsNow()
}

export function closeCrucible(): void {
  if (useCrucibleStore.getState().open) useCrucibleStore.setState({ open: false })
}

/** Sets finding `id`'s status and notes over `base`, the file's text the
 *  edit started from: its file is written with only those changed while it
 *  still holds `base`; else nothing is written and the finding shows as the
 *  file holds it now. */
export async function saveFinding(id: string, status: FindingStatus, notes: string, base: string): Promise<'written' | 'changed' | 'failed'> {
  const doc = documents.getActiveId()
  if (!doc) return 'failed'
  const was = findingFromMarkdown(base)
  // Hardened and fixed are radical harden's: a finding in either keeps it.
  const nextStatus = STUDIO_STATUSES.includes(status) && STUDIO_STATUSES.includes(was.status) ? status : was.status
  const next = findingToMarkdown({ ...was, status: nextStatus, notes: notes.trim() || undefined })
  try {
    const res = next === base ? { written: true as const } : await documents.writeFinding(doc, id, next, base)
    const texts = { ...useCrucibleStore.getState().texts }
    if (res.written) texts[id] = next
    else if (res.current === null) delete texts[id]
    else texts[id] = res.current
    useCrucibleStore.setState({
      texts, ...parse(texts),
      notice: res.written
        ? { id, text: `Saved ${id}.`, tone: 'ok' }
        : { id, text: `${id} changed elsewhere since Studio read it: nothing was written, and it shows as its file holds it now.`, tone: 'warn' },
    })
    return res.written ? 'written' : 'changed'
  } catch (error) {
    useCrucibleStore.setState({ notice: { id, text: `${id} could not be saved: ${(error as Error).message}`, tone: 'bad' } })
    return 'failed'
  }
}

/** The command that runs a finding again, where there is one. */
export function replayCommand(f: Finding, folder: string | null): string | null {
  if (f.source === 'fuzz') return `radical fuzz --replay ${f.id}`
  if (f.source === 'explore' && f.script) return `node ${folder ?? '.radical/crucible/findings'}/${f.script}`
  return null
}

if (typeof window !== 'undefined') {
  let polledFor: string | null = null
  let lastRead = 0
  const tick = (): void => {
    const id = documents.getActiveId()
    if (id !== polledFor) {
      polledFor = id
      lastKey = ''
      useCrucibleStore.setState({ readFor: null, folder: null, none: null, texts: {}, findings: [], unreadable: [], picked: null, notice: null, suites: [], pickedSuite: null })
    }
    const every = useCrucibleStore.getState().open ? POLL_OPEN_MS : POLL_CLOSED_MS
    if (Date.now() - lastRead < every) return
    lastRead = Date.now()
    void readFindingsNow()
  }
  onDocumentLoaded(() => { lastRead = 0; tick() })
  // The Inspector or Presentations opened: the place gives way to them.
  useInspectorNav.subscribe((s, p) => { if (s.open && !p.open) closeCrucible() })
  useDiagramStore.subscribe((s, p) => { if (s.appMode === 'presenter' && p.appMode !== 'presenter') closeCrucible() })
  setInterval(tick, 1000)
}
