// Studio on the web, opened without a route in the URL hash, starts on the
// Welcome screen, which asks which model to open. Until one is picked no model
// is loaded under it: the last one opened showed through the Welcome screen
// before anyone chose it (requirement "Welcome screen on plain load").
//
// Read by ./configureDocuments while the diagram store builds its initial
// state, so it imports nothing that imports the store.

import { host } from '../platform/host'

/** The keys of a route in the URL hash (route.ts parseHash): a hash with
 *  none of them is no route. */
const ROUTE_KEYS = new Set(['m', 'v', 'd'])

/** True when `hash` names a route: a document, a perspective or a view. */
export function hashHasRoute(hash: string): boolean {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  for (let i = 0; i + 1 < parts.length; i += 2) if (ROUTE_KEYS.has(parts[i])) return true
  return false
}

let pending = typeof window !== 'undefined' && !!window.location
  && host().kind === 'web' && !hashHasRoute(window.location.hash)
const doneListeners = new Set<() => void>()

/** The Welcome screen waits for a model: none is loaded, nothing is saved. */
export function welcomePending(): boolean {
  return pending
}

/** A model was picked or created on the Welcome screen, which closes. */
export function welcomeDone(): void {
  if (!pending) return
  pending = false
  for (const listener of doneListeners) listener()
}

/** Calls `listener` once the Welcome screen is done. Returns the unsubscribe
 *  function. */
export function onWelcomeDone(listener: () => void): () => void {
  doneListeners.add(listener)
  return () => { doneListeners.delete(listener) }
}
