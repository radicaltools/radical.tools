// ─── Studio's Radical Forge run, kept across a reload ───────────────────────
// The run (its step, answers, packs, summaries, what each stage added) lives
// in the panel; a reload of the page lost it, and the model's elements stayed
// without a run that knew them. It is kept here, in this browser (or the
// desktop app), one run a model, outside the model's files: a run is no part
// of the model (decided 2026-10-20 for its languages, 2026-11-28 for the run).
//
// In IndexedDB, not localStorage: the models kept in this browser are in
// localStorage, whose few megabytes a run (the packs' questions, the gaps)
// would share, and a model that did not fit was not saved.

const DB_NAME = 'radical-forge'
// When a run ended (Done, New run), at once: IndexedDB's delete is
// asynchronous, and a reload right after it cut it off and brought the run
// back. A few bytes in localStorage, read before the run.
const ENDED = 'radical-forge-run-ended:'
const ended = (docId: string): number => {
  try { return Number(localStorage.getItem(ENDED + docId) ?? 0) || 0 } catch { return 0 }
}
const STORE = 'runs'
export const FORGE_RUN_STATE_VERSION = 1

/** A run as kept: the panel's state, plain data. */
export interface SavedForgeRun {
  version: typeof FORGE_RUN_STATE_VERSION
  savedAt: number
  state: Record<string, unknown>
}

let opened: Promise<IDBDatabase | null> | null = null
function db(): Promise<IDBDatabase | null> {
  if (opened) return opened
  opened = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return }
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
  return opened
}

function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T | null> {
  return db().then((d) => new Promise<T | null>((resolve) => {
    if (!d) { resolve(null); return }
    try {
      const req = run(d.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve((req.result as T) ?? null)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  }))
}

/** The run kept for model `docId`, if any. */
export async function readForgeRun(docId: string): Promise<SavedForgeRun | null> {
  const run = await request<SavedForgeRun>('readonly', (s) => s.get(docId))
  if (!run || run.version !== FORGE_RUN_STATE_VERSION || !run.state || typeof run.state !== 'object') return null
  // Ended after it was kept: gone, whatever the store still holds.
  if (ended(docId) >= run.savedAt) { void request('readwrite', (s) => s.delete(docId)); return null }
  return run
}

export async function writeForgeRun(docId: string, state: Record<string, unknown>): Promise<void> {
  // Structured clone: a value that cannot be kept leaves the run in memory only.
  const savedAt = Math.max(Date.now(), ended(docId) + 1)
  await request('readwrite', (s) => s.put({ version: FORGE_RUN_STATE_VERSION, savedAt, state: JSON.parse(JSON.stringify(state)) }, docId))
}

export async function removeForgeRun(docId: string): Promise<void> {
  try { localStorage.setItem(ENDED + docId, String(Date.now())) } catch { /* the delete below still runs */ }
  await request('readwrite', (s) => s.delete(docId))
}
