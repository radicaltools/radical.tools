// ─── Hub catalogue file format ───────────────────────────────────────────────
//
// Every hub concept is a regular Radical Studio document (`DiagramData`:
// nodes + relations, openable in the studio as-is) with one extra top-level
// `hub` block carrying the catalogue metadata. The catalogue lives in the
// @radical/hub-catalogue package (catalogue/<category>/<id>.radical) and is served
// verbatim under hub/v2/ (HUB_DIR);
// `hub/v2/index.json` (generated at build time, see @radical/hub-catalogue) lists
// lightweight summaries so the UI can browse without downloading every file.
//
// This module is imported by both the renderer and the node-side build
// plugin, so it must stay free of browser / vite / store imports.

import type { ConcernScope, ScopeAnswerRule } from './concernScope'

export type HubCategory = 'pattern' | 'fitness-function' | 'requirement' | 'adr' | 'blueprint' | 'concern'

/** A single parameter that must be filled in before a hub concept is imported. */
export interface TemplateParam {
  key: string
  label: string
  hint?: string
  type?: 'text' | 'number'
  defaultValue?: string
  /** An empty place for the project's own answer, instead of a default: what
   *  the texts read until it is given. A concern pack's decision then comes
   *  in as proposed, which settles nothing (concerns.ts `unanswered`). The
   *  hint says what belongs there. */
  blank?: string
  /** An empty place that may stay empty: the decision is made without it. */
  optional?: boolean
  /** The answers to choose from (a concern pack's questions): the value
   *  picks the elements whose hubWhen names it, the label fills {{KEY}} and
   *  is what the user reads, the description says what the answer means.
   *  Without them the value is free text. */
  options?: Array<{ value: string; label: string; description?: string }>
  /** A question's name in a word or two, for the step of a wizard. */
  title?: string
}

/** What makes a concept a concern pack (category `concern`): when the
 *  concern applies to a model and what decides it. The questions are the
 *  pack's templateParams; see concerns.ts. */
export interface ConcernMeta {
  /** The concern's id, which an ADR that settles it holds in `concern`. */
  id: string
  /** The concerns of older packs this one took the place of: an ADR marked
   *  with one settles this too. */
  formerly?: string[]
  /** A LIST NODES or LIST RELATIONS query in the model query language
   *  (ai/queryLanguage.ts): the elements it lists, or for relations the
   *  `applyTo` end of each, are the ones the concern applies to. */
  trigger: string
  applyTo?: 'source' | 'target'
  /** Why the trigger fires, in one sentence, for the finding. */
  why: string
  /** The group it belongs to (CONCERN_GROUPS in concerns.ts): the area of
   *  the architecture where its decision is made. */
  group: string
  /** The project profile's questions and this pack's rule on their answers
   *  (concernScope.ts): whether it is on for the project. */
  scope?: ConcernScope
  /** Answers to its own questions the profile's answers propose. */
  scopeAnswers?: ScopeAnswerRule[]
}

/** A standard, law or reference a concern pack rests on. */
export interface HubSource {
  title: string
  url: string
}

/** Catalogue metadata — the `hub` block of a concept's .radical file. */
export interface HubConceptMeta {
  id: string
  category: HubCategory
  name: string
  description: string
  tags: string[]
  /** Words people search for when they mean it; read by the search, never shown. */
  keywords?: string[]
  requiredMetamodel?: string
  /** Parameters the user must fill in before import; values are substituted
   *  into node fields using {{KEY}} syntax. */
  templateParams?: TemplateParam[]
  /**
   * IDs of other hub concepts that this blueprint recommends importing alongside
   * its own inline elements. Used by blueprints to reference existing standalone
   * requirements, fitness functions, ADRs, or patterns from the hub catalogue.
   */
  hubRefs?: string[]
  /** Set on a concern pack (category `concern`). */
  concern?: ConcernMeta
  /** What a concern pack rests on. */
  sources?: HubSource[]
}

/** On-disk shape of `hub/v2/<category>/<id>.radical`. */
export interface HubRadicalDoc {
  hub: HubConceptMeta
  nodes: Array<Record<string, unknown>>
  relations?: Array<Record<string, unknown>>
  sequences?: Array<Record<string, unknown>>
  /** Named canvas views (static, or dynamic over a sequence). */
  views?: Array<Record<string, unknown>>
  [extra: string]: unknown
}

/** Fully loaded concept (metadata + model) — what the viewer and importer work with. */
export interface HubConcept extends HubConceptMeta {
  nodes: Array<Record<string, unknown>>
  relations?: Array<Record<string, unknown>>
  /** Named flows over `relations` (Studio dynamic views). */
  sequences?: Array<Record<string, unknown>>
  /** Named canvas views — see hubViews.ts. */
  views?: Array<Record<string, unknown>>
}

/** One entry of `hub/v2/index.json`. Enough to render cards and decide drop
 *  targets without fetching the concept file. */
export interface HubConceptSummary extends HubConceptMeta {
  /** Path of the concept file, relative to the hub root (`<category>/<id>.radical`). */
  file: string
  /** Its elements, one that comes in two forms for other answers counted once. */
  nodeCount: number
  relationCount: number
  /** Types of root nodes (no parentId) — used to check import containment. */
  rootTypes: string[]
  /** Scalar governance fields of the first node, for card badges. */
  preview: Record<string, string>
  /** What the concept's nodes say (labels, EARS actions, thresholds, ADR
   *  decisions), template tokens removed: what Forge's Hub matching searches
   *  besides the name, tags and description. Missing in older indexes. */
  searchText?: string
}

