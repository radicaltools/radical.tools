// ─── An id a model mistyped ──────────────────────────────────────────────────
// Models copy long UUIDs and now and then change a few characters of one
// (a live Forge run wrote 802833fe-073f-443b-b211-… for 802833fe-073f-443b-b190-…).
// The tools take such an id as the one it was copied from when exactly one
// known id shares its first eight characters and its length and differs in
// no more than four: anything less sure stays as written, and the tool says
// the id is unknown.

const UUID_SHAPED = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** How many characters a mistyped id may differ in. */
export const NEAR_ID_MAX_DIFFERENCES = 4

/** The one known id `id` was mistyped from, or null. `known` is asked
 *  whether an id exists; `ids` lists the known ids to compare with. */
export function nearKnownId(id: string, known: (id: string) => boolean, ids: () => Iterable<string>): string | null {
  if (!UUID_SHAPED.test(id) || known(id)) return null
  const prefix = id.slice(0, 8).toLowerCase()
  let match: string | null = null
  for (const candidate of ids()) {
    if (candidate.length !== id.length || candidate.slice(0, 8).toLowerCase() !== prefix) continue
    let differences = 0
    for (let i = 8; i < id.length && differences <= NEAR_ID_MAX_DIFFERENCES; i++) if (candidate[i].toLowerCase() !== id[i].toLowerCase()) differences++
    if (differences > NEAR_ID_MAX_DIFFERENCES) continue
    if (match && match !== candidate) return null
    match = candidate
  }
  return match
}

/** A tool context's resolveId: a tempId to its id, a mistyped id to the
 *  known id it was copied from (nearKnownId), any other id as it is. */
export function resolveWithNearIds(
  tempIds: ReadonlyMap<string, string>,
  model: { getNodes(): Record<string, unknown>; getRelations(): Record<string, unknown>; getViews?(): Record<string, unknown> | undefined },
): (id: string) => string {
  return (id) => {
    const temp = tempIds.get(id)
    if (temp !== undefined) return temp
    const nodes = model.getNodes()
    const relations = model.getRelations()
    const views = model.getViews?.() ?? {}
    const near = nearKnownId(
      id,
      (x) => x in nodes || x in relations || x in views,
      function* () { yield* Object.keys(nodes); yield* Object.keys(relations); yield* Object.keys(views) },
    )
    return near ?? id
  }
}
