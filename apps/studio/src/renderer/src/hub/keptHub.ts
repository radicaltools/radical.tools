// What Studio read last of each Hub, for a day without it: in IndexedDB, as
// the models of this browser fill localStorage (ai/forgeRunState.ts).

const STORE = 'hubs'
let opened: Promise<IDBDatabase | null> | null = null
const db = (): Promise<IDBDatabase | null> => opened ??= new Promise((resolve) => {
  try {
    if (typeof indexedDB === 'undefined') { resolve(null); return }
    const req = indexedDB.open('radical-hub', 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
  } catch { resolve(null) }
})

async function request(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const open = await db()
  if (!open) return null
  return new Promise((resolve) => {
    try {
      const req = run(open.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => resolve(null)
    } catch { resolve(null) }
  })
}

export async function keptHub(hub: string): Promise<string | null> {
  const text = await request('readonly', (s) => s.get(hub))
  return typeof text === 'string' ? text : null
}

export async function keepHub(text: string, hub: string): Promise<void> {
  await request('readwrite', (s) => s.put(text, hub))
}
