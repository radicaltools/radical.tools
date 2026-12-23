// The elements a pack is about, as queries in the model query language.

/** Everything of the system's own that is built and deployed. */
export const OWN_PARTS = 'LIST NODES WHERE (type = "container" OR type = "webapp") AND external != true'
/** Every store of its own. */
export const OWN_STORES = 'LIST NODES WHERE type = "database" AND external != true'
/** What people or outside systems reach. */
export const REACHED = 'LIST RELATIONS WHERE (source.type = "person" OR source.external = true) AND target.external != true AND (target.type = "system" OR target.type = "container" OR target.type = "webapp" OR target.type = "component")'
/** What outside systems call. */
export const CALLED_FROM_OUTSIDE = 'LIST RELATIONS WHERE source.external = true AND target.external != true AND (target.type = "system" OR target.type = "container" OR target.type = "webapp" OR target.type = "component")'
/** What calls outside systems. */
export const CALLS_OUTSIDE = 'LIST RELATIONS WHERE source.external != true AND target.external = true AND (source.type = "system" OR source.type = "container" OR source.type = "webapp" OR source.type = "component")'
/** The pages people use. */
export const PAGES = 'LIST RELATIONS WHERE source.type = "person" AND target.type = "webapp" AND target.external != true'