/**
 * Persisted record of a hub concept import that used template parameters.
 * Stored in the diagram so the user can reconfigure values later.
 */
export interface HubImportRecord {
  conceptId: string
  conceptName: string
  templateParams: TemplateParam[]
  /** Current substitution values (may change on reconfigure). */
  paramValues: Record<string, string>
  /** New node IDs (UUIDs) that were created by this import. */
  nodeIds: string[]
  /**
   * Original template nodes keyed by new node UUID.
   * Contains the {{TOKEN}} placeholders before substitution.
   * Positions (x/y/width/height) are excluded — they are user-managed.
   */
  originalNodes: Record<string, Record<string, unknown>>
  /** Original template relations (label, technology) keyed by new relation
   *  id, with their {{TOKEN}} placeholders. Older records have none. */
  originalRelations?: Record<string, Record<string, unknown>>
  /** Original template sequences (name, step notes) keyed by new sequence
   *  id, with their {{TOKEN}} placeholders. Older records have none. */
  originalSequences?: Record<string, { name?: string; stepDescriptions?: (string | undefined)[] }>
  /**
   * Per-node template params keyed by new node UUID.
   * Derived from node-level templateParams at import time.
   * Used by RightPanel to show only the params relevant to a given node.
   */
  nodeParams?: Record<string, TemplateParam[]>
}

export const HUB_INDEX_FILE = 'index.json'

/** Where the catalogue is served, with its version (ADR The Hub's catalogue
 *  has its version in its address). The desktop app reads it live, however
 *  old the app is: the number goes up when an installed app would misread
 *  the new packs, and what lies at the earlier addresses stays as it was.
 *  `hub/` itself holds the catalogue of 0.7.2, which no build makes any more.
 *  deploy.yml names the same address (tools/ci/hubCatalogue.test.mjs). */
export const HUB_DIR = 'hub/v2'

const PREVIEW_KEYS = ['ears_type', 'priority', 'status', 'characteristic', 'trigger'] as const

/** Node fields that say what a concept is about, for searchText. */
const SEARCH_KEYS = ['label', 'description', 'trigger', 'action', 'metrics', 'threshold', 'decision'] as const
const SEARCH_TEXT_MAX = 600

function searchTextOf(nodes: Array<Record<string, unknown>>): string {
  const parts: string[] = []
  for (const node of nodes) {
    for (const k of SEARCH_KEYS) {
      const v = node[k]
      if (typeof v === 'string' && v.trim()) parts.push(v.replace(/\{\{[A-Z0-9_]+\}\}/g, ' ').replace(/\s+/g, ' ').trim())
    }
  }
  const text = [...new Set(parts)].join(' · ')
  return text.length > SEARCH_TEXT_MAX ? `${text.slice(0, SEARCH_TEXT_MAX).replace(/\s+\S*$/, '')}…` : text
}

/** The elements that say the same as an earlier one and only come for other
 *  answers (a rule with a built-in sensor on one host, without it on
 *  another), each with the id of the first. */
export function twinIds(nodes: Array<Record<string, unknown>>): Map<string, string> {
  const first = new Map<string, string>()
  const twins = new Map<string, string>()
  for (const n of nodes) {
    if (!n.hubWhen) continue
    const key = `${String(n.type)}\n${String(n.label)}`
    const id = first.get(key)
    if (id) twins.set(String(n.id), id); else first.set(key, String(n.id))
  }
  return twins
}

/** Whether a concept holds every word of a search, in any order: in its
 *  name, description, tags, search words or sources. */
export function conceptMatches(concept: HubConceptMeta, query: string): boolean {
  const text = [concept.name, concept.description, ...concept.tags, ...(concept.keywords ?? []), ...(concept.sources ?? []).map((s) => s.title)].join('\n').toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word))
}

export function conceptFile(meta: Pick<HubConceptMeta, 'id' | 'category'>): string {
  return `${meta.category}/${meta.id}.radical`
}

export function docToConcept(doc: HubRadicalDoc): HubConcept {
  const c: HubConcept = { ...doc.hub, nodes: doc.nodes, relations: doc.relations }
  if (doc.sequences?.length) c.sequences = doc.sequences
  if (doc.views?.length) c.views = doc.views
  return c
}

export function conceptToDoc(concept: HubConcept): HubRadicalDoc {
  const { nodes, relations, sequences, views, ...hub } = concept
  const d: HubRadicalDoc = { hub, nodes }
  if (relations) d.relations = relations
  if (sequences?.length) d.sequences = sequences
  if (views?.length) d.views = views
  return d
}

export function summarize(doc: HubRadicalDoc, file: string = conceptFile(doc.hub)): HubConceptSummary {
  const first = doc.nodes[0] ?? {}
  const preview: Record<string, string> = {}
  for (const k of PREVIEW_KEYS) {
    const v = first[k]
    if (v !== undefined && v !== null && v !== '') preview[k] = String(v)
  }
  return {
    ...doc.hub,
    file,
    nodeCount: doc.nodes.length - twinIds(doc.nodes).size,
    relationCount: doc.relations?.length ?? 0,
    rootTypes: doc.nodes.filter((n) => !n.parentId).map((n) => (n.type as string) ?? 'component'),
    preview,
    searchText: searchTextOf(doc.nodes),
  }
}
