import { mkdir, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { buildToolDefs, noCanvasLayout, runTool, type ToolDef, type ToolRunContext } from '@radical/common/ai/tools'
import { createModelFacade } from '@radical/common/ai/modelFacade'
import { resolveWithNearIds } from '@radical/common/ai/nearId'
import { buildMetamodelBrief, metamodelDetail } from '@radical/common/ai/metamodelContext'
import { AI_MODELLING_RULES } from '@radical/common/ai/systemPrompt'
import { MD_FOLDER_FORMAT_VERSION, MD_FOLDER_JSON_FILES, deserializeFromMdFolder, isOwnedMdFolderFile, isValidMdFolderManifest, keepMdFolderPaths, serializeToMdFolder, serializeToMdFolderWithPaths, type FolderFiles } from '@radical/common/formats/mdFolder'
import { MdFolderSession, mergeMdFolderFiles } from '@radical/common/formats/mdFolderSync'
import { mergeNotices } from '@radical/common/modelMerge'
import { builtInC4Metamodel, builtInGovernanceMetamodel, composeEarsSentence, requirementStatePhrase, validateModel, type Issue, type Metamodel } from '@radical/common/metamodel'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'
import { ProjectHub } from '@radical/node-files/projectHub'
import { modelChangesSince } from '@radical/node-files/gitModel'
import { readEditorStateFile, writeAssayRunFile, writeEditorStateFile, writeForgeRunFile } from '@radical/node-files/selectionFile'
import { SELECTION_FILE, parseSelection } from '@radical/common/formats/canvasSelection'
import { MODEL_BASE_FILE, forgeModelBase, mayReplaceWithForgeBase } from '@radical/common/formats/modelBase'
import { serializeForgeRun } from '@radical/common/formats/forgeRunStatus'
import { serializeAssayRun } from '@radical/common/formats/assayRunStatus'
import { AGENT_ACTIVITY_FILE, serializeAgentActivity } from '@radical/common/formats/agentActivity'
import { displayVersion } from '@radical/common/version'
import { runModelQuery } from '@radical/common/ai/queryLanguage'
import { alreadyProposed, askLine, bindSuggestions, concernStatuses, holdsConcerns, profileLines, suggestedCover, unboundDecisions } from '@radical/common/concerns'
import { fullScopeAnswers, profileProblem, type ScopeAnswers } from '@radical/common/concernScope'
import { fitShown, growFrameLeftUp, growWithRoom, makeRoomAround, modelCanvas, placeNewNode, settleMovedNodes } from '@radical/layout/geometry'
import { runSmartLayoutCore } from '@radical/layout/smartLayout'
import { TIDY_BUDGET, runTidyLayout, tidySummary, type TidyReport } from '@radical/layout/tidy'
import { computeViewNodeSet, viewFrames, viewLayoutInput, applyAlignments, applyLayoutPositions, fitAndSeparateBottomUp, keptFrames, placeOnViewCanvas, resizeParentsBottomUp } from '@radical/layout/viewInput'
import { applyTreeLayout } from '@radical/layout/elkLayout'
import { COLLAPSED_HEIGHT, COLLAPSED_WIDTH, isContainerType, pinnedNodeIds, viewCanvasPositions, withCanvasPositions, type C4Node, type DiagramData, type DiagramView, type LayoutConstraint, type NodePosition } from '@radical/common/c4'
import { documentMetamodel, originOf, ownModel } from '@radical/common/model'
import { REPOSITORY_FILE, builtIn, parseRepositoryFile, serializeRepositoryFile, testsBoundTo, type RepositoryFile } from '@radical/common/repositoryMapping'
import { CHECK_CONFIG_FILE, existingCodeCheckConfig, onlyProfile, serializeCheckConfig, strictCheckConfig, MEASUREMENTS_FILE, TEST_RESULTS_FILE, WORD_RULES, computeEvidence, conditionsOf, formatAge, formatTrace, parseCheckConfig, parseMeasurementStore, parseTestResults, quoteValueGaps, rebindTests, testsRanAt, traceOf, verifiedHere, withBoundTests, wordFindings, type CheckConfig, type CheckModel } from '@radical/common/check'
import { mappingRoot, repositoryFileOf } from '@radical/node-files/repositoryLayout'
import { FEDERATION_FILE, parseFederationFile, withOtherModels } from '@radical/common/federation'
import { viewDrawnIds } from '@radical/common/viewPipeline'
import { FORGE_READ_ONLY, FORGE_TOOL_DEFS, FORGE_TOOLS, Forge, type ForgeResult } from './forge'
import { changeFeedback, forgeModelCheck, formatChangeFeedbackBrief, ruleBehind } from '@radical/common/ai/forge'
import { ASSAY_TOOL_DEFS, ASSAY_TOOLS, Assay, type AssayResult } from './assay'
import { CRUCIBLE_READ_ONLY, CRUCIBLE_TOOL_DEFS, CRUCIBLE_TOOLS, crucibleCall } from './crucible'

/** The shared AI catalogue minus its Studio-only tools: set_active_view and
 *  focus_node drive the canvas, and reset_diagram is too destructive for an
 *  external client. */
const EXCLUDED_TOOLS = new Set(['set_active_view', 'focus_node', 'reset_diagram'])
const READ_ONLY = new Set(['get_model_summary', 'get_selection', 'get_issues', 'get_changes', 'review_requirements', 'get_implementation', 'get_verification', 'get_trace', 'search_model', 'list_milestones', 'compare_milestones'])

const SERVER_TOOL_DEFS: ToolDef[] = [
  {
    name: 'get_model_summary',
    description: "Call this first. Shows the product version of this radical-mcp server (radicalVersion) and the model folder format it reads and writes (modelFormat), counts, the views, sequences, milestones and presentations in the bound Radical model folder, the modelling rules (how to build requirements, needs, state machines, …), plus the metamodel in brief (the metamodel context message the other tools refer to): each node type in one line with where it may go and its properties keys (enum options when short, → the type a reference points at), each relation type with its allowed pairs, the viewpoints by name. With types, it returns only the whole definition of those node types, relation types and viewpoints: labels, every enum option, visibility, cardinality, layout, a viewpoint's chain.",
    inputSchema: {
      type: 'object',
      properties: {
        types: { type: 'array', items: { type: 'string' }, description: 'Node type, relation type or viewpoint ids (or names) to get in full instead of the summary.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_issues',
    description: 'What breaks the rules in the model now, as the Validation list in Studio\'s metamodel editor shows it: errors (wrong parent, relation the metamodel does not allow, unknown type) and warnings (missing required properties, references to no node, and state machine rules: a machine or compound state without one initial pseudostate, a parallel state with fewer than two regions, a final state with outgoing transitions, unreachable states, unguarded transitions competing for one event). After them it lists the decisions of the Hub\'s concern packs imported but bound to nothing, with the elements to bind them to, and the concerns the model has not settled (who is calling, …), with the elements, the questions to ask the user and the pack to import. With them comes the project profile, whose answers switch the packs on and off, or its questions while the model has none (set_project_profile saves the answers). On a large model the concerns run long: concerns "brief" lists each in one line, "none" leaves them out, and concept narrows them to one. Call it after building or changing a state machine, and before you report work as done.',
    inputSchema: {
      type: 'object',
      properties: {
        concerns: { type: 'string', enum: ['full', 'brief', 'none'], description: 'How the concerns are listed: full (default: elements, bindTo, questions), brief (one line each), none.' },
        concept: { type: 'string', description: 'Only this concern pack\'s conceptId, in full.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_selection',
    description: 'What the user has selected on Studio\'s canvas for this model folder: the view on screen and each selected node in full (properties, parents, children, relations, views) plus selected relations. Call it whenever the user refers to "the selected", "this", "zaznaczony" element, mockup or view instead of naming it. updatedAt tells how fresh it is; an empty selection means nothing is selected or Studio left the model.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_changes',
    description: 'What changed in the model since its version in git: the elements and relations added, removed and changed, uncommitted edits included, each changed field with its old and new value, and each element with its place in the model and its relations (the component that satisfies a requirement, the ADRs that constrain it, the scenarios and the tests they name). Only the model is compared; views, positions, sizes and folding are left out. Call it when you are asked to implement what was changed in the model, and again before you report the work as done. It writes no model file; without since it saves the base to .state/base.json, for Studio to show the same changes.',
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'The git branch, tag or commit to compare with, e.g. "HEAD" for the last commit. Default: where the current branch left the default branch (the merge base with origin/main), so every model change on the branch counts.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'review_requirements',
    description: 'Check requirements against the words of the needs they derive from (ADR Agents check requirements against the person\'s words). Lists each requirement added or changed since the model\'s version in git (a derives relation of it added, removed or quoting other words too), and each one a need changed since then leads to, with its sentence next to the whole text of every need it derives from, directly or through other requirements; names those that derive from no need, and the needs that hold no question asked of a person. Call it after you change requirements and before you write their code; confirm each, or correct it with update_node where it adds, drops or changes a value, a number, a range, a state or who may do what, and where the need does not settle a point, ask the person and add the question and answer to the need word for word. It writes nothing.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Review these requirements (ids or tempIds) instead of those changed on the branch.' },
        since: { type: 'string', description: 'As in get_changes: the git branch, tag or commit to compare with. Default: where the branch left the default branch.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_implementation',
    description: 'Where the repository builds the model\'s elements, from its .radical/radical.json (folders from the repository\'s root). With id: the element\'s folders, its own or those of its nearest ancestor with an entry, named. Without: every entry, and the C4 elements of this model (systems, containers, components, databases, web apps, queues; not external ones) built nowhere the file says. Call it to find the code of an element before you change it, and before you map the repository with set_implementation.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The element (an id or a tempId). Omit it for the whole mapping.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'set_implementation',
    description: 'Says where the repository builds an element of the model, in its .radical/radical.json, which the repository\'s sensors, radical check and Studio\'s element card read: paths, folders from the repository\'s root, replace its entry; remove: true takes the entry out, also one whose element the model no longer has (delete_node takes out the entries of what it deletes). Map the containers, and the components that have folders of their own: one without an entry is built where its parent is. Look at the repository\'s folders first; radical check warns about an entry that drifts from the model or the repository. It changes no model file.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The element (an id or a tempId), this model\'s or another\'s of its federation.' },
        paths: { type: 'array', items: { type: 'string' }, description: 'The folders that build it, from the repository\'s root (e.g. "apps/cli"; "." for the whole repository).' },
        remove: { type: 'boolean', description: 'Take the element\'s entry out instead.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_verification',
    description: 'Which of the repository\'s tests check the model\'s scenarios and fitness functions, from its .radical/radical.json ("verifies"; test ids as Vitest and Playwright print them, from the repository\'s root). With id: the tests bound to that scenario or fitness function. Without: every entry, and the scenarios this repository must verify (an element it builds satisfies their requirement) that have no test bound and no metric condition. Tests are never named in the model: bind them with set_verification when you write them.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The scenario or fitness function (an id or a tempId). Omit it for every entry.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_trace',
    description: 'The verification path of one element (a need, requirement, scenario, ADR or fitness function), as the Inspector\'s Verification path panel draws it: every path through it from its need or ADR down to the tests and metric conditions that check it, failing branches first, each element with its status and each test with its outcome and, when it failed, the message the test report holds; a fitness function measured for each element its ADR constrains lists each such element. It reads the test results and measurements the last radical check kept beside the model (.state/), and says how old they are. Call it to find why a requirement or ADR is not verified, or what a failing test takes down. It changes nothing.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The element (an id or a tempId).' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_project_profile',
    description: 'Saves the project profile in the model\'s check.json: the answers to the Hub\'s five questions about the project (how large it is, who uses it, what it keeps about people, whether others call its API, how soon it must be back), which switch each of the Hub\'s packs on or off. get_issues, radical check and Studio\'s Inspector then list only the concerns of packs that are on. get_issues says whether the model has a profile, with the questions: ask the user, save what they answer (a question left out keeps its answer, or its default), and it answers which packs are on, which are off and what would switch them on.',
    inputSchema: {
      type: 'object',
      properties: {
        answers: { type: 'object', additionalProperties: { type: 'string' }, description: 'By question key, the user\'s answers: { "SIZE": "team", "USERS": "public", "DATA": "personal", "API": "no", "DOWNTIME": "hours" }.' },
      },
      required: ['answers'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_verification',
    description: 'Binds tests of the repository to a scenario or fitness function of the model, in its .radical/radical.json, which radical check, the Inspector and Studio read: it passes when every test bound to it passed and its metric conditions hold. tests (ids as "<file> › <describe> › <title>" (Vitest\'s "<file> > <describe> > <title>" is kept with ›), or "<file>" for every test in it, from the repository\'s root) are bound beside those it has, as radical verify --test does; drop unbinds tests (with tests, it replaces one test by another); remove: true takes the entry out, also one whose element the model no longer has. Call it for each test you write for a scenario. It changes no model file.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The scenario or fitness function (an id or a tempId).' },
        tests: { type: 'array', items: { type: 'string' }, description: 'Tests that check it, bound beside those it has.' },
        drop: { type: 'array', items: { type: 'string' }, description: 'Tests to unbind.' },
        remove: { type: 'boolean', description: 'Take its entry out instead.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
]

/** The C4 types get_implementation lists as built nowhere. */
const BUILT_TYPES = new Set(['system', 'container', 'component', 'database', 'webapp', 'queue'])

/** Read-only tools, for MCP annotations. */
export const READ_ONLY_TOOLS = new Set([...READ_ONLY, ...FORGE_READ_ONLY, ...CRUCIBLE_READ_ONLY])

const buildTools = (metamodel: Metamodel | undefined): ToolDef[] => [
  ...SERVER_TOOL_DEFS,
  ...buildToolDefs(metamodel).filter((tool) => !EXCLUDED_TOOLS.has(tool.name)),
  ...FORGE_TOOL_DEFS,
  ...ASSAY_TOOL_DEFS,
  ...CRUCIBLE_TOOL_DEFS,
]

/** Per call: progress for a client that asked for it, and the client's cancel. */
export interface CallOptions {
  onProgress?: (progress: { progress: number; message: string }) => void
  signal?: AbortSignal
  /** smart_layout: tidy round these elements only. */
  around?: readonly string[]
}

const CANCELLED = 'The client cancelled the call; nothing was written.'

export interface CallOutcome {
  ok: boolean
  text: string
  /** The metamodel changed and `tools` were rebuilt; re-advertise their schemas. */
  toolsChanged?: boolean
}

/** Metamodels a new folder can start with (`--metamodel`). */
export const PRESETS = {
  radical: builtInGovernanceMetamodel,
  c4: builtInC4Metamodel,
} as const
export type PresetName = keyof typeof PRESETS

export interface OpenOptions {
  /** Metamodel for a folder that holds no model yet; Radical by default, as in Studio. */
  metamodel?: PresetName
}

function checkFiles(files: FolderFiles): void {
  if (!isValidMdFolderManifest(files['radical.md'])) {
    throw new Error('Folder is missing a valid radical.md Markdown-folder manifest. Point --folder at an empty or new folder to start a model there.')
  }
  for (const path of MD_FOLDER_JSON_FILES) {
    if (!(path in files)) continue
    try { JSON.parse(files[path]) }
    catch { throw new Error(`Malformed JSON in ${path}`) }
  }
}

function checkData(data: DiagramData): void {
  if (!Array.isArray(data.nodes) || !Array.isArray(data.relations) || (data.views && !Array.isArray(data.views))) {
    throw new Error('Malformed model: nodes, relations and views must be arrays')
  }
  for (const [kind, items] of [['node', data.nodes], ['relation', data.relations]] as const) {
    const ids = new Set<string>()
    for (const item of items) {
      if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id)) {
        throw new Error(`Malformed model: missing or duplicate ${kind} ID`)
      }
      ids.add(item.id)
    }
  }
  // An empty label is a name not given yet: Studio and radical check read
  // the element, and so does the server (it refused every call).
  for (const node of data.nodes) {
    if (!node.type || typeof node.label !== 'string' || ![node.x, node.y, node.width, node.height].every(Number.isFinite)) {
      throw new Error(`Malformed node ${node.id}: invalid type, label or geometry`)
    }
  }
}

/** Creates `path` when missing and, when it holds nothing but dot entries
 *  (.git, .DS_Store, Studio's .radical), writes a new model with the
 *  `preset` metamodel into it. */
async function startIfEmpty(path: string, preset: PresetName): Promise<void> {
  await mkdir(path, { recursive: true })
  if (!(await readdir(path)).every((name) => name.startsWith('.'))) return
  const session = new MdFolderSession(diskFolderStorage(path))
  const created = await session.write(serializeToMdFolder({ nodes: [], relations: [], metamodel: PRESETS[preset]() }, basename(path)))
  if (!created.ok) throw new Error(`Could not start a model in ${path}: it changed while being written`)
}

const byId = <T extends { id: string }>(items: T[]): Record<string, T> =>
  Object.fromEntries(items.map((item) => [item.id, item]))

/** At most this many new warnings go into a write's result. */
const MAX_WARNINGS = 8

const issuesOf = (data: DiagramData, metamodel: Metamodel): Issue[] =>
  validateModel(byId(data.nodes), byId(data.relations), metamodel)

const formatIssue = (issue: Issue): string =>
  `${issue.severity}: ${issue.message}${issue.nodeId ? ` (node ${issue.nodeId})` : issue.relationId ? ` (relation ${issue.relationId})` : ''}`

const depth = (node: C4Node, nodes: Record<string, C4Node>): number => {
  let d = 0
  for (let cur = node.parentId ? nodes[node.parentId] : undefined; cur && d < 64; cur = cur.parentId ? nodes[cur.parentId] : undefined) d++
  return d
}

/** Refits every parent whose children a change added, moved or removed
 *  (where one grew, what lies round it makes room: growWithRoom), and
 *  keeps defaultPositions in step with node geometry: Studio restores them
 *  when you switch back to All elements, so stale entries would undo the
 *  change. A node moved into another parent keeps its place only where it
 *  lies inside it and clear of its new siblings; else it is placed beside
 *  them (settleMovedNodes), and the rows and columns it stays in hold.
 *  Mutates `after`. */
function settleGeometry(before: DiagramData, after: DiagramData): void {
  const old = byId(before.nodes)
  const nodes = byId(after.nodes)
  const parents = new Set<string>()
  const touch = (id: string | undefined): void => { if (id && nodes[id]) parents.add(id) }
  for (const node of after.nodes) {
    const prev = old[node.id]
    if (!prev) touch(node.parentId)
    else if (prev.parentId !== node.parentId) { touch(prev.parentId); touch(node.parentId) }
  }
  // Moved into another parent: kept where it lies inside it, clear of its
  // new siblings, else placed beside them; the parent grows and what lies
  // round it makes room, as in Studio.
  const moved = after.nodes.filter((node) => old[node.id] && old[node.id].parentId !== node.parentId).map((node) => node.id)
  const canvas = modelCanvas(nodes)
  // Every child counts, as fitAncestors counts them.
  const fit = (id: string): void => fitShown(nodes, id, { shown: () => true })
  // One moved under a folded container is measured as its expand opens it.
  const foldsAbove = new Set(moved.flatMap((id) => {
    const out: string[] = []
    for (let p = nodes[id].parentId; p && nodes[p] && !out.includes(p); p = nodes[p].parentId) out.push(p)
    return out
  }))
  const open = Object.fromEntries(Object.entries(nodes).map(([id, n]) => [id, foldsAbove.has(id) ? { ...n, collapsed: false } : n]))
  const opened = modelCanvas(open)
  settleMovedNodes(nodes, moved, canvas, fit, { shown: opened.shown, boxOf: (n) => opened.boxOf(foldsAbove.has(n.id) ? { ...n, collapsed: false } : n) })
  for (const node of before.nodes) if (!nodes[node.id]) touch(node.parentId)
  for (const id of [...parents].sort((a, b) => depth(nodes[b], nodes) - depth(nodes[a], nodes))) growWithRoom(nodes, id, canvas, fit)
  // A row or column a moved node stays in holds, as Studio draws it.
  if (moved.length) applyAlignments(nodes, viewLayoutInput(undefined, nodes, byId(after.relations), after.defaultLayoutConstraints))

  if (!after.defaultPositions) return
  for (const node of after.nodes) {
    const prev = old[node.id]
    if (prev && prev.x === node.x && prev.y === node.y && prev.width === node.width && prev.height === node.height) continue
    after.defaultPositions[node.id] = { x: node.x, y: node.y, width: node.width, height: node.height }
  }
}

/** What a write's layout of the views per element it made did: the views
 *  Smart Layout arranged, and why it left the others (`notLaidOut`, its
 *  refusals: a view larger than a canvas draws). It said every new view
 *  was arranged (F-0160). */
function freshLayoutNote(arranged: DiagramView[], notLaidOut: string[]): string {
  const done = arranged.length
    ? ` Smart Layout arranged ${arranged.length === 1 ? `the new view ${arranged[0].name}` : `the ${arranged.length} new views per element`}.`
    : ''
  return done + notLaidOut.map((why) => ` Not laid out: ${why}`).join('')
}

/** Whether `view` draws `node` folded: folded there, or on the model and
 *  not opened there. */
const foldedOn = (view: DiagramView, node: C4Node): boolean =>
  isContainerType(node.type) && ((node.collapsed && !view.expandedNodeIds?.includes(node.id)) || !!view.collapsedNodeIds?.includes(node.id))

/** A container folded or opened on a view (update_view collapse, expand)
 *  changes size there as Studio's toggle changes it: folded, to the middle
 *  of its frame; opened, with the frame its children need round the folded
 *  box's middle, what lies round it making room, its parents refit. Opened
 *  as the lists alone said, it was drawn at the folded box's corner at full
 *  size, over its neighbours. Mutates `after`'s view positions. */
function settleViewFolds(before: DiagramData, after: DiagramData): void {
  const old = byId(before.nodes)
  const model = byId(after.nodes)
  const relations = byId(after.relations)
  const views = new Map((before.views ?? []).map((view) => [view.id, view]))
  for (const view of after.views ?? []) {
    const prev = views.get(view.id)
    const positions = view.positions
    if (!prev || !positions || (view.kind ?? 'static') !== 'static') continue
    const toggled = after.nodes.filter((n) => n.id in positions && old[n.id] && foldedOn(prev, old[n.id]) !== foldedOn(view, n))
    if (!toggled.length) continue
    // The view's canvas: its places, folded as it folds them. Its frames
    // (the containers it draws only to hold what it shows) make no room.
    const nodes: Record<string, C4Node> = Object.fromEntries(after.nodes.map((n) => [n.id, { ...n, ...positions[n.id], collapsed: foldedOn(view, n) }]))
    const canvas = modelCanvas(nodes, computeViewNodeSet(view, model, relations), viewFrames(view, model, relations))
    for (const { id } of toggled) {
      const node = nodes[id]
      if (node.collapsed) {
        node.x += Math.max(0, (node.width - COLLAPSED_WIDTH[node.type]) / 2)
        node.y += Math.max(0, (node.height - COLLAPSED_HEIGHT[node.type]) / 2)
      } else {
        fitShown(nodes, id, canvas)
        node.x += COLLAPSED_WIDTH[node.type] / 2 - node.width / 2
        node.y += COLLAPSED_HEIGHT[node.type] / 2 - node.height / 2
        for (const [sid, at] of Object.entries(makeRoomAround(id, nodes, canvas))) Object.assign(nodes[sid], at)
      }
      if (!node.parentId || !nodes[node.parentId]) continue
      // Opened round its middle, it can reach past its parent's left or top
      // edge, where a refit (which grows right and down) does not follow.
      growFrameLeftUp(nodes, node.parentId, canvas.shown)
      growWithRoom(nodes, node.parentId, canvas)
    }
    for (const id of Object.keys(positions)) {
      const n = nodes[id]
      if (n) positions[id] = { x: n.x, y: n.y, width: n.width, height: n.height }
    }
  }
}

export class FolderModel {
  private readonly tempIds = new Map<string, string>()
  // The Review stage and forge_finish check the model with the folder's check.json.
  private readonly forge = new Forge(() => this.checkConfig(), { read: () => this.projectHub.read(), pack: (id) => this.projectHub.pack(id) })
  private readonly projectHub: ProjectHub

  /** The folder's check.json, null when it has none (or it does not parse:
   *  radical check then fails on it before the model). */
  private async checkConfig(): Promise<CheckConfig | null> {
    try {
      return parseCheckConfig(await readFile(join(this.folder, CHECK_CONFIG_FILE), 'utf8'))
    } catch {
      return null
    }
  }

  /** The concerns of the Hub's packs the model has not settled, for
   *  get_issues, as radical check reports them: the decisions imported but
   *  bound to nothing (concern-unbound), each with where to bind it, then
   *  the open concerns (concern-unaddressed), each with its elements, its
   *  questions and how to settle it; one whose decision is in the model
   *  unbound is settled by binding it, not by importing the pack again. */
  /** The concerns the model has not settled and the decisions bound to nothing; `brief`, a line each; `concept`, one pack only. */
  private openConcerns(data: DiagramData, mm: Metamodel | undefined, profile: ScopeAnswers | undefined, brief = false, concept?: string): string[] {
    if (!holdsConcerns(mm)) return []
    // Not read is not nothing to decide (ADR Not checked is not passed).
    if (!this.forge.hubKnown()) return ['', this.forge.hubNote()]
    const byId = <T extends { id: string }>(items: T[]) => Object.fromEntries(items.map((x) => [x.id, x]))
    const nodes = byId(data.nodes)
    const relations = byId(data.relations)
    const packs = this.forge.concernPacks()
    const named = (id: string) => `${nodes[id].label} (${id})`
    const unbound = unboundDecisions(packs, nodes, relations, mm).filter((u) => !concept || u.pack?.id === concept)
    const open = concernStatuses(packs, nodes, relations, profile).filter((s) => s.open.length && (!concept || s.pack.id === concept))
    const note = this.forge.hubNote()
    const about = concept ? [] : [...(note ? ['', note] : []), '', ...profileLines(packs, profile, !!open.length)]
    if (brief) {
      return [
        ...about,
        ...(unbound.length ? ['', `Unbound decisions: ${unbound.map(({ adr, concern }) => `ADR "${adr.label}" (${adr.id}) for ${concern}`).join('; ')}.`] : []),
        ...(open.length ? ['', `Unaddressed concerns (${open.length}; get_issues with concept for one in full):`, ...open.map(({ pack, open: ids }) => `- ${pack.name} (conceptId ${pack.id}): ${ids.length} element${ids.length === 1 ? '' : 's'}`)] : []),
      ]
    }
    return [
      ...about,
      ...(unbound.length ? ['', 'Unbound decisions (warnings of radical check\'s concern-unbound). Each settles its concern for nothing until it constrains the elements: add_relation constrains from the ADR and its fitness functions to each element.',
        ...unbound.map(({ adr, concern, checks, bindTo }) =>
          `- ADR "${adr.label}" (${adr.id}) settles the concern "${concern}" but constrains no element.${bindTo.length ? ` Bind it to ${bindTo.map(named).join(', ')}, which the concern applies to.` : ' Nothing in the model is what the concern applies to yet.'}${checks.length ? ` Its fitness functions: ${checks.map(named).join(', ')}.` : ''}`)] : []),
      ...(open.length ? ['', 'Unaddressed concerns (warnings of radical check\'s concern-unaddressed). Each is settled by an accepted ADR marked with the concern that constrains the elements, or the system containing them: ask the user the questions, then forge_import_hub_concept with conceptId, their answers and bindTo.',
        ...open.flatMap(({ pack, open: ids, pending }) => {
          const imported = unbound.filter((u) => u.pack?.id === pack.id)
          const suggestions = bindSuggestions(pack, nodes, relations, mm)
          const cover = suggestedCover(suggestions)
          const waiting = alreadyProposed(pack, nodes)
          return [
            `- ${pack.name} (conceptId ${pack.id}): ${pack.concern.why}`,
            `  Elements: ${ids.map(named).join(', ')}`,
            `  Suggested bindTo: ${cover.map(named).join(', ')}, which settles all of them`,
            ...suggestions.filter((b) => !cover.includes(b.id)).slice(0, 3).map((b) =>
              `  Or: ${named(b.id)}, settles ${b.covers.length} of ${ids.length}`),
            ...(pending.length ? [`  Proposed, being decided: ${pending.map((n) => named(n.id)).join(', ')}`] : []),
            ...(waiting ? [`  ${waiting.charAt(0).toUpperCase()}${waiting.slice(1)}.`] : []),
            ...(imported.length
              ? [`  Already imported, not bound: ${imported.map((u) => `ADR "${u.adr.label}" (${u.adr.id})`).join(', ')}: bind it instead of importing the pack again (Unbound decisions above).`]
              : [(pack.templateParams?.length ? '  Questions:' : '  It asks no question.'),
                ...(pack.templateParams ?? []).map((p) => `  - ${askLine(p)}`)]),
          ]
        })] : []),
    ]
  }
  private readonly folder: string
  /** Radical Assay's run: this folder is its central model. */
  private readonly assay: Assay
  private metamodelKey: string
  /** Every tool the server offers; node/relation schemas follow the metamodel. */
  tools: ToolDef[]
  private tail: Promise<unknown> = Promise.resolve()

  private constructor(folder: string, private readonly preset: PresetName, metamodel: Metamodel | undefined) {
    this.folder = folder
    this.projectHub = new ProjectHub(folder)
    this.assay = new Assay(folder, () => mappingRoot(folder))
    this.tools = buildTools(metamodel)
    this.metamodelKey = JSON.stringify(metamodel)
  }

  /** Rebuilds the tool schemas when `metamodel` differs from the one they
   *  were built for. True when they changed. */
  private refreshTools(metamodel: Metamodel | undefined): boolean {
    const key = JSON.stringify(metamodel)
    if (key === this.metamodelKey) return false
    this.metamodelKey = key
    this.tools = buildTools(metamodel)
    return true
  }

  /** Opens the model in `folder` (relative to the working directory, created
   *  when missing). An empty folder becomes a new model, written as Studio's
   *  Save as folder writes one. */
  static async open(folder: string, options: OpenOptions = {}): Promise<FolderModel> {
    if (!folder) throw new Error('--folder is required')
    const path = resolve(folder)
    const preset = options.metamodel ?? 'radical'
    await startIfEmpty(path, preset)
    const canonical = await realpath(path)
    if (!(await stat(canonical)).isDirectory()) throw new Error(`Not a directory: ${folder}`)
    const opening = new MdFolderSession(diskFolderStorage(canonical))
    const files = await opening.readAll()
    await opening.cacheWritten()
    checkFiles(files)
    const data = deserializeFromMdFolder(files).data
    checkData(data)
    return new FolderModel(canonical, preset, createModelFacade(data).getMetamodel?.())
  }

  /** The MCP client's name (claude-code, …), for the Forge run status. */
  clientName: () => string | undefined = () => undefined

  /** Writes where the agent's Forge run stands for Studio to show. A failed
   *  write never fails the call: the status is a convenience. */
  private async writeForgeStatus(closing = false): Promise<void> {
    const status = this.forge.status(closing)
    if (!status) return
    try {
      await writeForgeRunFile(this.folder, serializeForgeRun({ ...status, ...(this.clientName() ? { client: this.clientName() } : {}) }))
    } catch {
      // Read-only folder or a symlinked .radical: Studio just shows nothing.
    }
  }

  /** Writes where the agent's Assay run stands for Studio to show (ADR Agent
   *  Assay runs show in Studio). A failed write never fails the call. */
  private async writeAssayStatus(closing = false): Promise<void> {
    const status = this.assay.status(closing)
    if (!status) return
    try {
      await writeAssayRunFile(this.folder, serializeAssayRun({ ...status, ...(this.clientName() ? { client: this.clientName() } : {}) }))
    } catch {
      // Read-only folder or a symlinked .radical: Studio just shows nothing.
    }
  }

  /** The gate a model made by Forge or Assay starts with, written into a
   *  folder that has no check.json (ADR Strict gate for new models): Forge's
   *  model starts with its code, so every rule is an error and every goal
   *  100%; Assay's describes code that was there, so every rule is an error
   *  waiting for the baselines of its first run. */
  private async writeGate(name: string): Promise<string> {
    if (name !== 'forge_start' && name !== 'assay_finish') return ''
    const file = join(this.folder, CHECK_CONFIG_FILE)
    const forge = name === 'forge_start'
    const gate = forge ? strictCheckConfig() : existingCodeCheckConfig()
    // A profile saved before the run is no gate: the gate joins it.
    const config = await this.checkConfig()
    if (config && onlyProfile(config)) await writeFile(file, serializeCheckConfig({ ...gate, ...config }))
    else {
      try {
        await writeFile(file, serializeCheckConfig(gate), { flag: 'wx' })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return ''
        throw error
      }
    }
    return forge
      ? `\n\nWrote ${CHECK_CONFIG_FILE}, the gate the new model starts with: every rule an error and every goal at 100% (radical check and Studio's Inspector read it).`
      : `\n\nWrote ${CHECK_CONFIG_FILE} for existing code: every rule an error, waiting for the baselines of its first run. Once the model is complete, run radical check --adopt (with the test reports) and commit check.json.`
  }

  /** Saves the project profile in check.json, the rest of the file as it is. */
  private async writeProfile(profile: ScopeAnswers): Promise<string> {
    const file = join(this.folder, CHECK_CONFIG_FILE)
    const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error })
    const config = text === null ? {} : parseCheckConfig(text)
    if (JSON.stringify(config.profile) === JSON.stringify(profile)) return ''
    await writeFile(file, serializeCheckConfig({ ...config, profile }))
    return `Saved the project profile in ${CHECK_CONFIG_FILE}.`
  }

  /** The profile a Hub check of Forge confirmed, saved; a line for its answer. */
  private async profileNote(profile: ScopeAnswers): Promise<string> {
    try {
      const saved = await this.writeProfile(profile)
      return saved && `\n\n${saved}`
    } catch (error) {
      return `\n\nThe project profile could not be saved in ${CHECK_CONFIG_FILE}: ${(error as Error).message}`
    }
  }

  /** set_project_profile: the answers over those check.json has, and which
   *  packs they switch on. */
  private async setProfile(answers: unknown): Promise<{ ok: boolean; text: string }> {
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, text: 'set_project_profile: answers must map question keys to answers' }
    await this.forge.readHub('set_project_profile')
    if (!this.forge.hubKnown()) return { ok: false, text: `set_project_profile: the profile's questions come from the Hub. ${this.forge.hubNote()}` }
    const packs = this.forge.concernPacks()
    const questions = packs.find((p) => p.concern.scope)?.concern.scope?.questions ?? []
    const problem = profileProblem(questions, answers as Record<string, unknown>)
    if (problem) return { ok: false, text: `set_project_profile: ${problem}` }
    // An answer check.json has that no question does gives way to the default.
    const profile = fullScopeAnswers(questions, { ...(await this.checkConfig())?.profile, ...(answers as ScopeAnswers) })
    const saved = await this.writeProfile(profile)
    return { ok: true, text: [saved || 'The project profile already says so.', ...profileLines(packs, profile, false)].join('\n') }
  }

  /** Saves `content` (the model before a Forge run) as the folder's base
   *  unless git saved one; a line for the answer when it did. A failed write
   *  never fails the call. */
  private async saveForgeBase(content: string): Promise<string> {
    try {
      if (!mayReplaceWithForgeBase(await readEditorStateFile(this.folder, MODEL_BASE_FILE))) return ''
      await writeEditorStateFile(this.folder, MODEL_BASE_FILE, content)
      return '\n\nSaved the model as it was before this run to .state/base.json (no base from git): Studio\'s Changes on branch shows what the run changes.'
    } catch {
      return ''
    }
  }

  /** The server is shutting down: an unfinished run shows as paused in
   *  Studio right away instead of after FORGE_RUN_STALE_MS. */
  async close(): Promise<void> {
    await this.idle()
    const status = this.forge.status()
    if (status?.state === 'active') await this.writeForgeStatus(true)
    if (this.assay.status()?.state === 'active') await this.writeAssayStatus(true)
  }

  /** Resolves once every queued call has finished. */
  idle(): Promise<void> {
    return this.tail.then(() => undefined)
  }

  call(name: string, input: unknown, options: CallOptions = {}): Promise<CallOutcome> {
    // Crucible runs radical commands in the repository and writes nothing of
    // the model: a fuzz run of minutes holds up no other call.
    if (CRUCIBLE_TOOLS.has(name)) return crucibleCall(this.folder, name, input, options.signal)
    const run = this.tail.then(() => this.run(name, input, options))
    this.tail = run.catch(() => {})
    return run
  }

  private async run(name: string, input: unknown, options: CallOptions): Promise<CallOutcome> {
    if (!this.tools.some((tool) => tool.name === name)) return { ok: false, text: `Unknown tool ${name}` }
    if (options.signal?.aborted) return { ok: false, text: CANCELLED }
    try {
      // The folder was emptied (or deleted) while the server ran, e.g. to try
      // again from scratch: start over there, as on startup.
      await startIfEmpty(this.folder, this.preset)
      const session = new MdFolderSession(diskFolderStorage(this.folder))
      const before = await session.readAll()
      // The folder's cache, when this read found it out of date, is written
      // before the call ends: nothing of a call goes on after its answer.
      await session.cacheWritten()
      checkFiles(before)
      // The other models a deps.json names, as radical federation fetch
      // wrote them: shown and related to, never written back (the
      // serializer leaves out what has an origin).
      const data = withOtherModels(deserializeFromMdFolder(before).data, parseFederationFile(await readEditorStateFile(this.folder, FEDERATION_FILE)))
      checkData(data)
      // Older folders kept every node's position in each view; a view keeps
      // those it draws, so the first write trims views.json.
      if (data.views) {
        const nodes = byId(data.nodes)
        const relations = byId(data.relations)
        data.views = withCanvasPositions(data.views, nodes, (view) => viewDrawnIds(view, nodes, relations))
      }
      const facade = createModelFacade(data, {
        runLayout: async (doc, viewId, around) => {
          const layout = await this.smartLayout(doc, documentMetamodel(doc.metamodel, doc.nodes), viewId, { ...options, around })
          return { ok: layout.ok, text: layout.text, data: layout.changed }
        },
      })
      // Someone (Studio, another client) changed the metamodel: re-advertise
      // the schemas, and still run this call — every handler validates input.
      const toolsChanged = this.refreshTools(facade.getMetamodel?.())
      const outcome = await this.dispatch(name, input, session, before, data, facade)
      return toolsChanged || outcome.toolsChanged ? { ...outcome, toolsChanged: true } : outcome
    } catch (error) {
      return { ok: false, text: (error as Error).message }
    }
  }

  /** The canvas selection Studio wrote into the folder, resolved against
   *  the model as it is now. */
  /** get_trace: every verification path through one element, from the
   *  test results and measurements kept beside the model. */
  private async trace(input: unknown, data: DiagramData): Promise<CallOutcome> {
    const { id } = (input ?? {}) as { id?: unknown }
    if (typeof id !== 'string' || !id.trim()) return { ok: false, text: 'get_trace: id must be an element\'s id' }
    const nodeId = this.tempIds.get(id) ?? id
    if (!data.nodes.some((n) => n.id === nodeId)) return { ok: false, text: `get_trace: no element ${id} in the model` }
    let verifies: RepositoryFile['verifies'] = []
    try {
      const text = await readFile((await repositoryFileOf(this.folder)).file, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null
        throw error
      })
      if (text !== null) verifies = parseRepositoryFile(text).verifies
    } catch (error) {
      return { ok: false, text: `get_trace: ${(error as Error).message}` }
    }
    const results = parseTestResults(await readEditorStateFile(this.folder, TEST_RESULTS_FILE) ?? '')
    const measurementsText = await readEditorStateFile(this.folder, MEASUREMENTS_FILE)
    const measurements = measurementsText ? parseMeasurementStore(measurementsText) : undefined
    const nodes = Object.fromEntries(withBoundTests(data.nodes, verifies).map((n) => [n.id, n]))
    const relations = Object.fromEntries(data.relations.map((r) => [r.id, r]))
    const evidence = results || measurements
      ? computeEvidence({ nodes, relations, metamodel: documentMetamodel(data.metamodel, data.nodes), ...(results ? { tests: results.cases } : {}), ...(measurements ? { measurements } : {}) })
      : null
    const head = results
      ? `Test results read ${formatAge(Math.max(0, Date.now() - Date.parse(testsRanAt(results))))} ago (${results.cases.length} test cases)${measurements ? `, ${measurements.length} measurements` : ''}.`
      : 'No test results beside the model: run radical check <folder> --report <reports> (or --from-ci) for the outcomes.'
    return { ok: true, text: `${head}\n${formatTrace(traceOf({ nodes, relations, evidence, cases: results?.cases }, nodeId), nodes)}` }
  }

  /** get_verification and set_verification: the tests the repository's
   *  .radical/radical.json binds (ADR Tests are bound outside the model). */
  private async verification(name: string, input: unknown, data: DiagramData): Promise<CallOutcome> {
    const { id, tests, drop, remove } = (input ?? {}) as { id?: unknown; tests?: unknown; drop?: unknown; remove?: unknown }
    const nodes = new Map(data.nodes.map((n) => [n.id, n]))
    const named = (n: C4Node) => `${n.type} "${n.label}" (${n.id})`
    const { file } = await repositoryFileOf(this.folder)
    let repository: RepositoryFile
    try {
      repository = await readFile(file, 'utf8').then((text) => parseRepositoryFile(text), (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return { implements: [], verifies: [] }
        throw error
      })
    } catch (error) {
      return { ok: false, text: `${name}: ${(error as Error).message}` }
    }
    if (id !== undefined && typeof id !== 'string') return { ok: false, text: `${name}: id must be a scenario's or fitness function's id` }
    const node = typeof id === 'string' ? nodes.get(this.tempIds.get(id) ?? id) : undefined
    if (name === 'set_verification' && typeof id === 'string' && !node && remove === true) return await this.removeOrphan(name, file, repository, repository.verifies, this.tempIds.get(id) ?? id)
    if (id !== undefined && !node) return { ok: false, text: `${name}: no element ${id} in the model` }
    if (node && node.type !== 'scenario' && node.type !== 'fitness-fn') return { ok: false, text: `${name}: ${named(node)} is no scenario or fitness function; only those are checked by tests` }

    if (name === 'get_verification') {
      if (node) {
        const bound = testsBoundTo(repository.verifies, node.id)
        return { ok: true, text: bound.length ? `${named(node)} is checked by:\n${bound.map((t) => `- ${t}`).join('\n')}` : `${REPOSITORY_FILE} binds no test to ${named(node)}: bind its tests with set_verification.` }
      }
      const model: CheckModel = {
        nodes: Object.fromEntries(withBoundTests(data.nodes, repository.verifies).map((n) => [n.id, n])),
        relations: Object.fromEntries(data.relations.map((r) => [r.id, r])),
        metamodel: documentMetamodel(data.metamodel, data.nodes),
        repository: { file: REPOSITORY_FILE, implements: repository.implements.map((m) => ({ ...m, missing: [] })), verifies: repository.verifies },
      }
      const unverified = Object.values(model.nodes).filter((n) => n.type === 'scenario' && !conditionsOf(n).length && verifiedHere(model, n))
      return { ok: true, text: JSON.stringify({
        file: REPOSITORY_FILE,
        verifies: repository.verifies.map((v) => ({ ...v, ...(nodes.has(v.element) ? {} : { unknown: 'no element of the model has this id' }) })),
        toVerify: unverified.map((n) => ({ id: n.id, label: n.label })),
      }, null, 2) }
    }

    if (!node) return { ok: false, text: 'set_verification: id is required' }
    const at = repository.verifies.findIndex((v) => v.element === node.id)
    if (remove === true) {
      if (tests !== undefined || drop !== undefined) return { ok: false, text: 'set_verification: remove: true takes the whole entry out; give it without tests or drop' }
      if (at < 0) return { ok: true, text: `${REPOSITORY_FILE} has no entry for ${named(node)}.` }
      repository.verifies.splice(at, 1)
    } else {
      const testIds = (v: unknown) => v === undefined ? [] : Array.isArray(v) && v.length && v.every((t) => typeof t === 'string' && t.trim()) ? (v as string[]).map((t) => t.trim()) : null
      const adds = testIds(tests)
      const drops = testIds(drop)
      if (!adds || !drops || (!adds.length && !drops.length)) {
        return { ok: false, text: 'set_verification: tests and drop must be lists of test ids ("<file> › <title>"), one of them given, or remove: true alone' }
      }
      // Added beside those bound, as radical verify --test does, and kept with ›,
      // also when written as Vitest or Playwright prints them; each test once.
      const entry = { element: node.id, name: node.label, tests: rebindTests(testsBoundTo(repository.verifies, node.id), adds, drops) }
      if (!entry.tests.length) { if (at >= 0) repository.verifies.splice(at, 1) }
      else if (at < 0) repository.verifies.push(entry)
      else repository.verifies[at] = { ...repository.verifies[at], ...entry }
    }
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, serializeRepositoryFile(repository))
    const count = testsBoundTo(repository.verifies, node.id).length
    return { ok: true, text: remove === true ? `Took ${named(node)} out of ${REPOSITORY_FILE}.` : `${named(node)} is checked by ${count ? `${count} test(s)` : 'no test'} (${REPOSITORY_FILE}).` }
  }

  /** get_implementation and set_implementation: the repository's
   *  .radical/radical.json (ADR The repository maps the model to its code). */
  private async implementation(name: string, input: unknown, data: DiagramData): Promise<CallOutcome> {
    const { id, paths, remove } = (input ?? {}) as { id?: unknown; paths?: unknown; remove?: unknown }
    const nodes = new Map(data.nodes.map((n) => [n.id, n]))
    const parentOf = (at: string) => nodes.get(at)?.parentId
    const named = (n: C4Node) => `${n.type} "${n.label}" (${n.id})`
    const { file, root } = await repositoryFileOf(this.folder)
    let repository: RepositoryFile
    try {
      repository = await readFile(file, 'utf8').then((text) => parseRepositoryFile(text), (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return { implements: [], verifies: [] }
        throw error
      })
    } catch (error) {
      return { ok: false, text: `${name}: ${(error as Error).message}` }
    }
    const mapped = repository.implements
    if (id !== undefined && typeof id !== 'string') return { ok: false, text: `${name}: id must be an element's id` }
    const node = typeof id === 'string' ? nodes.get(this.tempIds.get(id) ?? id) : undefined
    if (name === 'set_implementation' && typeof id === 'string' && !node && remove === true) return await this.removeOrphan(name, file, repository, mapped, this.tempIds.get(id) ?? id)
    if (id !== undefined && !node) return { ok: false, text: `${name}: no element ${id} in the model` }

    if (name === 'get_implementation') {
      if (node) {
        const found = builtIn(mapped, node.id, parentOf)
        return { ok: true, text: found
          ? `${named(node)} is built in ${found.paths.join(', ')}${found.from === node.id ? '' : `, as ${named(nodes.get(found.from)!)} is`}.`
          : `${named(node)} is built nowhere ${REPOSITORY_FILE} says: map it with set_implementation.` }
      }
      const nowhere = data.nodes.filter((n) => BUILT_TYPES.has(n.type) && !originOf(n) && !(n as { external?: boolean }).external && !builtIn(mapped, n.id, parentOf))
      return { ok: true, text: JSON.stringify({
        file: REPOSITORY_FILE,
        implements: mapped.map((m) => ({ ...m, ...(nodes.has(m.element) ? {} : { unknown: 'no element of the model has this id' }) })),
        builtNowhere: nowhere.map((n) => ({ id: n.id, type: n.type, label: n.label, parentId: n.parentId ?? null })),
      }, null, 2) }
    }

    if (!node) return { ok: false, text: 'set_implementation: id is required' }
    const at = mapped.findIndex((m) => m.element === node.id)
    if (remove === true) {
      if (at < 0) return { ok: true, text: `${REPOSITORY_FILE} has no entry for ${named(node)}.` }
      mapped.splice(at, 1)
      await writeFile(file, serializeRepositoryFile(repository))
      return { ok: true, text: `Took ${named(node)} out of ${REPOSITORY_FILE}.` }
    }
    if (!Array.isArray(paths) || !paths.length || !paths.every((p) => typeof p === 'string' && p.trim())) {
      return { ok: false, text: 'set_implementation: paths must be a list of folders from the repository\'s root, or remove: true' }
    }
    const clean = paths.map((p) => relative(root, resolve(root, p as string)).split('\\').join('/') || '.')
    const outside = clean.filter((p) => p.startsWith('..') || isAbsolute(p))
    if (outside.length) return { ok: false, text: `set_implementation: ${outside.join(', ')} ${outside.length === 1 ? 'is' : 'are'} outside the repository` }
    const entry = { element: node.id, name: node.label, paths: clean }
    if (at < 0) mapped.push(entry)
    else mapped[at] = { ...mapped[at], ...entry }
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, serializeRepositoryFile(repository))
    const missing = (await Promise.all(clean.map(async (p) => (await stat(join(root, p)).then(() => true, () => false)) ? null : p))).filter((p): p is string => p !== null)
    return { ok: true, text: `${named(node)} is built in ${clean.join(', ')} (${REPOSITORY_FILE}).${missing.length ? ` Not in the repository yet: ${missing.join(', ')}; radical check warns until they are.` : ''}` }
  }

  /** set_implementation and set_verification with remove: true on an id the
   *  model no longer has: its entry of `entries`, if the file has one. */
  private async removeOrphan(name: string, file: string, repository: RepositoryFile, entries: Array<{ element: string; name?: string }>, id: string): Promise<CallOutcome> {
    const at = entries.findIndex((e) => e.element === id)
    if (at < 0) return { ok: false, text: `${name}: no element ${id} in the model` }
    const [entry] = entries.splice(at, 1)
    await writeFile(file, serializeRepositoryFile(repository))
    return { ok: true, text: `Took ${entry.name !== undefined ? `"${entry.name}" (${entry.element})` : entry.element}, no element of the model, out of ${REPOSITORY_FILE}.` }
  }

  /** After a write that deleted elements: their entries taken out of the
   *  repository's .radical/radical.json, said in a sentence ('' for none). */
  private async removeMappingsOf(deleted: C4Node[]): Promise<string> {
    if (!deleted.length) return ''
    try {
      const { file } = await repositoryFileOf(this.folder)
      const text = await readFile(file, 'utf8').catch(() => null)
      if (text === null) return ''
      const repository = parseRepositoryFile(text)
      const gone = new Set(deleted.map((n) => n.id))
      const taken = new Set([...repository.implements, ...repository.verifies].filter((e) => gone.has(e.element)).map((e) => e.element))
      if (!taken.size) return ''
      repository.implements = repository.implements.filter((e) => !taken.has(e.element))
      repository.verifies = repository.verifies.filter((e) => !taken.has(e.element))
      await writeFile(file, serializeRepositoryFile(repository))
      const named = deleted.filter((n) => taken.has(n.id)).map((n) => `${n.type} "${n.label}" (${n.id})`)
      return ` Took the ${named.length === 1 ? 'entry' : 'entries'} of ${named.join(', ')} out of ${REPOSITORY_FILE}.`
    } catch (error) {
      return ` ${REPOSITORY_FILE} still names what was deleted: ${(error as Error).message}.`
    }
  }

  private async selection(facade: ReturnType<typeof createModelFacade>): Promise<string> {
    const text = await readEditorStateFile(this.folder, SELECTION_FILE)
    if (text === null) {
      return 'No selection: Studio has not had this folder open with a selection yet. Open the same folder in Studio and select something, or ask the user which element they mean.'
    }
    const selection = parseSelection(text)
    if (!selection) {
      const version = (() => { try { return (JSON.parse(text) as { version?: unknown }).version } catch { return undefined } })()
      return typeof version === 'number' && version > 1
        ? `No selection: ${SELECTION_FILE} was written by a newer Studio (version ${version}) than this server reads. Update the server, or ask the user which element they mean.`
        : `No selection: ${SELECTION_FILE} cannot be read (Studio may be writing it, or it was edited by hand). Select again in Studio, or ask the user which element they mean.`
    }
    const query = {
      nodes: facade.getNodes(),
      relations: facade.getRelations(),
      views: facade.getViews?.(),
      sequences: facade.getSequences?.(),
    }
    const view = selection.viewId ? query.views?.[selection.viewId] : undefined
    const missing = [...selection.nodeIds, ...selection.relationIds].filter((id) => !query.nodes[id] && !query.relations[id])
    const result = {
      updatedAt: selection.updatedAt,
      secondsAgo: Math.max(0, Math.round((Date.now() - Date.parse(selection.updatedAt)) / 1000)),
      // A view deleted since Studio wrote the file is not All elements.
      view: view ? { id: view.id, name: view.name, kind: view.kind ?? 'static' } : selection.viewId ? { id: selection.viewId, name: null, deleted: true } : { id: null, name: 'All elements' },
      nodes: selection.nodeIds.filter((id) => query.nodes[id]).map((id) => runModelQuery(`GET NODE "${id}"`, query).result),
      relations: selection.relationIds.map((id) => query.relations[id]).filter(Boolean)
        .map(({ id, relationType, label, sourceId, targetId, technology }) => ({
          id, relationType: relationType ?? null, label: label ?? null, technology: technology ?? null,
          source: { id: sourceId, label: query.nodes[sourceId]?.label },
          target: { id: targetId, label: query.nodes[targetId]?.label },
        })),
      ...(missing.length ? { missing } : {}),
    }
    const empty = result.nodes.length === 0 && result.relations.length === 0
    return empty ? `Nothing is selected in Studio. ${JSON.stringify(result)}` : JSON.stringify(result)
  }

  /** Each requirement to review next to the words of the needs it derives
   *  from (ADR Agents check requirements against the person's words). */
  private async reviewRequirements(input: unknown, data: DiagramData): Promise<CallOutcome> {
    const { ids, since } = (input ?? {}) as { ids?: unknown; since?: unknown }
    if (ids !== undefined && (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string'))) return { ok: false, text: 'review_requirements: ids must be an array of requirement ids' }
    if (since !== undefined && typeof since !== 'string') return { ok: false, text: 'review_requirements: since must be a git branch, tag or commit' }
    const own = ownModel(data)
    const nodes = new Map(own.nodes.map((n) => [n.id, n]))
    const relations = Object.fromEntries(own.relations.map((r) => [r.id, r]))
    const derivesFrom = (id: string) => own.relations.filter((r) => r.relationType === 'derives' && r.sourceId === id).map((r) => nodes.get(r.targetId)).filter((n): n is C4Node => !!n)
    // The words a requirement's derives relation quotes from a need, if any.
    const quoted = (reqId: string, needId: string): string => {
      const r = own.relations.find((rel) => rel.relationType === 'derives' && rel.sourceId === reqId && rel.targetId === needId)
      const q = (r as unknown as Record<string, unknown> | undefined)?.quote
      return typeof q === 'string' ? q.trim() : ''
    }
    // The needs a requirement derives from, directly or through other requirements.
    const needsOf = (id: string): C4Node[] => {
      const seen = new Set<string>([id]); const needs: C4Node[] = []; const queue = [id]
      while (queue.length) {
        for (const next of derivesFrom(queue.shift()!)) {
          if (seen.has(next.id)) continue
          seen.add(next.id)
          if (next.type === 'need') needs.push(next)
          else if (next.type === 'requirement') queue.push(next.id)
        }
      }
      return needs
    }
    let chosen: C4Node[]
    let scope: string
    if (ids) {
      const wanted = (ids as string[]).map((id) => this.tempIds.get(id) ?? id)
      const unknown = wanted.filter((id) => nodes.get(id)?.type !== 'requirement')
      if (unknown.length) return { ok: false, text: `review_requirements: not requirements of this model: ${unknown.join(', ')}` }
      chosen = wanted.map((id) => nodes.get(id)!)
      scope = 'the requirements named'
    } else {
      let changes
      try { changes = await modelChangesSince(this.folder, own, since as string | undefined) } catch (err) {
        return { ok: false, text: `review_requirements: ${(err as Error).message}; name the requirements with ids instead` }
      }
      const changed = new Set([...changes.report.elements.added, ...changes.report.elements.changed].map((c) => c.id))
      // A requirement whose derives relation was added, changed (its quote) or removed rests on other words.
      const { relations: rels } = changes.report
      for (const r of [...rels.added, ...rels.changed, ...rels.removed]) if (r.relationType === 'derives' && r.source.type === 'requirement') changed.add(r.source.id)
      chosen = own.nodes.filter((n) => n.type === 'requirement' && (changed.has(n.id) || needsOf(n.id).some((need) => changed.has(need.id))))
      scope = `the requirements added or changed since ${changes.base.described}, with their derives relations, and those a need changed since then leads to`
    }
    if (!chosen.length) return { ok: true, text: `Nothing to review: no requirement among ${scope}.` }
    const props = (n: C4Node) => n as unknown as Record<string, unknown>
    const lines = [
      `Review ${chosen.length} requirement${chosen.length === 1 ? '' : 's'} (${scope}) against the words of the needs they derive from.`,
      'For each requirement, go through every value it states (a number, null or zero, a range, a time, a state, who may do what) and find the words of its needs that say it; write each value down with the quoted words. Where the words say something else, the requirement is wrong: correct it with update_node to what the person said. Where no words say it, it is your assumption: ask the person and add the question and the answer to the need word for word, or say so in its rationale. Confirm a requirement only when every value it states has its words.',
    ]
    const without: C4Node[] = []
    const shown = new Set<string>()
    for (const req of chosen.sort((a, b) => a.label.localeCompare(b.label))) {
      const needs = needsOf(req.id)
      if (!needs.length) without.push(req)
      const sentence = composeEarsSentence(props(req), undefined, requirementStatePhrase(req, Object.fromEntries(nodes), relations)).sentence
      lines.push('', `## Requirement "${req.label}" (${req.id})`, sentence || '(no sentence: it misses its action)')
      if (typeof props(req).rationale === 'string' && props(req).rationale) lines.push(`Rationale: ${props(req).rationale}`)
      // What radical check finds by the values alone: the place to start.
      const gaps = quoteValueGaps({ nodes: Object.fromEntries(nodes), relations }, req)
      if (gaps.missing.length) lines.push(`Values its quotes say and it does not: ${[...new Set(gaps.missing.map((g) => g.value))].map((v) => `"${v}"`).join(', ')}.`)
      if (gaps.unsupported.length) lines.push(`Values it says and no quote says: ${gaps.unsupported.map((v) => `"${v}"`).join(', ')}.`)
      for (const need of needs) {
        const words = quoted(req.id, need.id)
        if (words) { lines.push(`### Rests on need "${need.label}" (${need.id}), quoting:`, words); continue }
        if (shown.has(need.id)) { lines.push(`Derives from need "${need.label}" (${need.id}), shown above; its derives relation quotes nothing: set quote to the words it rests on.`); continue }
        shown.add(need.id)
        const text = (need.description ?? '').trim()
        lines.push(`### Need "${need.label}" (${need.id}), quoted by no word: set quote on the derives relation to the words it rests on${text.includes('?') ? '' : '; it holds no question asked of a person: if you asked anything about it, add the questions and answers word for word'}`, text || '(empty)')
      }
    }
    if (without.length) lines.push('', `Derive from no need: ${without.map((r) => `"${r.label}" (${r.id})`).join(', ')}. Derive each from the need that holds the person's words, or say why it has none.`)
    return { ok: true, text: lines.join('\n') }
  }

  private async dispatch(
    name: string, input: unknown, session: MdFolderSession, before: FolderFiles,
    data: DiagramData, facade: ReturnType<typeof createModelFacade>,
  ): Promise<CallOutcome> {
    let priorTempIds: Map<string, string> | undefined
    try {
      if (name === 'get_model_summary') {
        const metamodel = facade.getMetamodel?.()
        const { types } = (input ?? {}) as { types?: unknown }
        if (types !== undefined) {
          if (!Array.isArray(types) || types.some((t) => typeof t !== 'string')) return { ok: false, text: 'get_model_summary: types must be an array of type or viewpoint ids' }
          const detail = metamodelDetail(metamodel, types as string[])
          return { ok: !!detail.text, text: detail.text || 'get_model_summary: types names nothing' }
        }
        const summary = JSON.stringify({
          radicalVersion: displayVersion(),
          modelFormat: MD_FOLDER_FORMAT_VERSION,
          folder: this.folder,
          nodes: data.nodes.length,
          relations: data.relations.length,
          views: (data.views ?? []).map((view) => ({
            id: view.id, name: view.name, kind: view.kind ?? 'static',
            // An exploration saved as a view: the element it grew from.
            ...(view.kind === 'explore' && view.explore?.start ? { start: view.explore.start } : {}),
            ...(view.folder ? { folder: view.folder } : {}),
            ...(view.edgeStyle ? { edgeStyle: view.edgeStyle } : {}),
            // Keep smart saved with the view; absent, each Studio's default.
            ...(typeof view.continuousLayout === 'boolean' ? { continuousLayout: view.continuousLayout } : {}),
            ...(view.sequenceId ? { sequenceId: view.sequenceId } : {}),
            ...(view.layoutConstraints?.length ? { alignments: view.layoutConstraints } : {}),
          })),
          ...(data.defaultLayoutConstraints?.length ? { allElementsAlignments: data.defaultLayoutConstraints } : {}),
          sequences: (data.sequences ?? []).map((sequence) => ({ id: sequence.id, name: sequence.name, steps: sequence.relationIds.length })),
          presentations: (data.presentations ?? []).map((presentation) => ({
            id: presentation.id,
            name: presentation.name,
            slides: presentation.slides.map((slide) => ({
              id: slide.id, name: slide.name, viewId: slide.viewId ?? null,
              ...(slide.snapshotId ? { milestone: slide.snapshotId } : {}),
              ...(slide.focusNodeIds?.length ? { focus: slide.focusNodeIds } : {}),
            })),
          })),
          milestones: (data.snapshots ?? []).map((milestone) => ({ id: milestone.id, name: milestone.name })),
          metamodel: { id: metamodel?.id, name: metamodel?.name },
          nodeTypes: Object.keys(metamodel?.nodeTypes ?? {}),
          relationTypes: Object.keys(metamodel?.relationTypes ?? {}),
        })
        // The other tools' descriptions point at "the metamodel context
        // message" for property keys and pairing rules; MCP clients get it here,
        // with the modelling rules Studio's chat and Forge follow.
        const rules = `Modelling rules:\n${AI_MODELLING_RULES.map((rule) => `- ${rule}`).join('\n')}`
        return { ok: true, text: `${summary}\n\n${rules}\n\n${buildMetamodelBrief(metamodel)}` }
      }
      if (name === 'get_issues') {
        const mm = facade.getMetamodel?.()
        const issues = mm ? issuesOf(data, mm) : []
        const text = issues.length ? issues.map(formatIssue).join('\n') : 'No issues: the model follows its metamodel.'
        const { concerns = 'full', concept } = (input ?? {}) as { concerns?: unknown; concept?: unknown }
        if (!['full', 'brief', 'none'].includes(concerns as string)) return { ok: false, text: 'get_issues: concerns must be full, brief or none' }
        if (concept !== undefined && typeof concept !== 'string') return { ok: false, text: 'get_issues: concept must be a conceptId' }
        if (concerns !== 'none' && holdsConcerns(mm)) await this.forge.readHub(name)
        return { ok: true, text: [text, ...(concerns === 'none' ? [] : this.openConcerns(data, mm, (await this.checkConfig())?.profile, concerns === 'brief' && concept === undefined, concept))].join('\n') }
      }
      if (name === 'set_project_profile') return await this.setProfile((input as { answers?: unknown } | undefined)?.answers)
      if (name === 'get_selection') return { ok: true, text: await this.selection(facade) }
      if (name === 'get_implementation' || name === 'set_implementation') return await this.implementation(name, input, data)
      if (name === 'get_verification' || name === 'set_verification') return await this.verification(name, input, data)
      if (name === 'get_trace') return await this.trace(input, data)
      if (name === 'review_requirements') return await this.reviewRequirements(input, data)
      if (name === 'get_changes') {
        const { since } = (input ?? {}) as { since?: unknown }
        if (since !== undefined && typeof since !== 'string') return { ok: false, text: 'get_changes: since must be a git branch, tag or commit' }
        // The default base is the one Studio shows: keep its copy fresh.
        return { ok: true, text: (await modelChangesSince(this.folder, ownModel(data), since, { saveBase: since === undefined })).text }
      }
      priorTempIds = new Map(this.tempIds)
      const ctx: ToolRunContext = {
        diagram: facade,
        // A tempId, or an id the model mistyped (nearKnownId), as Studio reads it.
        resolveId: resolveWithNearIds(this.tempIds, facade),
        registerTempId: (tempId, realId) => { this.tempIds.set(tempId, realId) },
        resetTempIds: () => this.tempIds.clear(),
        placeNext: (parentId) => placeNewNode(facade.getNodes(), parentId),
      }
      // While a Forge stage is open, its writes to earlier stages go through a proposal.
      const refused = FORGE_TOOLS.has(name) || ASSAY_TOOLS.has(name) || READ_ONLY.has(name) ? null : this.forge.guard(name, input, ctx)
      if (refused) {
        this.restoreTempIds(priorTempIds)
        return { ok: false, text: refused }
      }
      const metamodelBefore = facade.getMetamodel?.()
      const result: ForgeResult & AssayResult = FORGE_TOOLS.has(name)
        ? await this.forge.call(name, input, ctx, facade)
        : ASSAY_TOOLS.has(name)
          ? await this.assay.call(name, input, ctx, facade)
          : await runTool(name, input, ctx)
      // Assay reads the facade's refusals itself and answers with all of them.
      if (ASSAY_TOOLS.has(name) ? !result.ok : !result.ok || facade.lastError) {
        this.restoreTempIds(priorTempIds)
        if (ASSAY_TOOLS.has(name)) await this.writeAssayStatus()
        return { ok: false, text: ASSAY_TOOLS.has(name) ? result.resultText : facade.lastError ?? result.resultText }
      }
      // A run starting on a folder git saved no base for: the model before it.
      const forgeBase = name === 'forge_start' ? forgeModelBase(ownModel(data).nodes, ownModel(data).relations) : null
      if (READ_ONLY.has(name) || result.readOnly) {
        result.commit?.()
        if (FORGE_TOOLS.has(name)) await this.writeForgeStatus()
        if (ASSAY_TOOLS.has(name)) await this.writeAssayStatus()
        return { ok: true, text: result.resultText + (forgeBase ? await this.saveForgeBase(forgeBase) : '') + (result.afterWrite ? await result.afterWrite() : '') + await this.writeGate(name) + (result.profile ? await this.profileNote(result.profile) : '') }
      }

      let changed = result.data ?? facade.toDiagramData()
      settleGeometry(data, changed)
      settleViewFolds(data, changed)
      const metamodel = facade.getMetamodel?.()
      // A view per element this call made (an element added, a group made)
      // is laid out at once, as Studio does when it is first opened.
      const known = new Set((data.views ?? []).map((v) => v.id))
      const fresh = (changed.views ?? []).filter((v) => v.partOf && !known.has(v.id) && (v.kind ?? 'static') === 'static' && !Object.keys(v.positions ?? {}).length)
      const arranged: DiagramView[] = []
      const notLaidOut: string[] = []
      for (const view of fresh) {
        const laidOut = await this.smartLayout(changed, metamodel, view.id)
        if (laidOut.changed) changed = laidOut.changed
        if (laidOut.ok) arranged.push(view)
        else notLaidOut.push(laidOut.text.replace(/^smart_layout: /, ''))
      }
      const note = freshLayoutNote(arranged, notLaidOut)
      const outcome = await this.commit(session, before, data, changed, metamodel, result.resultText + note, metamodelBefore)
      if (!outcome.ok) {
        this.restoreTempIds(priorTempIds)
        return outcome
      }
      result.commit?.()
      // What the write deleted is built and tested nowhere any more.
      const kept = new Set(changed.nodes.map((n) => n.id))
      outcome.text += await this.removeMappingsOf(data.nodes.filter((n) => !kept.has(n.id) && !originOf(n)))
      // Assay's files beside the model, once the model is on disk.
      if (result.afterWrite) outcome.text += await result.afterWrite()
      if (FORGE_TOOLS.has(name)) await this.writeForgeStatus()
      if (ASSAY_TOOLS.has(name)) await this.writeAssayStatus()
      if (forgeBase) outcome.text += await this.saveForgeBase(forgeBase)
      outcome.text += await this.writeGate(name)
      if (result.profile) outcome.text += await this.profileNote(result.profile)
      // A metamodel tool changed the types: re-advertise the schemas.
      if (this.refreshTools(metamodel)) return { ...outcome, toolsChanged: true }
      return outcome
    } catch (error) {
      if (priorTempIds) this.restoreTempIds(priorTempIds)
      return { ok: false, text: (error as Error).message }
    }
  }

  /** Runs Smart Layout the way Studio does for one view (undefined = All
   *  elements) and returns the laid-out model, or no model when nothing
   *  changes. A view's result goes to its own saved positions, like the
   *  positions Studio keeps per view. */
  private async smartLayout(
    data: DiagramData, metamodel: Metamodel | undefined, viewId: string | undefined, options: CallOptions = {},
  ): Promise<{ ok: boolean; text: string; changed?: DiagramData }> {
    const changed = JSON.parse(JSON.stringify(data)) as DiagramData
    const view = viewId === undefined ? undefined : changed.views?.find((v) => v.id === viewId)
    if (viewId !== undefined && !view) return { ok: false, text: `smart_layout: unknown view id "${viewId}"` }
    const refused = view ? noCanvasLayout('smart_layout', view, byId(changed.nodes), byId(changed.relations)) : null
    if (refused) return { ok: false, text: `${refused}.` }
    // The canvas the view shows: its saved positions over the model's.
    const nodes = byId(view ? (JSON.parse(JSON.stringify(changed.nodes)) as C4Node[]) : changed.nodes)
    for (const [id, pos] of Object.entries(view?.positions ?? {})) {
      const node = nodes[id]
      if (node) Object.assign(node, { x: pos.x, y: pos.y, width: pos.width, height: pos.height })
    }
    // A view never laid out opens on All elements' places, with what lies
    // outside its parent there placed in it, as Studio opens it: both lay
    // it out from the same canvas.
    if (view && (view.kind ?? 'static') === 'static' && !Object.keys(view.positions ?? {}).length) placeOnViewCanvas(nodes, positionsOf(nodes), view, byId(changed.relations))
    const constraints = view ? view.layoutConstraints : changed.defaultLayoutConstraints
    // A row or column set by a tool (align_nodes, grid_nodes) holds from
    // the moment Studio shows the canvas: lined up here too, so that both
    // lay the view out from the same canvas.
    applyAlignments(nodes, viewLayoutInput(view, nodes, byId(changed.relations), constraints))
    const input = viewLayoutInput(view, nodes, byId(changed.relations), constraints)
    if (!Object.keys(input.nodes).length) return { ok: true, text: 'Smart Layout: there are no nodes to lay out.' }
    // Large models take a while: report each step, and stop at the next one
    // once the client has cancelled (or gone away) rather than finish unseen.
    // A view set to "Hierarchical nested tree" is laid out as a tree, as
    // Studio's layout button does on it.
    if (view?.layoutMode === 'tree') return this.treeLayout(changed, nodes, view, input, constraints)
    let step = 0
    const edgeStyle = view?.edgeStyle ?? changed.defaultEdgeStyle ?? 'curved'
    // Auto (the default) tidies the canvas move by move, within Studio's
    // budget (counted in work, so the same view gets the same layout from
    // both); a view set to Ensemble runs the eleven engines and ranks them,
    // as Studio's button does.
    const ensemble = view?.layoutMode === 'ensemble'
    const result = ensemble
      ? await runSmartLayoutCore(input.nodes, input.relations, metamodel, (p) => {
        if (options.signal?.aborted) throw new Error(CANCELLED)
        const count = 'done' in p ? ` ${p.done}/${p.total}` : ''
        options.onProgress?.({ progress: ++step, message: `Smart Layout: ${p.phase}${count}` })
      }, { alignments: input.alignments, edgeStyle })
      : (() => {
        options.onProgress?.({ progress: ++step, message: 'Smart Layout: tidying' })
        if (options.signal?.aborted) throw new Error(CANCELLED)
        return runTidyLayout(input.nodes, input.relations, { alignments: input.alignments, edgeStyle, metamodel, pinned: options.around?.length ? pinnedNodeIds(constraints) : [], around: options.around, budget: TIDY_BUDGET, frames: [...input.frames] })
      })()
    if (options.signal?.aborted) return { ok: false, text: CANCELLED }
    if (!result.candidates.length) return { ok: false, text: 'Smart Layout: no candidate produced a result.' }
    if (result.keptCurrent) {
      // A view laid out for the first time keeps the places it has as its own.
      if (view && !Object.keys(view.positions ?? {}).length) {
        view.positions = viewCanvasPositions(view, nodes, positionsOf(nodes), viewDrawnIds(view, nodes, byId(changed.relations)))
        return { ok: true, changed, text: `Smart Layout (${view.name}): nothing left to tidy; the view keeps its places.` }
      }
      const where = view ? ` (${view.name})` : ''
      return { ok: true, text: ensemble ? `Smart Layout${where}: the current layout already scores best; nothing changed.` : `Smart Layout${where}: nothing left to tidy.` }
    }
    applyLayoutPositions(nodes, result.winner.positions, input)
    // Round a selection, a frame Tidy kept as it was (pinned, or out of its reach) keeps its size too.
    resizeParentsBottomUp(nodes, input, !ensemble && options.around?.length ? keptFrames(input.nodes, result.winner.positions, input.frames) : undefined)
    // The whole view was arranged: pins (elements a Studio user dropped
    // after a drag) go with the old places. Round a selection the pinned
    // elements stayed where they are, so their pins stay.
    const unpins = ensemble || !options.around?.length
    const unpinned = unpins ? pinnedNodeIds(constraints).length : 0
    if (unpins) {
      if (view) view.layoutConstraints = view.layoutConstraints?.filter((c) => c.type !== 'pin')
      else changed.defaultLayoutConstraints = changed.defaultLayoutConstraints?.filter((c) => c.type !== 'pin')
    }
    // The refit knows nothing of the alignments; put them back (round what is still pinned).
    applyAlignments(nodes, viewLayoutInput(view, nodes, byId(changed.relations), view ? view.layoutConstraints : changed.defaultLayoutConstraints))
    // All elements writes the nodes themselves (settleGeometry then syncs
    // defaultPositions); a view keeps its own positions.
    if (view) view.positions = viewCanvasPositions(view, nodes, positionsOf(nodes), viewDrawnIds(view, nodes, byId(changed.relations)))
    const before = result.baseline
    const after = result.winner.metrics
    // Tidy's moves and cost parts, the numbers Studio's notice gives.
    const tidied = (result as { tidy?: TidyReport }).tidy
    const done = tidied ? tidySummary(tidied) : `${result.winner.name}; crossings ${before.crossings} -> ${after.crossings}, overdraws ${before.overdraws} -> ${after.overdraws}`
    return {
      ok: true,
      changed,
      text: `Smart Layout${view ? ` (${view.name})` : ''}: ${done}.${unpinned ? ` Unpinned ${unpinned} element${unpinned === 1 ? '' : 's'}.` : ''}`,
    }
  }

  /** Tree Layout of a view whose layout mode is "tree": the same engine and
   *  refit as Studio's (applyTreeLayout, fitAndSeparateBottomUp). */
  private async treeLayout(
    changed: DiagramData, nodes: Record<string, C4Node>, view: NonNullable<DiagramData['views']>[number],
    input: ReturnType<typeof viewLayoutInput>, constraints: LayoutConstraint[] | undefined,
  ): Promise<{ ok: boolean; text: string; changed?: DiagramData }> {
    const positions = await applyTreeLayout(input.nodes, input.relations)
    applyLayoutPositions(nodes, positions, input)
    fitAndSeparateBottomUp(nodes, input)
    const unpinned = pinnedNodeIds(constraints).length
    view.layoutConstraints = view.layoutConstraints?.filter((c) => c.type !== 'pin')
    applyAlignments(nodes, viewLayoutInput(view, nodes, byId(changed.relations), view.layoutConstraints))
    view.positions = viewCanvasPositions(view, nodes, positionsOf(nodes), viewDrawnIds(view, nodes, byId(changed.relations)))
    return {
      ok: true,
      changed,
      text: `Tree Layout (${view.name}): the view is set to a hierarchical nested tree, so it was laid out as one.${unpinned ? ` Unpinned ${unpinned} element${unpinned === 1 ? '' : 's'}.` : ''}`,
    }
  }

  /** Validates `changed` against the metamodel and writes the files that
   *  differ from `before`, unless the folder changed in the meantime.
   *  `metamodelBefore` is the metamodel before the call: a change of it that
   *  breaks what the model holds is made, and the agent is told what it
   *  breaks, as Studio lists it before it asks. */
  private async commit(
    session: MdFolderSession, before: FolderFiles, data: DiagramData, changed: DiagramData,
    metamodel: Metamodel | undefined, resultText: string, metamodelBefore?: Metamodel,
  ): Promise<CallOutcome> {
    checkData(changed)
    if (!metamodel) throw new Error('Model has no metamodel')
    // Compared with the metamodel the model had, so a narrowed one is
    // heard of (compared with the new one, nothing was new).
    const retyped = !!metamodelBefore && JSON.stringify(metamodelBefore) !== JSON.stringify(metamodel)
    const previous = new Set(issuesOf(data, retyped ? metamodelBefore! : metamodel).map((issue) => issue.id))
    const fresh = issuesOf(changed, metamodel).filter((issue) => !previous.has(issue.id))
    const newError = retyped ? undefined : fresh.find((issue) => issue.severity === 'error')
    if (newError) return { ok: false, text: newError.message }
    // Warnings do not stop a write (a machine is incomplete while it is being
    // built), but the agent hears about the ones its change brought in.
    const warnings = retyped ? fresh : fresh.filter((issue) => issue.severity === 'warning')
    const list = `${warnings.slice(0, MAX_WARNINGS).map((issue) => `\n- ${issue.message}`).join('')}${warnings.length > MAX_WARNINGS ? `\n- …and ${warnings.length - MAX_WARNINGS} more` : ''}`
    const warned = !warnings.length ? ''
      : retyped ? ` Warning: the metamodel change brings in ${warnings.length} ${warnings.length === 1 ? 'issue' : 'issues'} (fix them or change the metamodel back, see get_issues):${list}`
      : ` New warnings (fine while you are still building; fix them before you finish, see get_issues):${list}`
    const words = await this.wordsBroughtIn(data, changed, metamodel)
    const wordList = `${words.slice(0, MAX_WARNINGS).map((f) => `\n- ${f.message}${f.severity === 'error' ? ' (an error in radical check)' : ''}`).join('')}${words.length > MAX_WARNINGS ? `\n- …and ${words.length - MAX_WARNINGS} more` : ''}`
    const checkText = await this.checkBroughtIn(data, changed, metamodel)
    const wordsText = words.length ? ` The person's words, as radical check reads them, after this change (correct the requirement, its quote or its scenario; review_requirements shows them side by side):${wordList}` : ''
    // Each element's file where the folder has it (the session keeps them
    // too; here so that the files named as changed are the ones written).
    const next = keepMdFolderPaths(before, serializeToMdFolderWithPaths(changed).files)
    // Preserve the user's manifest prose/name. The format codec only needs
    // to rewrite model-owned sidecars and node Markdown.
    next['radical.md'] = before['radical.md']
    const paths = [...new Set([...Object.keys(before), ...Object.keys(next)])]
      .filter((path) => before[path] !== next[path]
        && (path in next || isOwnedMdFolderFile(path, before[path])))
      .sort()
    if (!paths.length) return { ok: true, text: `${resultText} No files changed.${warned}${wordsText}` }
    // Studio (or an editor, git) may have written the folder since this call
    // read it: the change is merged with that edit rather than written over it.
    const write = await session.write(next, mergeMdFolderFiles)
    // The cache keeps up with what was written, before the call ends.
    await session.cacheWritten()
    if (!write.ok) return { ok: false, text: `The folder changed while this call ran and does not read as a model (${write.conflict.join(', ')}); no files written. Fix the file, then try again.` }
    await this.markAgentWriting()
    const notices = write.merged ? mergeNotices(write.merged, { ours: 'by this call', theirs: 'in the folder meanwhile' }) : []
    const merged = write.merged
      ? ` Merged with edits made in the folder while the call ran (${write.merged.changed.join(', ')})${write.merged.conflicts.length ? `; where both changed the same value the folder's was kept: ${write.merged.conflicts.join('; ')}. Check them with search_model` : ''}${notices.length ? `; ${notices.join('; ')}` : ''}.`
      : ''
    const revision = createHash('sha256').update(paths.map((path) => `${path}\0${next[path] ?? ''}`).join('\0')).digest('hex').slice(0, 12)
    // One relation made is named by id; several (an Assay plan, a Forge stage) are counted, not one of them named as if it were the only one.
    const created = changed.relations.filter((relation) => !data.relations.some((old) => old.id === relation.id))
    const madeText = created.length === 1 ? ` Relation ID: ${created[0].id}.` : created.length > 1 ? ` ${created.length} relations created.` : ''
    return { ok: true, text: `${resultText}${madeText} Changed: ${paths.join(', ')}. Revision: ${revision}.${merged}${warned}${wordsText}${checkText}` }
  }

  /** What a change did to radical check (the implementation left out, with
   *  the folder's check.json or the strict gate): the findings it brought in
   *  and those gone, told apart during a Forge run by what a later stage
   *  fills (changeFeedback). The metamodel's issues and the person's words
   *  are said above, so left out here. */
  private async checkBroughtIn(data: DiagramData, changed: DiagramData, metamodel: Metamodel): Promise<string> {
    const config = await this.checkConfig()
    const found = (d: DiagramData) => forgeModelCheck({ ...d, metamodel }, config).found
      .filter((f) => ruleBehind(f) !== 'metamodel' && !WORD_RULES.has(ruleBehind(f)))
    const stages = this.forge.feedbackStages()
    const text = formatChangeFeedbackBrief(changeFeedback(found(data), found(changed), stages), !!stages)
    return text ? `\n${text}` : ''
  }

  /** What a change brings in of the rules about the person's words (a quote
   *  the need does not hold, a value lost on the way to the requirement or
   *  its scenario, an example no scenario holds): the findings it has that
   *  the model before it had not, without the rules check.json turns off. */
  private async wordsBroughtIn(data: DiagramData, changed: DiagramData, metamodel: Metamodel): Promise<Array<{ rule: string; severity: string; message: string }>> {
    if (!metamodel.nodeTypes.need || !metamodel.nodeTypes.requirement) return []
    let off = new Set<string>()
    try {
      const config = parseCheckConfig(await readFile(join(this.folder, CHECK_CONFIG_FILE), 'utf8'))
      off = new Set(Object.entries(config.rules ?? {}).filter(([id, setting]) => WORD_RULES.has(id) && (setting === 'off' || (typeof setting === 'object' && setting !== null && (setting as { severity?: unknown }).severity === 'off'))).map(([id]) => id))
    } catch { /* no check.json: every rule on */ }
    const findings = (d: DiagramData) => wordFindings({ nodes: byId(d.nodes), relations: byId(d.relations), metamodel }, off)
    // A finding is the same one by its rule, what it is about and what it
    // says, or, when it names values or parts, by each of them: one that
    // only names fewer (a value corrected, a part quoted) is not new. The
    // model before is read with the names the change gives, so a rename
    // brings in nothing.
    const place = (f: { rule: string; nodeId?: string; relationId?: string }) => `${f.rule}\0${f.nodeId ?? ''}\0${f.relationId ?? ''}`
    const keys = (f: { rule: string; message: string; nodeId?: string; relationId?: string; about?: string[] }) => f.about?.length ? f.about.map((a) => `${place(f)}\0${a}`) : [`${place(f)}\0${f.message}`]
    const before = new Set(findings(withLabelsOf(data, changed)).flatMap(keys))
    return findings(changed).filter((f) => keys(f).some((k) => !before.has(k)))
  }

  /** Tell Studio, open on the folder, that an agent is writing it: it holds
   *  its own saves until the agent pauses (agentActivity). */
  private async markAgentWriting(): Promise<void> {
    try {
      await writeEditorStateFile(this.folder, AGENT_ACTIVITY_FILE, serializeAgentActivity(this.clientName(), Date.now(), displayVersion()))
    } catch {
      // Only a courtesy to Studio; the model is written.
    }
  }

  private restoreTempIds(previous: Map<string, string>): void {
    this.tempIds.clear()
    for (const [temp, real] of previous) this.tempIds.set(temp, real)
  }
}

/** Where the nodes are, by id. */
function positionsOf(nodes: Record<string, C4Node>): Record<string, NodePosition> {
  return Object.fromEntries(Object.values(nodes).map((node): [string, NodePosition] =>
    [node.id, { x: node.x, y: node.y, width: node.width, height: node.height }]))
}

/** A model with the labels another version gives its elements. */
function withLabelsOf(data: DiagramData, named: DiagramData): DiagramData {
  const labels = new Map(named.nodes.map((n) => [n.id, n.label]))
  return { ...data, nodes: data.nodes.map((n) => labels.has(n.id) && labels.get(n.id) !== n.label ? { ...n, label: labels.get(n.id)! } : n) }
}
