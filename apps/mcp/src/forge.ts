// ─── Radical Forge over MCP ─────────────────────────────────────────────────
// Studio's Forge wizard (RadicalForgeModal.tsx) calls its own provider for
// every step. Here the MCP client's model is the one that thinks, so each
// forge_* tool hands it what the wizard would have sent its provider — the
// same stage prompts, clarifying-question prompt, Hub candidates and wireframe
// prompt from @radical/common/ai/forge — and keeps the run's state: the need,
// the answers, the stage summaries and what each stage added (so Regenerate
// replaces it). The client builds the model with the ordinary catalogue tools.
//
// One run per server; forge_start begins a new one. The run lives in memory:
// after a restart, forge_start with the run's needId starts over from the
// same need.
//
// Each stage's elements are filed into the run's view structure, which the
// client asks the user for before forge_start: Radical (views of the
// metamodel's viewpoints in the folders Conceptual, Logical and Governance,
// made as they fill) or the layer canvases. On a canvas they get a place
// beside what the view already shows, and the client is told to ask the user
// how to arrange them (forge_arrange).
//
// A stage may close gaps in earlier stages (see the gaps block of the stage
// prompts), but only by proposing it: forge_propose_refinement checks the
// proposal and returns exactly what it would write, the agent asks the user,
// and forge_answer_refinement applies it if they accept. While a stage is
// open, guard refuses the catalogue tools' direct writes to earlier stages
// (and every write while a proposal waits for its answer). The run keeps the
// model as it was before each stage, so forge_complete_stage reports what
// the stage refined beside the gaps left, and Regenerate undoes the previous
// attempt's refinements as well as its additions.

import { fullScopeAnswers, PROFILE_GROUP, whyOff, type ScopeAnswers } from '@radical/common/concernScope'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  FORGE_ARRANGEMENTS,
  FORGE_STAGES,
  FORGE_VIEW_NAMES,
  PROPOSAL_INPUT_PROPERTIES,
  RADICAL_FOLDERS,
  acceptedRefinements,
  applyProposal,
  arrangeForgeGroup,
  buildClarifyPrompt,
  buildForgeStagePrompt,
  buildPriorStagesBlock,
  buildWireframePrompt,
  defaultForgeStructure,
  describeForgeStructure,
  dropEmptyForgeViews,
  openForgeStageViews,
  describeProposal,
  describeRefinement,
  fileIntoForgeViews,
  forgeArrangeGroups,
  forgeGaps,
  bindUnboundConcerns,
  buildConcernsBlock,
  concernBindTargets,
  decidedConcern,
  type DecidedConcern,
  formatClarificationAnswers,
  formatForgeGaps,
  formatProposal,
  idsAddedSince,
  modelIdsOf,
  needLabelFromDescription,
  describeForgeLanguages,
  forgeLanguageRules,
  FORGE_MODEL_LANGUAGE,
  type ForgeLanguages,
  outermostNodes,
  parseProposal,
  radicalViewpoints,
  refinementGuard,
  rejectRefinements,
  snapshotOf,
  stageRefinements,
  type ClarifyStageQuestion,
  type FiledNodes,
  type ForgeArrangement,
  type ForgeProposal,
  type ForgeRefinement,
  type ForgeStageId,
  type ForgeStructure,
  type ModelIds,
  type ModelSnapshot,
  forgeModelCheck,
  formatForgeCheck,
  type FeedbackStages,
  planHubCheck,
  HUB_CHECK_STAGE,
  buildHubCheckPrompt,
  hubCandidates,
  groupsToAsk,
  pickedByRules,
  decideHubCheck,
  settledConcernsLine,
  bringsProposed,
  notNeededAdrOf,
  notNeededConcernsAdr,
  NOT_NEEDED_LABEL,
  concernAnswersOf,
  concernQuestionLines,
  emptyHubCheckState,
  type HubCheckState,
  PRIMARY_TYPE_IDS_FOR_STAGE,
} from '@radical/common/ai/forge'
import type { CheckConfig } from '@radical/common/check'
import { currentNeedText, fragmentWords, quoteFound, quoteFragments } from '@radical/common/check'
import { buildMetamodelBrief } from '@radical/common/ai/metamodelContext'
import type { ModelFacade } from '@radical/common/ai/modelFacade'
import { AI_MODELLING_RULES, buildContextMessage } from '@radical/common/ai/systemPrompt'
import type { ToolDef, ToolResult, ToolRunContext } from '@radical/common/ai/tools'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'
import type { Metamodel } from '@radical/common/metamodel'
import { runPipeline } from '@radical/common/viewPipeline'
import { buildGherkinFiles } from '@radical/common/formats/exportGherkin'
import { docToConcept, type HubRadicalDoc } from '@radical/common/hubFormat'
import { alreadyProposed, answersProblem, bindProblem, buildConcernInsert, concernPacks, coverWithDecision, decisionStatus, decisionText, isConcernPack, leftToCheck, unanswered, type ConcernPack } from '@radical/common/concerns'
import { sanitizeWireframeSvg } from '@radical/common/wireframe'
import type { ForgeRunStatus } from '@radical/common/formats/forgeRunStatus'
import { checkedHub, hubKnown, hubNote, type HubReading } from '@radical/common/hubReader'
import type { ProjectHub } from '@radical/node-files/projectHub'
import { createBatchPlacer } from '@radical/layout/geometry'

/** The stages only the user leaves out of a run over MCP (forge_skip_stage
 *  with their words in the need). */
const ONLY_THE_USER_SKIPS: ReadonlySet<ForgeStageId> = new Set(['c4', 'review'])
/** At most this many characters of the model in a stage's brief over MCP
 *  (an index of it past that; search_model reads the rest), so that a
 *  brief stays under what Claude Code takes whole (FORGE_BRIEF_MAX_CHARS)
 *  and a run's briefs leave the agent's context room. */
export const FORGE_BRIEF_CONTEXT_CHARS = 8_000
/** What a stage's brief stays under: about 25k tokens, as Claude Code
 *  saves a longer tool result to a file. */
export const FORGE_BRIEF_MAX_CHARS = 45_000

const STAGE_IDS = FORGE_STAGES.map((stage) => stage.id)

/** The whole flow, for forge_start's answer and the `forge` prompt. */
export const FORGE_PROCEDURE = [
  'Radical Forge turns a free-text description into EARS requirements, a domain model, fitness functions,',
  'Gherkin scenarios, state machines, processes, UI mockups and a C4 model, one reviewed stage at a time, and',
  'ends with a review of the whole model, in this order:',
  FORGE_STAGES.map((stage) => `${stage.title} (${stage.id})`).join(' → ') + '.',
  '1. Before anything is modelled, ask the user, first:',
  '   - Which language to talk in, and which language to write the model in. Offer the language the description is',
  `     written in for the talk and ${FORGE_MODEL_LANGUAGE} for the model as the defaults.`,
  '   Then ask for the view structure of the run, and offer:',
  '   - Radical (the default): a view of each of the metamodel\'s viewpoints, in the folders Conceptual, Logical and',
  '     Governance as in radical.tools\' own model, each made once something lands in it. List the viewpoints by',
  '     folder (radicalViewpoints below) and ask whether to leave any out.',
  `   - Layer canvases: ${Object.values(FORGE_VIEW_NAMES).join(', ')}, which list the elements a stage adds.`,
  '   Then forge_start with the description, or the id of an existing need, and the languages and views as the',
  '   user chose. The description is kept in the model as a need. From then on talk to the user in the one language',
  '   and write the model in the other.',
  '2. For each stage, in order:',
  '   a. forge_clarify: read it and ask the user the clarifying questions it calls for, if any. Wait for the answers.',
  '   b. forge_generate with those answers. It returns the stage task:',
  '      carry it out with the model tools (add_node, add_relation, update_node, search_model, …).',
  '      A stage may also close gaps in earlier stages within the description (a requirement or scenario a',
  '      process shows is missing, a wrong name), but only by proposing it: forge_propose_refinement returns',
  '      exactly what it would write; show the user that, ask whether to add it (they may reply), wait for',
  '      the answer and pass it to forge_answer_refinement. Writing to earlier stages directly is refused.',
  '   c. get_issues, and fix what the stage broke (a state machine without an initial state, an unreachable',
  '      state, …). Then forge_complete_stage with a short summary of what you created, refined and why. It',
  '      also lists the gaps the model has now; the next stage gets them.',
  '   d. Show the user what the stage added and ask them: keep its new elements in a row, a column or a grid',
  '      on their view? Run Smart Layout on that view? Do what they choose with forge_arrange. Then ask whether',
  '      to continue, regenerate the stage (forge_generate with regenerate: true, which first removes what the',
  '      stage added) or finish here (forge_skip_stage for the stages left, with the user\'s reason; C4 model and',
  '      Review only with their words, recorded in the need, in userWords). Never leave a stage out on your own',
  '      for length or cost: each stage\'s brief fits whole, and C4 and Review run unless the user asks otherwise.',
  '   e. Before the C4 stage and after it, forge_hub_check (C4, and the stages after it, wait for it): what the',
  '      model needs from the Hub\'s concern packs. The stages before C4 model what the system does; the Hub is',
  '      checked when it comes to how it is built. It',
  '      lists the packs the model raises, the five questions of the project profile and the other packs: ask the',
  '      user the questions of the profile, unless check.json holds it (propose answers from the description, quoting',
  '      it), and propose the other packs the system plainly needs, with reasons; call it with scope and propose to',
  '      see which packs the profile switches on, confirm them with the user, and call it with apply: true to bring',
  '      them in and keep the profile in check.json. A pack brought in',
  '      before the elements it is about comes in unbound; the C4 stage links it.',
  '   After the mockups stage, offer to draw the wireframes (forge_wireframe). The C4 stage links the',
  '   concern packs\' decisions to the elements they are about; forge_complete_stage binds any it left unbound.',
  '   Completing the Review stage checks the whole model with its check.json, as radical check does, the',
  '   implementation left out (test results, the tests bound to scenarios, measurements): go through what it',
  '   lists one finding at a time, fixing each or saying why it does not apply, the open concerns too (forge_hub_check,',
  '   or forge_import_hub_concept with the answers the description gives), and call get_issues again. The run ends',
  '   with a model that passes its check.json; tell the user what came of each finding.',
  '3. forge_finish: what each stage added, whether the model passes its check.json, and the Gherkin .feature',
  '   files of the scenarios.',
].join('\n')

const stageEnum = { type: 'string', enum: STAGE_IDS }

export const FORGE_TOOL_DEFS: ToolDef[] = [
  {
    name: 'forge_start',
    description: 'Start a Radical Forge run (replacing any earlier run): turn a free-text system description into requirements, a domain model, fitness functions, Gherkin scenarios, state machines, processes, mockups and a C4 model in reviewed stages that also fill gaps in the ones before, then a review of the whole model. Stores the description as a `need` node (or uses an existing need) and explains the steps. Ask the user first which languages to talk and model in (languages), then for the view structure (views).',
    inputSchema: {
      type: 'object',
      properties: {
        description: { type: 'string', description: 'The system in plain language: who uses it, what it does, the main flows and constraints. With needId, replaces that need\'s text.' },
        needId: { type: 'string', description: 'Start from an existing `need` node instead (find them with search_model: LIST NODES WHERE type = "need").' },
        languages: {
          type: 'object',
          description: 'The languages the user chose for the run.',
          properties: {
            conversation: { type: 'string', description: 'The language to talk to the user in, e.g. "Polish". Omit for the language the description is written in.' },
            model: { type: 'string', description: `The language to write the model's labels, descriptions and texts in, e.g. "English". Omit for ${FORGE_MODEL_LANGUAGE}.` },
          },
          additionalProperties: false,
        },
        views: {
          type: 'object',
          description: 'The view structure the user chose. Omit for the default: Radical when the metamodel has viewpoints, unless the model already has the layer canvases of a run.',
          properties: {
            structure: { type: 'string', enum: ['radical', 'layers'], description: `radical: a view of each viewpoint in the folder radical.tools' own model keeps it in (${[...new Set(Object.values(RADICAL_FOLDERS))].join(', ')}), made once it shows something; layers: the canvases ${Object.values(FORGE_VIEW_NAMES).join(', ')}.` },
            viewpoints: { type: 'array', items: { type: 'string' }, description: 'With radical: the ids of the viewpoints to have views of. Omit for every viewpoint the radical model has a folder for.' },
          },
          required: ['structure'],
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'forge_clarify',
    description: 'Before generating a Forge stage: returns what to clarify with the user first. Ask the user, then call forge_generate with the answers. (Concern packs come with forge_hub_check, before the C4 stage and after it.)',
    inputSchema: {
      type: 'object',
      properties: {
        stage: { ...stageEnum, description: 'The next stage of the run, or one already generated (to regenerate it with new answers).' },
      },
      required: ['stage'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_generate',
    description: 'Begin a Forge stage: returns the stage task (rules, metamodel, current model, prompt) to carry out with the model tools, then call forge_complete_stage. regenerate: true first removes everything the stage added last time.',
    inputSchema: {
      type: 'object',
      properties: {
        stage: stageEnum,
        answers: {
          type: 'array',
          description: 'The user\'s answers to your clarifying questions. Leave out questions the user skipped.',
          items: {
            type: 'object',
            properties: { question: { type: 'string' }, answer: { type: 'string' } },
            required: ['question', 'answer'],
            additionalProperties: false,
          },
        },
        regenerate: { type: 'boolean', description: 'Required to run a stage again: removes what its previous run added first.' },
      },
      required: ['stage'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_complete_stage',
    description: 'Finish the Forge stage begun with forge_generate: records your summary (later stages get it) and reports what the stage added. Completing the Review stage also checks the whole model with the folder\'s check.json, the implementation left out, and lists what fails: fix every finding before forge_finish.',
    inputSchema: {
      type: 'object',
      properties: {
        stage: stageEnum,
        summary: { type: 'string', description: '1-3 sentences: what you created and why.' },
      },
      required: ['stage', 'summary'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_propose_refinement',
    description: 'While a Forge stage is open: propose adding to or correcting what an earlier stage made. Writes nothing: checks that the changes would apply and returns exactly what they write, for you to show the user and ask whether to add it. Then call forge_answer_refinement with their answer. One finding per proposal.',
    inputSchema: {
      type: 'object',
      properties: { stage: { ...stageEnum, description: 'The open stage.' }, ...PROPOSAL_INPUT_PROPERTIES },
      required: ['stage', 'reason', 'changes'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_answer_refinement',
    description: 'The user\'s answer to the proposal forge_propose_refinement returned: accept applies all of its changes, otherwise nothing is written. Pass their reply too, if they gave one; follow it.',
    inputSchema: {
      type: 'object',
      properties: {
        stage: stageEnum,
        proposal: { type: 'string', description: 'The proposal\'s id, as forge_propose_refinement returned it.' },
        accept: { type: 'boolean', description: 'true when the user wants it added.' },
        reply: { type: 'string', description: 'What the user said about it, in their words, if anything.' },
      },
      required: ['stage', 'proposal', 'accept'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_arrange',
    description: 'After a completed Forge stage, as the user chose: keep the stage\'s new elements in a row, a column or a grid on the canvas views of the run that show them, and/or run Smart Layout on those views. Ask the user first.',
    inputSchema: {
      type: 'object',
      properties: {
        stage: stageEnum,
        align: { type: 'string', enum: FORGE_ARRANGEMENTS, description: 'row and column keep the elements in the order they were created; grid fills a landscape grid row by row. Every later layout keeps it.' },
        smartLayout: { type: 'boolean', description: 'Run Smart Layout on the views the stage added to, after aligning.' },
      },
      required: ['stage'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_wireframe',
    description: 'Low-fi wireframe of a `mockup` node. Without svg: returns the drawing brief built from the requirements, scenarios and screens around it. With svg: stores that wireframe on the mockup.',
    inputSchema: {
      type: 'object',
      properties: {
        mockupId: { type: 'string' },
        svg: { type: 'string', description: 'The wireframe: one <svg> element following the brief\'s output rules.' },
      },
      required: ['mockupId'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_import_hub_concept',
    description: 'Import a Hub concern pack (get_issues lists the concerns the model has not settled, with the pack to import) with the user\'s answers to its questions and the elements to bind it to: it brings the requirements, ADR, fitness functions and scenarios those answers pick, the ADR and fitness functions constraining each element and each element satisfying the requirements. Ask the user the questions first; do not answer them yourself.',
    inputSchema: {
      type: 'object',
      properties: {
        conceptId: { type: 'string', description: 'A Hub concept id, e.g. from forge_clarify\'s candidates or a concern get_issues lists.' },
        answers: { type: 'object', additionalProperties: { type: 'string' }, description: 'By question key, the user\'s answers: for a question with options, the option\'s value. Unanswered questions take their default; one without a default is the user\'s own choice, and left out the decision comes in as proposed.' },
        bindTo: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: 'For a concern pack: the id of the element it settles the concern for, or a list of them, such as those get_issues suggests (a system settles what it contains). Leave it out to import the pack unbound, before the elements exist; radical check reports it as concern-unbound until it is bound.' },
      },
      required: ['conceptId'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_hub_check',
    description: 'Before the C4 stage (once the stages before it are done or left out; C4 waits for it) and after C4 (the stages after it wait): what the model needs from the Hub\'s concern packs. The stages before C4 model what the system does and are not checked. Called bare, it lists the packs the model raises (their trigger finds elements no decision settles), the project profile\'s five questions when the model\'s check.json has no answers to them, and the other packs to propose from: ask the user the profile (propose answers from the description) and propose the other packs this system plainly needs, with reasons. Called with scope and propose, it says which packs the profile switches on, with their questions, for the user to confirm. With apply: true it brings in those kept (keep, by default the ones that are on; answers per pack), bound where they apply or unbound until the C4 stage binds them, saves the profile to check.json, and records the raised packs that are on and left out as not needed in the one ADR "Concerns not needed".',
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'object', additionalProperties: { type: 'object', additionalProperties: { type: 'string' } }, description: 'The answers to the project profile the user confirmed: { "project": { "SIZE": "team", "USERS": "public" } }. A question left out takes its default.' },
        propose: { type: 'array', items: { type: 'string' }, description: 'Ids of other packs (not raised by the model) the user agreed the system needs.' },
        keep: { type: 'array', items: { type: 'string' }, description: 'With apply: the pack ids to bring in; by default those the profile switches on.' },
        answers: { type: 'object', additionalProperties: { type: 'object', additionalProperties: { type: 'string' } }, description: 'With apply: the answers to each kept pack\'s own questions, by pack id then key (option values); a question left out takes what the profile proposes, or its default.' },
        apply: { type: 'boolean', description: 'Bring in the packs kept, save the profile and record what is left out.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'forge_skip_stage',
    description: 'Leave stages of the Forge run out, with why: a system of this size does not need them (a back end without screens needs no mockups; one whose entities have no real lifecycle no state machines). Any stages not begun (or begun with nothing added), in one call; also the stages left when the user chooses to finish early; the later stages then run without them, and forge_finish and Studio\'s view of the run name them with the reason. Clarifying or generating a skipped stage later runs it after all. C4 model and Review are left out only when the user asks: pass their words in userWords, as the run\'s need records them.',
    inputSchema: {
      type: 'object',
      properties: {
        stages: { type: 'array', items: { type: 'string', enum: STAGE_IDS }, description: 'The stages to leave out.' },
        reason: { type: 'string', description: 'Why, in one sentence the user reads.' },
        userWords: { type: 'string', description: 'For C4 model or Review: the user\'s own words asking to finish without them, as recorded word for word in the run\'s need (ask them, add the question and their answer to the need with update_node, then quote the answer here). Only the user leaves these out.' },
      },
      required: ['stages', 'reason'],
      additionalProperties: false,
    },
  },
  {
    name: 'forge_finish',
    description: 'End the Forge run: what each stage added, which were skipped (with forge_skip_stage) and which not run, whether the model passes its check.json (the implementation left out) and what still fails, and the Gherkin .feature files built from the scenarios in the model. Refused while a stage is open (complete it with forge_complete_stage first), a proposed refinement waits for the user\'s answer, or a stage has neither run nor been left out with forge_skip_stage.',
    inputSchema: {
      type: 'object',
      properties: {
        gherkinDir: { type: 'string', description: 'Write the .feature files to this folder (absolute, or relative to the server\'s working directory). Omit to get their contents back instead.' },
      },
      additionalProperties: false,
    },
  },
]

export const FORGE_TOOLS = new Set(FORGE_TOOL_DEFS.map((tool) => tool.name))
/** Forge tools that never write the folder. */
export const FORGE_READ_ONLY = new Set(['forge_clarify'])

/** One forge_* call's result. `commit` updates the run once the call's
 *  changes are on disk, so a refused write leaves the run as it was. */
export interface ForgeResult extends ToolResult {
  readOnly?: boolean
  /** The model to write, when the call changed more than the facade knows. */
  data?: DiagramData
  /** The project profile the user confirmed, for the model's check.json. */
  profile?: ScopeAnswers
  commit?: () => void
}

interface StageState {
  status: 'generating' | 'done'
  /** The model's ids when the stage began. */
  before: ModelIds
  /** The model when the stage began, to find what it did to earlier stages. */
  snapshot: ModelSnapshot
  /** The views made for the stage before it began (openForgeStageViews). */
  opened: string[]
  /** What the stage added; set when it is completed. */
  added?: ModelIds
  /** What it did to earlier stages, as the user accepted; set when it is
   *  completed. */
  refinements?: ForgeRefinement[]
  /** Ids of the nodes and relations its accepted proposals added. */
  proposed: Set<string>
  /** What its accepted proposals wrote, as applyProposal lists it: only
   *  that is the stage's refinement, not an edit someone else made in the
   *  meantime. */
  accepted: ForgeRefinement[]
  /** The proposal waiting for the user's answer. */
  pending?: { id: string; proposal: ForgeProposal }
  /** How many proposals it made, and how many the user declined. */
  proposals: number
  declined: number
  summary?: string
  clarifications?: string
}

interface ForgeRun {
  description: string
  needId?: string
  needLabel?: string
  /** A stage's brief gave the modelling rules in full: the later ones point
   *  at them (get_model_summary repeats them). */
  rulesGiven?: boolean
  startedAt: string
  /** forge_finish was called. */
  finished?: boolean
  /** The concern packs the Requirements stage imported (unbound until C4). */
  concerns: DecidedConcern[]
  /** The view structure the user chose. */
  structure: ForgeStructure
  /** The languages the user chose: to talk in, and to write the model in. */
  languages: ForgeLanguages
  clarified: Set<ForgeStageId>
  stages: Partial<Record<ForgeStageId, StageState>>
  /** The stages the agent left out (forge_skip_stage), with why. */
  skipped: Map<ForgeStageId, string>
  /** What the Hub checks decided: the groups' scope answers, the packs decided. */
  hub: HubCheckState
  /** The two Hub checks of a run: before the C4 stage and after it (hubCheckFollows). */
  hubChecked: { beforeC4: boolean; afterC4: boolean }
}

/** The packs of the project's Hub, as last read for a call. */
interface Catalogue {
  reading: HubReading
  /** The documents of the packs, for bringing one in. */
  docs: Map<string, HubRadicalDoc>
}

/** The tools that compare the model with the Hub's packs, and of them those
 *  that may bring one in. */
const ASKS_HUB = new Set(['forge_complete_stage', 'forge_hub_check', 'forge_import_hub_concept', 'forge_finish', 'get_issues', 'set_project_profile'])
const BRINGS_IN = new Set(['forge_hub_check', 'forge_import_hub_concept'])

/** Gap between the existing model and an imported Hub concept. */
const IMPORT_GAP = 120

const ok = (resultText: string, extra: Partial<ForgeResult> = {}): ForgeResult => ({ ok: true, resultText, ...extra })
const fail = (resultText: string): ForgeResult => ({ ok: false, resultText })
const alreadyDecided = (pack: string, adr: C4Node): string => `The model has the decision of ${pack} already: ADR "${adr.label}" (${adr.id}), so the pack is not brought in again and its answers stay.`

const stageTitle = (id: ForgeStageId): string => FORGE_STAGES.find((stage) => stage.id === id)!.title

function countByType(nodes: Record<string, C4Node>, ids: string[]): string {
  const counts = new Map<string, number>()
  for (const id of ids) {
    const type = nodes[id]?.type
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1)
  }
  return [...counts].map(([type, n]) => `${type} ${n}`).join(', ')
}

/** The languages forge_start was given; a string says what is wrong with them. */
function languagesArg(raw: unknown): ForgeLanguages | string {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== 'object') return 'languages must be an object with conversation and/or model'
  const languages: ForgeLanguages = {}
  for (const key of ['conversation', 'model'] as const) {
    const value = (raw as Record<string, unknown>)[key]
    if (value === undefined) continue
    if (typeof value !== 'string') return `languages.${key} must be the name of a language`
    if (value.trim()) languages[key] = value.trim()
  }
  return languages
}

/** The view structure forge_start was given, or the default; a string says
 *  what is wrong with it. */
function structureArg(raw: unknown, metamodel: Metamodel | undefined, facade: ModelFacade): ForgeStructure | string {
  if (raw === undefined) return defaultForgeStructure(metamodel, facade.getViews?.())
  const views = raw as { structure?: unknown; viewpoints?: unknown }
  if (views.structure === 'layers') return { kind: 'layers' }
  if (views.structure !== 'radical') return 'views.structure must be "radical" or "layers"'
  const choices = radicalViewpoints(metamodel)
  if (!choices.length) return 'this metamodel has no viewpoints; use views: { structure: "layers" }'
  if (views.viewpoints === undefined) return { kind: 'radical', viewpoints: choices.filter((c) => c.chosen).map((c) => c.id) }
  if (!Array.isArray(views.viewpoints)) return 'views.viewpoints must be a list of viewpoint ids'
  const unknown = views.viewpoints.filter((v) => !choices.some((c) => c.id === v))
  if (unknown.length) return `no viewpoint ${unknown.map((v) => `"${String(v)}"`).join(', ')}; the viewpoints are ${choices.map((c) => c.id).join(', ')}`
  const wanted = new Set(views.viewpoints as string[])
  return { kind: 'radical', viewpoints: choices.filter((c) => wanted.has(c.id)).map((c) => c.id) }
}

/** What filing did to the views, a line each for those it made or added to. */
function viewLines(filed: FiledNodes[]): string[] {
  return filed.filter((f) => f.made || f.nodeIds.length).map((f) => {
    const what = f.made ? `Made the view ${f.viewName} (${f.viewId})` : `${f.viewName} (${f.viewId})`
    const shows = f.nodeIds.length ? ` shows ${f.nodeIds.length} new element${f.nodeIds.length === 1 ? '' : 's'}` : ''
    const laysOut = f.canvas ? '' : '; it lays itself out'
    return `${what}${f.made && shows ? ';' : ''}${shows}${laysOut}.`
  })
}

/** Gives the nodes just filed into canvases that have no place there yet a
 *  place, since a view keeps its own positions: the outermost in a landscape
 *  block beside what the view already showed (what it lists, or what its
 *  chain shows), the rest where they sit inside their parent. A node the
 *  view already has a place for (it showed while the stage ran, and was
 *  laid out there) keeps it. Mutates and returns `data`. */
function placeInViews(data: DiagramData, filed: FiledNodes[], metamodel: Metamodel | undefined): DiagramData {
  for (const { viewId, nodeIds, canvas } of filed) {
    const view = data.views?.find((v) => v.id === viewId)
    if (!view || !canvas) continue
    const fresh = new Set(nodeIds.filter((id) => !view.positions[id]))
    if (!fresh.size) continue
    const nodes: Record<string, C4Node> = Object.fromEntries(data.nodes.map((n) => [n.id, { ...n, ...view.positions[n.id] }]))
    const shown = new Set<string>()
    const before = view.nodeIds.length || !metamodel
      ? view.nodeIds
      : runPipeline(view, { nodes: Object.fromEntries(data.nodes.map((n) => [n.id, n])), relations: data.relations, metamodel }).nodes.map((n) => n.id)
    for (const id of before) {
      if (fresh.has(id)) continue
      for (let cur: string | undefined = id; cur && nodes[cur] && !shown.has(cur); cur = nodes[cur].parentId) shown.add(cur)
    }
    const place = createBatchPlacer(() => nodes, () => shown)
    for (const id of outermostNodes(nodes, [...fresh])) {
      const { x, y } = place(nodes[id].parentId)
      nodes[id] = { ...nodes[id], x, y }
    }
    for (const id of fresh) {
      const { x, y, width, height } = nodes[id]
      view.positions[id] = { x, y, width, height }
    }
  }
  return data
}

export class Forge {
  private run: ForgeRun | null = null
  private catalogue: Catalogue | null = null

  /** `checkConfig` reads the folder's check.json (null when it has none):
   *  the Review stage and forge_finish check the model with it. `project`:
   *  the Hub the folder's repository names. */
  constructor(private readonly checkConfig: () => Promise<CheckConfig | null> = async () => null, private readonly project?: Pick<ProjectHub, 'read' | 'pack'>) {}

  /** Reads the project's Hub for a call of `name`, when it needs the packs
   *  (within five minutes of the last reading, from memory). */
  async readHub(name: string): Promise<void> {
    if (!ASKS_HUB.has(name) || !this.project) return
    const reading = await this.project.read()
    const docs = new Map<string, HubRadicalDoc>()
    if (BRINGS_IN.has(name)) {
      // A pack that does not come is missing when it is asked for, no sooner.
      await Promise.all(reading.concepts.map(({ id }) => this.project!.pack(id).then((doc) => { docs.set(id, doc) }, () => undefined)))
    }
    this.catalogue = { reading, docs }
  }

  /** What to tell of the Hub: that it was not read, or what was kept of it is used; '' with nothing to say. */
  hubNote(): string {
    return this.catalogue ? hubNote(checkedHub(this.catalogue.reading).hub) : ''
  }

  /** Whether the packs are known, so that no open concern means there is none. */
  hubKnown(): boolean {
    return hubKnown(this.catalogue?.reading)
  }

  /** The stages of the run going on, for what a write tells the agent
   *  (changeFeedback): the one being generated and those done; undefined
   *  with no run, or one finished. */
  feedbackStages(): FeedbackStages | undefined {
    const run = this.run
    if (!run || run.finished) return undefined
    const current = STAGE_IDS.find((id) => run.stages[id]?.status === 'generating')
    return { ...(current ? { current } : {}), done: STAGE_IDS.filter((id) => run.stages[id]?.status === 'done') }
  }

  /** What the model fails of its check.json, the implementation left out. */
  private async modelCheck(facade: ModelFacade): Promise<string[]> {
    const data: DiagramData = {
      nodes: Object.values(facade.getNodes()),
      relations: Object.values(facade.getRelations()),
      views: Object.values(facade.getViews?.() ?? {}),
      ...(facade.getMetamodel?.() ? { metamodel: facade.getMetamodel!() } : {}),
    }
    return formatForgeCheck(forgeModelCheck(data, await this.checkConfig(), this.catalogue ? checkedHub(this.catalogue.reading) : {}), undefined, this.concernPacks(), this.run?.hub.scope)
  }

  /** The concern packs of the project's Hub, as readHub read them. */
  concernPacks(): ConcernPack[] {
    return concernPacks(this.catalogue?.reading.concepts ?? [])
  }

  async call(name: string, input: unknown, ctx: ToolRunContext, facade: ModelFacade): Promise<ForgeResult> {
    const args = (input ?? {}) as Record<string, unknown>
    await this.readHub(name)
    switch (name) {
      case 'forge_start': return this.start(args, ctx, facade)
      case 'forge_clarify': return this.clarify(args)
      case 'forge_generate': return this.generate(args, facade)
      case 'forge_complete_stage': {
        // Completing the Review stage checks the model it leaves.
        const review = args.stage === 'review' && this.run?.stages.review?.status === 'generating'
        const result = this.complete(args, facade)
        if (!review || !result.ok) return result
        return { ...result, resultText: [result.resultText, '', ...await this.modelCheck(facade)].join('\n') }
      }
      case 'forge_propose_refinement': return this.propose(args, ctx, facade)
      case 'forge_answer_refinement': return this.answer(args, ctx)
      case 'forge_arrange': return this.arrange(args, facade)
      case 'forge_wireframe': return this.wireframe(args, ctx, facade)
      case 'forge_import_hub_concept': return this.importConcept(args, facade)
      case 'forge_hub_check': {
        // A profile the model already has (check.json) is not asked again.
        const profile = (await this.checkConfig())?.profile
        if (this.run && profile) this.run.hub = { ...this.run.hub, scope: { ...this.run.hub.scope, [PROFILE_GROUP]: profile } }
        return this.hubCheck(args, facade)
      }
      case 'forge_skip_stage': return this.skip(args, facade)
      case 'forge_finish': return this.finish(args, facade)
      default: return fail(`Unknown tool ${name}`)
    }
  }

  private stageArg(args: Record<string, unknown>, tool: string): ForgeStageId | string {
    const stage = args.stage
    if (typeof stage !== 'string' || !STAGE_IDS.includes(stage as ForgeStageId)) {
      return `${tool}: stage must be one of ${STAGE_IDS.join(', ')}`
    }
    return stage as ForgeStageId
  }

  /** Why `stage` cannot be clarified or generated now, or null. */
  private blocked(run: ForgeRun, stage: ForgeStageId): string | null {
    const generating = STAGE_IDS.find((id) => run.stages[id]?.status === 'generating' && id !== stage)
    if (generating) return `The ${stageTitle(generating)} stage is still open; finish it with forge_complete_stage first.`
    const hubDue = this.hubDue(run)
    if ((hubDue === 'before' && stage === HUB_CHECK_STAGE) || (hubDue === 'after' && STAGE_IDS.indexOf(stage) > STAGE_IDS.indexOf(HUB_CHECK_STAGE))) {
      return hubDue === 'before'
        ? 'Before the C4 stage, call forge_hub_check: what the model needs from the Hub\'s concern packs before its architecture is drawn.'
        : 'The C4 stage is done: call forge_hub_check first, for the concern packs its containers and stores raise.'
    }
    const missing = STAGE_IDS.slice(0, STAGE_IDS.indexOf(stage)).find((id) => run.stages[id]?.status !== 'done' && !run.skipped.has(id))
    if (missing) return `Stages run in order: generate ${stageTitle(missing)} (${missing}) first, or leave it out with forge_skip_stage.`
    return null
  }

  /** Which Hub check the run waits for now: the one before C4, once the
   *  stages before it are done or left out, or the one after C4; null when
   *  neither, and when C4 is left out (no architecture, nothing of how it is
   *  built to decide). The stages before C4 model what the system does; the
   *  Hub is checked when it comes to how it is built (hubCheckFollows). */
  private hubDue(run: ForgeRun): 'before' | 'after' | null {
    const c4 = STAGE_IDS.indexOf(HUB_CHECK_STAGE)
    if (run.stages[HUB_CHECK_STAGE]?.status === 'done') return run.hubChecked.afterC4 ? null : 'after'
    if (run.skipped.has(HUB_CHECK_STAGE)) return null
    const reached = STAGE_IDS.slice(0, c4).every((id) => run.stages[id]?.status === 'done' || run.skipped.has(id))
    return reached && !run.hubChecked.beforeC4 ? 'before' : null
  }

  private start(args: Record<string, unknown>, ctx: ToolRunContext, facade: ModelFacade): ForgeResult {
    const typed = typeof args.description === 'string' ? args.description.trim() : ''
    const needId = typeof args.needId === 'string' && args.needId ? ctx.resolveId(args.needId) : undefined
    const metamodel = facade.getMetamodel?.()
    const structure = structureArg(args.views, metamodel, facade)
    if (typeof structure === 'string') return fail(`forge_start: ${structure}`)
    const languages = languagesArg(args.languages)
    if (typeof languages === 'string') return fail(`forge_start: ${languages}`)
    let description = typed
    let need: string | undefined
    let readOnly = true
    if (needId) {
      const node = facade.getNodes()[needId]
      if (!node || node.type !== 'need') return fail(`forge_start: "${args.needId}" is not a need node`)
      description = typed || (node.description ?? '').trim()
      if (!description) return fail('forge_start: that need has no text; pass a description')
      // As in the wizard, an edited description is saved back to the need.
      if (typed && (node.description ?? '').trim() !== typed) {
        facade.updateNode(needId, { description: typed })
        readOnly = false
      }
      need = needId
    } else {
      if (!description) return fail('forge_start: pass a description or a needId')
      const def = metamodel?.nodeTypes.need
      // Metamodels without the governance `need` type run Forge without storing the description.
      if (def) {
        need = facade.addNode({
          type: 'need',
          label: needLabelFromDescription(description),
          description,
          kind: 'brief',
          source: 'Radical Forge',
          collapsed: false,
          ...ctx.placeNext(),
          width: def.width ?? 200,
          height: def.height ?? 80,
        } as Omit<C4Node, 'id'>)
        if (!need) return fail(`forge_start: ${facade.lastError ?? 'could not add the need'}`)
        readOnly = false
      }
    }
    // The run's views start with the need: Conceptual, or the views of the
    // viewpoints that show it (Traceability, Specification).
    let data: DiagramData | undefined
    let filed: FiledNodes[] = []
    if (need) {
      filed = fileIntoForgeViews(facade, [need], undefined, structure)
      if (filed.some((f) => f.nodeIds.length || f.made)) {
        data = placeInViews(facade.toDiagramData(), filed, metamodel)
        readOnly = false
      }
    }
    const run: ForgeRun = {
      description,
      needId: need,
      needLabel: need ? facade.getNodes()[need]?.label : undefined,
      startedAt: new Date().toISOString(),
      concerns: [],
      hub: emptyHubCheckState(),
      hubChecked: { beforeC4: false, afterC4: false },
      structure,
      languages,
      clarified: new Set(),
      skipped: new Map(),
      stages: {},
    }
    const lines = [
      need ? `Forge run started. The description is the need ${need}.` : 'Forge run started. This metamodel has no need type, so the description is not stored in the model.',
      `Languages: ${describeForgeLanguages(languages)}.`,
      `View structure: ${describeForgeStructure(structure, metamodel)}`,
      ...viewLines(filed),
      '',
      FORGE_PROCEDURE,
      '',
      'Stages:',
      ...FORGE_STAGES.map((stage, i) => `${i + 1}. ${stage.title} (${stage.id}): ${stage.blurb}`),
      '',
      `Next: forge_clarify with stage "${STAGE_IDS[0]}".`,
    ]
    return ok(lines.join('\n'), { readOnly, data, commit: () => { this.run = run } })
  }

  /** Leaves the stages named out of the run, with why (ADR Agents model as
   *  they work; Forge on request). */
  private skip(args: Record<string, unknown>, facade: ModelFacade): ForgeResult {
    const run = this.run
    if (!run) return fail('forge_skip_stage: no Forge run; call forge_start first')
    const reason = typeof args.reason === 'string' ? args.reason.trim() : ''
    if (!reason) return fail('forge_skip_stage: say why in reason')
    if (!Array.isArray(args.stages) || !args.stages.length) return fail('forge_skip_stage: stages must name at least one stage')
    const unknown = args.stages.filter((s) => typeof s !== 'string' || !STAGE_IDS.includes(s as ForgeStageId))
    if (unknown.length) return fail(`forge_skip_stage: stages must be among ${STAGE_IDS.join(', ')}; not ${unknown.join(', ')}`)
    const ids = [...new Set(args.stages as ForgeStageId[])]
    // The architecture and the review of the whole model are the user's to
    // leave out: an agent left both out for "token constraints" it did not
    // have, and the run ended with no C4 and nothing reviewed (live run,
    // 2026-11-30). Their words are read from the need, without a model.
    const theirs = ids.filter((id) => ONLY_THE_USER_SKIPS.has(id))
    if (theirs.length) {
      const names = theirs.map((id) => `${stageTitle(id)} (${id})`).join(' and ')
      const words = typeof args.userWords === 'string' ? args.userWords.trim() : ''
      const need = run.needId ? facade.getNodes()[run.needId] : undefined
      const pieces = quoteFragments(words)
      const said = need && pieces.length > 0 && pieces.every((p) => fragmentWords(p) >= 2 && quoteFound(currentNeedText(need.description ?? ''), p))
      if (!said) return fail(`forge_skip_stage: ${names} ${theirs.length > 1 ? 'are' : 'is'} left out only when the user asks. ${words
        ? `userWords "${words}" ${need ? `is not in the run's need "${need.label}" word for word (two words at least)` : 'cannot be read: the run has no need'}.`
        : 'Generate it (forge_clarify), or ask the user whether to finish without it.'} When the user asks to finish without it, add your question and their answer to the run's need word for word (update_node), then pass their answer in userWords.`)
    }
    // An open stage that has added nothing may be left out too: the agent
    // began it and found the system needs nothing of it.
    const now = this.ids(facade)
    const empty = (id: ForgeStageId): boolean => {
      const state = run.stages[id]
      if (state?.status !== 'generating' || state.pending) return false
      const added = idsAddedSince(state.before, now)
      return !added.nodes.length && !added.relations.length
    }
    const begun = ids.filter((id) => run.stages[id] && !empty(id))
    if (begun.length) return fail(`forge_skip_stage: ${begun.map((id) => `${stageTitle(id)} (${id}) is ${run.stages[id]!.status === 'done' ? 'done' : 'open and has added to the model'}`).join(', ')}; only stages not begun, or open with nothing added, can be left out`)
    const next = STAGE_IDS.find((id) => run.stages[id]?.status !== 'done' && !run.skipped.has(id) && !ids.includes(id))
    return ok([
      `Skipped ${ids.map((id) => `${stageTitle(id)} (${id})`).join(', ')}: ${reason}`,
      next ? `Next: forge_clarify with stage "${next}", or forge_skip_stage for it too.` : 'No stage is left: call forge_finish.',
    ].join('\n'), { readOnly: true, commit: () => { for (const id of ids) { delete run.stages[id]; run.skipped.set(id, reason); run.clarified.delete(id) } } })
  }

  private clarify(args: Record<string, unknown>): ForgeResult {
    const run = this.run
    if (!run) return fail('forge_clarify: no Forge run; call forge_start first')
    const stage = this.stageArg(args, 'forge_clarify')
    if (!STAGE_IDS.includes(stage as ForgeStageId)) return fail(stage)
    const id = stage as ForgeStageId
    const blocked = this.blocked(run, id)
    if (blocked) return fail(`forge_clarify: ${blocked}`)
    const priorQA = STAGE_IDS.slice(0, STAGE_IDS.indexOf(id))
      .map((prior) => run.stages[prior]?.clarifications ?? '')
      .filter(Boolean)
      .join('\n\n')
    const lines = [buildClarifyPrompt(stageTitle(id), run.description, priorQA, 'ask'), '', ...forgeLanguageRules(run.languages)]
    lines.push('', `Then call forge_generate with stage "${id}" and the answers.`)
    return ok(lines.join('\n'), { readOnly: true, commit: () => { run.clarified.add(id); run.skipped.delete(id) } })
  }

  private generate(args: Record<string, unknown>, facade: ModelFacade): ForgeResult {
    const run = this.run
    if (!run) return fail('forge_generate: no Forge run; call forge_start first')
    const stage = this.stageArg(args, 'forge_generate')
    if (!STAGE_IDS.includes(stage as ForgeStageId)) return fail(stage)
    const id = stage as ForgeStageId
    const blocked = this.blocked(run, id)
    if (blocked) return fail(`forge_generate: ${blocked}`)
    const previous = run.stages[id]
    if (previous && args.regenerate !== true) {
      return fail(`forge_generate: the ${stageTitle(id)} stage has already run; pass regenerate: true to replace what it added`)
    }
    if (!previous && !run.clarified.has(id)) return fail(`forge_generate: call forge_clarify for "${id}" first`)

    // Answers: new ones replace the stage's earlier answers.
    let clarifications = previous?.clarifications
    if (args.answers !== undefined) {
      if (!Array.isArray(args.answers)) return fail('forge_generate: answers must be an array')
      const questions: ClarifyStageQuestion[] = []
      const answers: Record<string, string> = {}
      args.answers.forEach((item, i) => {
        const { question, answer } = (item ?? {}) as { question?: unknown; answer?: unknown }
        if (typeof question !== 'string' || typeof answer !== 'string') return
        questions.push({ id: `q${i}`, question, kind: 'text' })
        answers[`q${i}`] = answer
      })
      clarifications = formatClarificationAnswers(questions, answers)
    }
    // Regenerate replaces the previous attempt instead of adding a second copy.
    let readOnly = true
    if (previous) {
      // Its changes to earlier stages first, while what it added is still there.
      const refinements = previous.refinements ?? acceptedRefinements(stageRefinements(id, previous.snapshot, snapshotOf(facade)), previous.accepted)
      if (rejectRefinements(facade, refinements).length) readOnly = false
      const added = previous.added ?? idsAddedSince(previous.before, this.ids(facade))
      for (const viewId of added.views) if (facade.getViews?.()[viewId]) { facade.removeView?.(viewId); readOnly = false }
      for (const relId of added.relations) if (facade.getRelations()[relId]) { facade.removeRelation(relId); readOnly = false }
      for (const nodeId of added.nodes) if (facade.getNodes()[nodeId]) { facade.removeNode(nodeId); readOnly = false }
    }

    // The stage's views first, so that its elements show up in them as
    // they are added (Studio, open on the folder, can follow them there).
    const before = this.ids(facade)
    const opened = openForgeStageViews(facade, id, run.structure)
    if (opened.length) readOnly = false
    const views = facade.getViews?.() ?? {}
    const openedNames = opened.map((v) => views[v]?.name).filter(Boolean)

    // The packs the Hub checks brought in are decided; the stage builds on them.
    const decided = run.concerns
    const nodes: Record<string, C4Node> = facade.getNodes()
    const relations = facade.getRelations()
    const stageIdx = STAGE_IDS.indexOf(id)
    const priorSummaries = buildPriorStagesBlock(
      FORGE_STAGES.slice(0, stageIdx).map((s) => ({ title: s.title, summary: run.stages[s.id]?.summary ?? '' })),
    )
    const needNode = run.needId ? nodes[run.needId] : undefined
    // The rules of the stages done: a skipped stage's rules find no gaps.
    const gaps = forgeGaps(STAGE_IDS.slice(0, stageIdx).filter((s) => run.stages[s]?.status === 'done'), nodes, relations, facade.getMetamodel?.())
    const prompt = buildForgeStagePrompt(id, run.description, buildConcernsBlock(id, decided, nodes), clarifications, priorSummaries,
      needNode ? { id: needNode.id, label: needNode.label } : undefined, formatForgeGaps(gaps), 'forge_propose_refinement')
    // The brief fits in what an agent's client takes whole: Claude Code saves
    // a tool result over about 25k tokens to a file, and an agent that read
    // the State machines stage's brief (57 KB) from one 100 lines at a time
    // and spoke of "token constraints" left C4 and Review out (live run,
    // 2026-11-30). The metamodel goes in brief, every type and relation type
    // with where it goes and its properties (the JSON's icons, colours and
    // sizes are Studio's); the model bounded as get_model_summary bounds it,
    // search_model reading the rest.
    // Only the stage's types in full (the Review's are every type), the
    // modelling rules in full once a run: each brief repeated 11k characters
    // of them, and an agent's context ran out mid-run (live run, 2026-11-30).
    const metamodelMessage = buildMetamodelBrief(facade.getMetamodel?.(), id === 'review' ? undefined : new Set(PRIMARY_TYPE_IDS_FOR_STAGE[id]))
    const context = buildContextMessage(nodes, relations, null, facade.getViews?.(), FORGE_BRIEF_CONTEXT_CHARS)
    const rulesInFull = !run.rulesGiven
    const brief = [
      `Radical Forge — stage ${stageIdx + 1} of ${STAGE_IDS.length}: ${stageTitle(id)}${previous ? ' (regenerating; what it added before has been removed)' : ''}`,
      FORGE_STAGES[stageIdx].blurb,
      ...(openedNames.length ? [`Made the stage's views before it begins: ${openedNames.join(', ')}. What you add shows up in them as you add it.`] : []),
      '',
      'Carry out the task at the end with the model tools (add_node, add_relation, update_node, move_node, search_model, …).',
      'A Forge stage only builds the model: do not change the metamodel, presentations or milestones.',
      ...(id === 'requirements' ? [] : [`What an earlier stage lacks you propose with forge_propose_refinement (stage "${id}"), show the user exactly what it returns, and pass their answer to forge_answer_refinement before you go on.`]),
      `When the stage is done, call forge_complete_stage with stage "${id}" and a 1-3 sentence summary of what you created, refined and why.`,
      '',
      'Rules:',
      ...[...forgeLanguageRules(run.languages), ...rulesInFull ? AI_MODELLING_RULES : []].map((rule) => `- ${rule}`),
      ...rulesInFull ? [] : ['- The modelling rules of the first stage\'s brief hold (get_model_summary repeats them).'],
      '',
      metamodelMessage,
      '',
      context,
      '',
      prompt,
    ].join('\n')

    const state: StageState = {
      status: 'generating', before, opened, snapshot: snapshotOf(facade), clarifications,
      proposed: new Set(), accepted: [], proposals: 0, declined: 0,
    }
    // A stage begun after forge_finish goes on with the run.
    return ok(brief, { readOnly, commit: () => { run.stages[id] = state; run.finished = false; run.rulesGiven = true } })
  }

  private complete(args: Record<string, unknown>, facade: ModelFacade): ForgeResult {
    const run = this.run
    if (!run) return fail('forge_complete_stage: no Forge run; call forge_start first')
    const stage = this.stageArg(args, 'forge_complete_stage')
    if (!STAGE_IDS.includes(stage as ForgeStageId)) return fail(stage)
    const id = stage as ForgeStageId
    const state = run.stages[id]
    if (state?.status !== 'generating') return fail(`forge_complete_stage: the ${stageTitle(id)} stage is not open; begin it with forge_generate`)
    if (state.pending) return fail(`forge_complete_stage: proposal ${state.pending.id} waits for the user's answer; ask them and call forge_answer_refinement first`)
    const summary = typeof args.summary === 'string' && args.summary.trim() ? args.summary.trim() : 'Done.'
    const all = idsAddedSince(state.before, this.ids(facade))
    const refinements = acceptedRefinements(stageRefinements(id, state.snapshot, snapshotOf(facade)), state.accepted)
    // The Requirements stage writes the description's own requirements; the
    // concern packs' requirements derive from the packs' needs, not from it.
    if (id === 'requirements' && run.needId && facade.getNodes()[run.needId]) {
      const nodes = facade.getNodes()
      const own = Object.values(facade.getRelations()).some((r) => r.relationType === 'derives' && r.targetId === run.needId && nodes[r.sourceId]?.type === 'requirement')
      if (!own) return fail(`forge_complete_stage: no requirement derives from the description (the need ${run.needId}): write the requirements of what the description asks for, each with a derives relation to that need quoting its words; the concern packs' requirements are the packs' own.`)
    }
    // A C4 stage that added nothing is not done: an agent completed it with
    // +0 nodes while its summary described a web app, an API and a database
    // (live run, 2026-11-30), and the run had no architecture. It draws the
    // architecture, or the user asks to leave it out. (Another stage may
    // find nothing to add for a small system; the Review nothing to change.)
    if (id === 'c4' && !all.nodes.length && !all.relations.length && !refinements.length) {
      return fail('forge_complete_stage: the C4 model stage added nothing to the model, whatever its summary says. Draw the architecture its brief asks for with the model tools (add_node, add_relation, …), then complete it; it is left out only when the user asks (forge_skip_stage with their words in userWords).')
    }
    // What an accepted refinement added is the refinement's: counted as
    // added too, forge_finish reported it twice. Filed into views all the same.
    const refined = new Set(refinements.filter((r) => r.change === 'added').map((r) => r.id))
    const added = { ...all, nodes: all.nodes.filter((n) => !refined.has(n)), relations: all.relations.filter((r) => !refined.has(r)) }
    const filed = fileIntoForgeViews(facade, all.nodes, id, run.structure)
    // The views made for the stage that it left empty go again.
    const dropped = dropEmptyForgeViews(facade, state.opened)
    added.views = added.views.filter((v) => !dropped.includes(v))
    // The C4 stage: what it left of the concern packs unbound is bound where
    // each pack's trigger points.
    let bound: string[] = []
    if (id === 'c4' && run.concerns.length) {
      const binding = bindUnboundConcerns(run.concerns, this.concernPacks(), facade.getNodes(), facade.getRelations(), facade.getMetamodel?.())
      for (const r of binding.relations) facade.addRelation(r)
      bound = binding.lines
    }
    const nodes = facade.getNodes()
    const byType = countByType(nodes, added.nodes)
    const lines = [
      `${stageTitle(id)} done: +${added.nodes.length} nodes${byType ? ` (${byType})` : ''}, +${added.relations.length} relations, +${added.views.length} views.`,
    ]
    lines.push(...viewLines(filed))
    if (bound.length) lines.push('Concern packs:', ...bound.map((l) => `- ${l}`))
    if (refinements.length) {
      lines.push(`It refined earlier stages as the user accepted (${refinements.length}):`, ...refinements.map((r) => `- ${describeRefinement(r)}`))
    }
    if (state.declined) lines.push(`The user declined ${state.declined} of its ${state.proposals} proposals.`)
    const gaps = forgeGaps(STAGE_IDS.slice(0, STAGE_IDS.indexOf(id) + 1).filter((s) => s === id || run.stages[s]?.status === 'done'), nodes, facade.getRelations(), facade.getMetamodel?.())
    if (gaps.length) {
      lines.push(`Gaps the model has now (${gaps.length}), by the rules of the stages done; ${id === 'review' ? 'tell the user which stay open' : 'the next stage gets them'}:`, ...formatForgeGaps(gaps))
    }
    if (id === 'mockups') {
      const mockups = Object.values(nodes).filter((n) => n.type === 'mockup')
      const missing = mockups.filter((n) => !(n as unknown as Record<string, unknown>).wireframe)
      if (missing.length) {
        lines.push(
          `${missing.length} of ${mockups.length} mockups have no wireframe. Offer to draw them: for each, forge_wireframe with its mockupId returns the brief; draw the SVG and call forge_wireframe again with it.`,
          ...missing.map((n) => `- ${n.id} ${n.label}`),
        )
      }
    }
    const groups = forgeArrangeGroups(facade, added.nodes, id, run.structure)
    const alignable = groups.filter((g) => g.nodeIds.length >= 2)
    const viewNames = groups.map((g) => g.viewName).join(' and ')
    if (groups.length) {
      lines.push(`Now show the user what this stage added and ask them:${alignable.length ? `\n- Keep its ${alignable.map((g) => `${g.nodeIds.length} new elements on ${g.viewName}`).join(' and ')} in a row, a column or a grid?` : ''}\n- Run Smart Layout on ${viewNames}?`)
      lines.push(`Do what they choose with forge_arrange (stage "${id}"${alignable.length ? ', align and/or smartLayout: true' : ', smartLayout: true'}).`)
    }
    const next = STAGE_IDS[STAGE_IDS.indexOf(id) + 1]
    lines.push(next
      ? `${groups.length ? 'Then' : 'Next: show the user what this stage added and'} ask whether to continue with ${stageTitle(next)} (forge_clarify with stage "${next}"), regenerate this stage (forge_generate with regenerate: true) or finish here (forge_finish).`
      : `This was the last stage. ${groups.length ? 'Then' : 'Show the user what it added and'} ask whether to regenerate it (forge_generate with regenerate: true) or finish (forge_finish).`)
    // A view of a viewpoint lists nothing (it shows what its chain gives):
    // made now, it is a change all the same.
    const changed = dropped.length > 0 || filed.some((f) => (f.canvas && f.nodeIds.length) || f.made) || bound.some((l) => l.includes('was bound'))
    return ok(lines.join('\n'), {
      readOnly: !changed,
      data: changed ? placeInViews(facade.toDiagramData(), filed, facade.getMetamodel?.()) : undefined,
      commit: () => { run.stages[id] = { ...state, status: 'done', added, refinements, summary } },
    })
  }

  /** The open stage a proposal belongs to, or why there is none. */
  private openStage(args: Record<string, unknown>, tool: string): { id: ForgeStageId; state: StageState } | string {
    const run = this.run
    if (!run) return `${tool}: no Forge run; call forge_start first`
    const stage = this.stageArg(args, tool)
    if (!STAGE_IDS.includes(stage as ForgeStageId)) return stage
    const id = stage as ForgeStageId
    const state = run.stages[id]
    if (state?.status !== 'generating') return `${tool}: the ${stageTitle(id)} stage is not open; a stage proposes refinements while it runs`
    return { id, state }
  }

  private async propose(args: Record<string, unknown>, ctx: ToolRunContext, facade: ModelFacade): Promise<ForgeResult> {
    const open = this.openStage(args, 'forge_propose_refinement')
    if (typeof open === 'string') return fail(open)
    const { id, state } = open
    if (state.pending) return fail(`forge_propose_refinement: proposal ${state.pending.id} still waits for the user's answer; call forge_answer_refinement first`)
    const proposal = parseProposal(args)
    if (typeof proposal === 'string') return fail(`forge_propose_refinement: ${proposal}`)
    const lines = describeProposal(proposal, facade.getNodes(), facade.getRelations(), ctx.resolveId)
    // A trial on this call's copy of the model, which is not saved: the user
    // is asked only about a proposal that applies. Its tempIds stay its own.
    const trialIds = new Map<string, string>()
    const trial = await applyProposal(proposal, {
      ...ctx,
      resolveId: (tempId) => trialIds.get(tempId) ?? ctx.resolveId(tempId),
      registerTempId: (tempId, realId) => { trialIds.set(tempId, realId) },
    })
    if (!trial.ok) return fail(`forge_propose_refinement: ${trial.text} Fix the proposal before you ask the user.`)
    const proposalId = `p${state.proposals + 1}`
    const text = [
      `Proposal ${proposalId}: nothing is written yet. Show the user exactly this, ask whether to add it, and wait for the answer; they may also reply.`,
      '',
      formatProposal(proposal, lines),
      '',
      `Then call forge_answer_refinement with stage "${id}", proposal "${proposalId}", accept true or false, and their reply if they gave one. Until then the model tools write nothing.`,
    ].join('\n')
    return ok(text, { readOnly: true, commit: () => { state.pending = { id: proposalId, proposal }; state.proposals++ } })
  }

  private async answer(args: Record<string, unknown>, ctx: ToolRunContext): Promise<ForgeResult> {
    const open = this.openStage(args, 'forge_answer_refinement')
    if (typeof open === 'string') return fail(open)
    const { state } = open
    const pending = state.pending
    if (!pending) return fail('forge_answer_refinement: no proposal waits for an answer; propose one with forge_propose_refinement')
    if (args.proposal !== pending.id) return fail(`forge_answer_refinement: the open proposal is ${pending.id}, not ${String(args.proposal)}`)
    if (typeof args.accept !== 'boolean') return fail('forge_answer_refinement: accept must be true or false')
    const reply = typeof args.reply === 'string' && args.reply.trim() ? ` The user replied: "${args.reply.trim()}". Follow it.` : ''
    if (!args.accept) {
      return ok(`Not added; nothing was written. Do not propose it again.${reply}`, {
        readOnly: true,
        commit: () => { state.pending = undefined; state.declined++ },
      })
    }
    const outcome = await applyProposal(pending.proposal, ctx)
    if (!outcome.ok) return fail(`forge_answer_refinement: ${outcome.text}`)
    return ok(`Added ${pending.id}. ${outcome.text}${reply}`, {
      commit: () => {
        state.pending = undefined
        for (const added of outcome.added) state.proposed.add(added)
        state.accepted.push(...outcome.refinements)
      },
    })
  }

  /** Why a catalogue tool call may not run now, or null: while a stage is
   *  open it may not write to earlier stages, and while a proposal waits
   *  for its answer nothing is written. */
  guard(name: string, input: unknown, ctx: ToolRunContext): string | null {
    const run = this.run
    if (!run) return null
    const id = STAGE_IDS.find((stage) => run.stages[stage]?.status === 'generating')
    const state = id ? run.stages[id] : undefined
    if (!id || !state) return null
    if (state.pending) return `${name}: proposal ${state.pending.id} waits for the user's answer; ask them and call forge_answer_refinement first.`
    return refinementGuard({ stage: id, before: state.snapshot, proposed: state.proposed }, name, input, ctx.resolveId, 'forge_propose_refinement')
  }

  private async arrange(args: Record<string, unknown>, facade: ModelFacade): Promise<ForgeResult> {
    const run = this.run
    if (!run) return fail('forge_arrange: no Forge run; call forge_start first')
    const stage = this.stageArg(args, 'forge_arrange')
    if (!STAGE_IDS.includes(stage as ForgeStageId)) return fail(stage)
    const id = stage as ForgeStageId
    const state = run.stages[id]
    if (state?.status !== 'done' || !state.added) return fail(`forge_arrange: complete the ${stageTitle(id)} stage first (forge_complete_stage)`)
    if (args.align !== undefined && !FORGE_ARRANGEMENTS.includes(args.align as ForgeArrangement)) {
      return fail(`forge_arrange: align must be one of ${FORGE_ARRANGEMENTS.join(', ')}`)
    }
    if (args.smartLayout !== undefined && typeof args.smartLayout !== 'boolean') return fail('forge_arrange: smartLayout must be true or false')
    const align = args.align as ForgeArrangement | undefined
    if (!align && args.smartLayout !== true) return fail('forge_arrange: pass align, smartLayout: true, or both')
    const groups = forgeArrangeGroups(facade, state.added.nodes, id, run.structure)
    if (!groups.length) return fail(`forge_arrange: the ${stageTitle(id)} stage added nothing that is on a canvas view of the run`)
    const lines: string[] = []
    if (align) {
      for (const group of groups) {
        if (group.nodeIds.length < 2) { lines.push(`${group.viewName}: one new element, nothing to align.`); continue }
        const outcome = arrangeForgeGroup(facade, group, align)
        if (!outcome.ok) return fail(`forge_arrange: ${outcome.text}`)
        lines.push(outcome.text)
      }
    }
    if (args.smartLayout === true) {
      if (!facade.runLayout) return fail('forge_arrange: Smart Layout is not available here')
      for (const viewId of new Set(groups.map((g) => g.viewId))) {
        const outcome = await facade.runLayout(viewId)
        if (!outcome.ok) return fail(`forge_arrange: ${outcome.text}`)
        lines.push(outcome.text)
      }
    }
    return ok(lines.join('\n'))
  }

  private wireframe(args: Record<string, unknown>, ctx: ToolRunContext, facade: ModelFacade): ForgeResult {
    if (typeof args.mockupId !== 'string' || !args.mockupId) return fail('forge_wireframe: mockupId is required')
    const id = ctx.resolveId(args.mockupId)
    const node = facade.getNodes()[id]
    if (!node || node.type !== 'mockup') return fail(`forge_wireframe: "${args.mockupId}" is not a mockup node`)
    if (args.svg === undefined) {
      const brief = buildWireframePrompt(id, facade.getNodes(), facade.getRelations())
      const language = this.run ? `\n\nWrite the wireframe's texts in ${this.run.languages.model ?? FORGE_MODEL_LANGUAGE}.` : ''
      return ok(`${brief}${language}\n\nThen call forge_wireframe again with mockupId "${id}" and the svg.`, { readOnly: true })
    }
    const svg = typeof args.svg === 'string' ? sanitizeWireframeSvg(args.svg) : null
    if (!svg) return fail('forge_wireframe: not a usable SVG wireframe; follow the output rules of the brief (one <svg> element, allowed elements only, compact)')
    facade.updateNode(id, { wireframe: svg } as Partial<C4Node>)
    return ok(`Stored the wireframe of ${node.label}.`)
  }

  private importConcept(args: Record<string, unknown>, facade: ModelFacade): ForgeResult {
    if (typeof args.conceptId !== 'string' || !args.conceptId) return fail('forge_import_hub_concept: conceptId is required')
    if (!this.hubKnown()) return fail(`forge_import_hub_concept: ${this.hubNote()}`)
    const doc = this.catalogue?.docs.get(args.conceptId)
    if (!doc && this.concernPacks().some((p) => p.id === args.conceptId)) return fail(`forge_import_hub_concept: the pack "${args.conceptId}" was not read from the Hub; try again`)
    if (!doc) return fail(`forge_import_hub_concept: no Hub concern pack "${args.conceptId}"`)
    const concept = docToConcept(doc)
    const answers = args.answers ?? {}
    if (typeof answers !== 'object' || Object.values(answers).some((v) => typeof v !== 'string')) return fail('forge_import_hub_concept: answers must map question keys to strings')
    const bindTo = args.bindTo === undefined ? [] : typeof args.bindTo === 'string' ? [args.bindTo] : args.bindTo
    if (!Array.isArray(bindTo) || bindTo.some((id) => typeof id !== 'string' || !id)) {
      return fail('forge_import_hub_concept: bindTo must be an element id or a list of them')
    }
    const pack = isConcernPack(doc.hub) ? doc.hub : null
    const waiting = pack ? alreadyProposed(pack, facade.getNodes()) : null
    if (waiting) return fail(`forge_import_hub_concept: ${waiting}`)
    const data = facade.toDiagramData()
    const missing = bindTo.find((id) => !data.nodes.some((n) => n.id === id))
    if (missing) return fail(`forge_import_hub_concept: no element ${missing}`)
    const elements = bindTo.map((id) => data.nodes.find((n) => n.id === id)!)
    // The model has this decision already: it covers these elements too.
    const fits = pack && !answersProblem(pack, answers as Record<string, string>) && !elements.some((e) => bindProblem(e, facade.getMetamodel?.()))
    const again = fits && coverWithDecision(pack, bindTo as string[], facade.getNodes(), facade.getRelations(), Object.keys(answers).length ? decisionText(concept, answers as Record<string, string>) : undefined)
    if (again) {
      data.relations.push(...again.relations.map((r) => ({ id: crypto.randomUUID(), ...r })))
      return ok(`${alreadyDecided(concept.name, again.adr)} ${elements.length ? `It and its fitness functions now constrain ${elements.map((e) => `${e.type} "${e.label}"`).join(', ')} too.` : 'Bind it with bindTo, or add_relation constrains from it and its fitness functions.'}`, again.relations.length ? { data } : { readOnly: true })
    }
    // Decided otherwise for other elements: a second decision, and said so.
    const other = pack && coverWithDecision(pack, [], facade.getNodes(), facade.getRelations())
    // Beside the model's top-level elements, top-aligned with them.
    const roots = data.nodes.filter((n) => !n.parentId)
    const right = roots.length ? Math.max(...roots.map((n) => n.x + n.width)) + IMPORT_GAP : 0
    const top = roots.length ? Math.min(...roots.map((n) => n.y)) : 0
    let insert: ReturnType<typeof buildConcernInsert>
    try {
      insert = buildConcernInsert(concept, {
        answers: answers as Record<string, string>, elements, metamodel: facade.getMetamodel?.(), today: new Date().toISOString().slice(0, 10),
        newId: () => crypto.randomUUID(), place: () => ({ x: right, y: top }),
        nodes: Object.fromEntries(data.nodes.map((n) => [n.id, n])), takenNames: { views: (data.views ?? []).map((v) => v.name) },
      })
    } catch (error) {
      return fail(`forge_import_hub_concept: ${(error as Error).message}`)
    }
    const names = elements.map((e) => `${e.type} "${e.label}"`).join(', ')
    const bound = !elements.length
      ? 'Not bound to any element: radical check reports its ADR as concern-unbound until it constrains the elements it is about (add_relation constrains from the ADR and its fitness functions).'
      : `Bound to ${names}: the ADR and its fitness functions constrain ${elements.length === 1 ? 'it' : 'each'}.`
    data.nodes.push(...Object.values(insert.nodes))
    data.relations.push(...Object.values(insert.relations))
    data.views = [...(data.views ?? []), ...insert.views]
    const added = Object.values(insert.nodes).map((n) => `- ${n.id} ${n.type} "${n.label}"`)
    const open = decisionStatus(concept.templateParams, answers as Record<string, string>) === 'proposed'
      ? [`Its decision is proposed, not accepted, and settles nothing yet: the user has not answered ${unanswered(concept.templateParams, answers as Record<string, string>).map((q) => `${q.key} (${q.label})`).join(', ')}. Ask them, write their answer into the ADR and set its status to accepted.`]
      : []
    return ok([
      `Imported ${concept.name}: +${added.length} nodes, +${Object.keys(insert.relations).length} relations, and its view ${insert.views.map((v) => `"${v.name}" (${v.id})`).join(', ')} in the folder Concerns.`,
      bound,
      ...(other ? [`The model has another decision of this pack, with other answers: ADR "${other.adr.label}" (${other.adr.id}). Keep both only where each is for its own elements.`] : []),
      ...open,
      ...added,
      ...leftToCheck(insert.nodes),
    ].join('\n'), { data })
  }

  private async finish(args: Record<string, unknown>, facade: ModelFacade): Promise<ForgeResult> {
    const run = this.run
    if (!run) return fail('forge_finish: no Forge run; call forge_start first')
    // As forge_complete_stage: a finished run has no stage open, so it guards
    // no write and its status shows nothing generating or asking.
    const open = STAGE_IDS.find((stage) => run.stages[stage]?.status === 'generating')
    const pending = open && run.stages[open]!.pending
    if (pending) return fail(`forge_finish: proposal ${pending.id} waits for the user's answer; ask them and call forge_answer_refinement first`)
    if (open) return fail(`forge_finish: the ${stageTitle(open)} stage is open; complete it with forge_complete_stage first`)
    if (this.hubDue(run) === 'after') return fail('forge_finish: call forge_hub_check first, for the concern packs the C4 model\'s containers and stores raise.')
    // Every stage is run or left out with why: a run that ends with stages
    // neither done nor skipped (a haiku agent stopped after 4 of 9, "given
    // token limits") says nothing about what it left.
    const left = STAGE_IDS.filter((stage) => run.stages[stage]?.status !== 'done' && !run.skipped.has(stage))
    if (left.length) {
      const theirs = left.filter((stage) => ONLY_THE_USER_SKIPS.has(stage))
      return fail(`forge_finish: ${left.map((stage) => `${stageTitle(stage)} (${stage})`).join(', ')} ${left.length === 1 ? 'has' : 'have'} not run. Run ${left.length === 1 ? 'it' : 'each'} next (forge_clarify), or, when the user chose to finish here or this system does not need ${left.length === 1 ? 'it' : 'them'}, leave ${left.length === 1 ? 'it' : 'them'} out with forge_skip_stage and the reason first.${theirs.length ? ` ${theirs.map((stage) => stageTitle(stage)).join(' and ')} only the user leaves out: run ${theirs.length === 1 ? 'it' : 'them'} unless they ask otherwise (their words, recorded in the need, in userWords).` : ''}`)
    }
    const lines = FORGE_STAGES.map((stage) => {
      const state = run.stages[stage.id]
      const why = run.skipped.get(stage.id)
      // Skipped only when left out with forge_skip_stage, as the run status says.
      if (!state) return `- ${stage.title}: ${why !== undefined ? `skipped (${why})` : 'not run'}`
      const refined = state.refinements?.length ? ` · ${state.refinements.length} refinements of earlier stages accepted` : ''
      return `- ${stage.title}: +${state.added!.nodes.length} nodes · +${state.added!.relations.length} relations${refined}`
    })
    lines.push('', ...await this.modelCheck(facade))
    const files = buildGherkinFiles(facade.getNodes(), facade.getRelations())
    lines.push('')
    if (!files.length) {
      lines.push('No Gherkin scenarios in the model, so there are no .feature files.')
    } else if (typeof args.gherkinDir === 'string' && args.gherkinDir) {
      const dir = resolve(args.gherkinDir)
      await mkdir(dir, { recursive: true })
      for (const file of files) await writeFile(join(dir, file.filename), file.content)
      lines.push(`Wrote ${files.length} .feature files to ${dir}:`, ...files.map((f) => `- ${f.filename}`))
    } else {
      lines.push(`${files.length} .feature files (pass gherkinDir to write them):`)
      for (const file of files) lines.push('', `--- ${file.filename}`, file.content)
    }
    lines.push('', `The elements are in the run's views (${describeForgeStructure(run.structure, facade.getMetamodel?.())}); smart_layout with a viewId arranges a canvas.`)
    return ok(lines.join('\n'), { readOnly: true, commit: () => { run.finished = true } })
  }

  /** The Hub check before and after the C4 stage (forge_hub_check). */
  private hubCheck(args: Record<string, unknown>, facade: ModelFacade): ForgeResult {
    const run = this.run
    if (!run) return fail('forge_hub_check: no Forge run; call forge_start first')
    const open = STAGE_IDS.find((stage) => run.stages[stage]?.status === 'generating')
    if (open) return fail(`forge_hub_check: the ${stageTitle(open)} stage is open; complete it with forge_complete_stage first`)
    const c4Done = run.stages[HUB_CHECK_STAGE]?.status === 'done'
    if (!c4Done && !this.hubDue(run) && !run.hubChecked.beforeC4) {
      return ok('Not yet: the Hub is checked before the C4 stage and after it; the stages before C4 model what the system does. Go on with the next stage (forge_clarify).', { readOnly: true })
    }
    const markChecked = (): void => { if (c4Done) run.hubChecked.afterC4 = true; else run.hubChecked.beforeC4 = true }
    if (!this.hubKnown()) {
      // The run is not held up for a Hub that is away; the decisions stay open, and are said to be.
      return ok(`${this.hubNote()} Tell the user. Call forge_hub_check again when the Hub can be read, or go on with the run: get_issues and radical check list the open decisions then.`, { readOnly: true, commit: markChecked })
    }
    const packs = this.concernPacks()
    const metamodel = facade.getMetamodel?.()
    const plan = planHubCheck(packs, facade.getNodes(), facade.getRelations(), metamodel, run.hub)
    const last = [...STAGE_IDS].reverse().find((stage) => run.stages[stage]?.status === 'done')
    const stageName = last ? stageTitle(last) : 'Start'
    const scopeArg = (args.scope ?? {}) as Record<string, unknown>
    if (typeof scopeArg !== 'object' || Array.isArray(scopeArg)) return fail('forge_hub_check: scope must be { "project": { KEY: value } }')
    const propose = Array.isArray(args.propose) ? args.propose.filter((p): p is string => typeof p === 'string') : []
    const unknown = propose.filter((id) => !plan.others.some((p) => p.id === id))
    if (unknown.length) return fail(`forge_hub_check: ${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} none of the other packs this check lists (raised or decided ones are not proposed)`)
    const bare = args.scope === undefined && args.propose === undefined && args.apply === undefined
    if (bare) {
      if (!plan.woken.length && !plan.others.length) {
        return ok('Nothing new from the Hub: every pack is decided. Go on with the next stage.', { readOnly: true, commit: markChecked })
      }
      const summary = buildContextMessage(facade.getNodes(), facade.getRelations(), null, facade.getViews?.(), 20_000)
      return ok([buildHubCheckPrompt(run.description, stageName, plan, run.hub, summary, 'ask'), '', ...forgeLanguageRules(run.languages)].join('\n'), { readOnly: true })
    }
    // The profile's answers: the run's, with these over them.
    const candidates = hubCandidates(plan, { scope: [], packs: propose.map((id) => ({ id, because: '' })), answers: [] })
    const scope: Record<string, ScopeAnswers> = { ...run.hub.scope }
    for (const [group, raw] of Object.entries(scopeArg)) {
      const questions = candidates.map((c) => c.pack.concern.scope).find((sc) => sc?.group === group)?.questions
        ?? packs.map((p) => p.concern.scope).find((sc) => sc?.group === group)?.questions
      if (!questions) return fail(`forge_hub_check: scope has no "${group}"; the profile's answers go under "${PROFILE_GROUP}"`)
      if (!raw || typeof raw !== 'object') return fail(`forge_hub_check: scope.${group} must map question keys to answers`)
      const answers: ScopeAnswers = { ...(scope[group] ?? {}) }
      for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const q = questions.find((x) => x.key === key)
        if (!q) return fail(`forge_hub_check: the project profile has no question ${key}; it asks ${questions.map((x) => x.key).join(', ')}`)
        const option = q.options.find((o) => o.value === value || o.label === value)
        if (!option) return fail(`forge_hub_check: ${group}.${key} must be one of ${q.options.map((o) => o.value).join(', ')}`)
        answers[key] = option.value
      }
      scope[group] = answers
    }
    const unanswered = groupsToAsk(candidates.map((c) => c.pack), { ...run.hub, scope })
    // The rules need the profile; a list the user gave (keep) does not.
    if (unanswered.length && !Array.isArray(args.keep)) {
      return fail(`forge_hub_check: answer the project profile first (${unanswered.flatMap((g) => g.questions.map((q) => q.key)).join(', ')}): pass the answers in scope, { "${PROFILE_GROUP}": { KEY: value } }`)
    }
    // Only a profile somebody answered: with a list of packs and no answers
    // the defaults are nobody's, and none is kept.
    for (const c of candidates) { const sc = c.pack.concern.scope; if (sc && scope[sc.group]) scope[sc.group] = fullScopeAnswers(sc.questions, scope[sc.group]) }
    const picked = pickedByRules(candidates, scope)
    if (args.apply !== true) {
      const left = candidates.filter((c) => !picked.includes(c))
      return ok([
        picked.length ? `The project profile switches on ${picked.length} pack${picked.length === 1 ? '' : 's'} of these:` : 'The project profile switches on none of these packs.',
        ...picked.map((c) => `- ${c.pack.id} | ${c.pack.name}${c.openFor.length ? '' : ' (proposed; comes in unbound until the C4 stage binds it)'}`),
        ...(left.length ? ['Off (the user may still add one with keep):', ...left.map((c) => `- ${c.pack.id} | ${c.pack.name}: on when ${whyOff(c.pack.concern.scope, scope[PROFILE_GROUP])}`)] : []),
        ...concernQuestionLines(picked.map((c) => c.pack)),
        '',
        'Show the user the picked packs and ask them to confirm or change the list, and to accept or change the answers to the picked packs\' questions (propose what the description settles). Then call forge_hub_check with the same scope and propose, apply: true, keep (if the user changed the list) and answers.',
      ].join('\n'), { readOnly: true })
    }
    const keepIds = Array.isArray(args.keep) ? args.keep.filter((k): k is string => typeof k === 'string') : picked.map((c) => c.pack.id)
    const stray = keepIds.filter((id) => !candidates.some((c) => c.pack.id === id))
    if (stray.length) return fail(`forge_hub_check: keep names ${stray.join(', ')}, none of this check's packs`)
    const answersArg = (args.answers ?? {}) as Record<string, Record<string, string>>
    const { bring, notNeeded, state } = decideHubCheck(candidates, keepIds, scope, run.hub, !!scope[PROFILE_GROUP])
    for (const c of bring) {
      const problem = answersProblem(c.pack, answersArg[c.pack.id] ?? {})
      if (problem) return fail(`forge_hub_check: ${c.pack.id}: ${problem}`)
    }
    const unread = bring.filter((c) => !this.catalogue!.docs.has(c.pack.id))
    if (unread.length) return fail(`forge_hub_check: ${unread.map((c) => `"${c.pack.id}"`).join(', ')} ${unread.length === 1 ? 'was' : 'were'} not read from the Hub; try again`)
    const data = facade.toDiagramData()
    const roots = data.nodes.filter((n) => !n.parentId)
    let top = roots.length ? Math.max(...roots.map((n) => n.y + n.height)) + IMPORT_GAP : 0
    const modelNodes = facade.getNodes()
    const decided: DecidedConcern[] = []
    const settled: Array<{ name: string; boundTo: string[]; proposed?: boolean }> = []
    const had: string[] = []
    let covered = 0
    for (const c of bring) {
      const concept = docToConcept(this.catalogue!.docs.get(c.pack.id)!)
      const bindTo = c.openFor.length ? concernBindTargets(c.pack, modelNodes, facade.getRelations(), metamodel) : []
      const waiting = alreadyProposed(c.pack, modelNodes)
      if (waiting) { had.push(`${c.pack.name}: ${waiting}.`); continue }
      const given = answersArg[c.pack.id] ?? {}
      const again = coverWithDecision(c.pack, bindTo, modelNodes, facade.getRelations(), Object.keys(given).length ? decisionText(concept, { ...concernAnswersOf(c.pack, undefined, scope), ...given }) : undefined)
      if (again) {
        data.relations.push(...again.relations.map((r) => ({ id: crypto.randomUUID(), ...r })))
        covered += again.relations.length
        if (!run.concerns.some((d) => d.packId === c.pack.id)) decided.push({ packId: c.pack.id, name: c.pack.name, concern: c.pack.concern.id, adrIds: [again.adr.id], fitnessIds: again.rules })
        had.push(`${alreadyDecided(c.pack.name, again.adr)}${bindTo.length ? ` It and its fitness functions now constrain ${bindTo.map((id) => `"${modelNodes[id].label}"`).join(', ')} too.` : ''}`)
        continue
      }
      const insert = buildConcernInsert(concept, {
        answers: { ...concernAnswersOf(c.pack, undefined, scope), ...(answersArg[c.pack.id] ?? {}) }, elements: bindTo.map((el) => modelNodes[el]), nodes: modelNodes, metamodel, today: new Date().toISOString().slice(0, 10),
        newId: () => crypto.randomUUID(), place: ({ height }) => { const at = { x: 0, y: top }; top += height + IMPORT_GAP; return at },
        takenNames: { views: (data.views ?? []).map((v) => v.name) },
      })
      data.nodes.push(...Object.values(insert.nodes))
      data.relations.push(...Object.values(insert.relations))
      data.views = [...(data.views ?? []), ...insert.views]
      decided.push(decidedConcern(c.pack, insert))
      settled.push({ name: c.pack.name, boundTo: bindTo, proposed: bringsProposed(insert) })
    }
    if (notNeeded.length) {
      const nodes = Object.fromEntries(data.nodes.map((n) => [n.id, n]))
      const existing = notNeededAdrOf(nodes)
      const { node, constrains } = notNeededConcernsAdr(notNeeded.map((c) => ({ pack: c.pack, openFor: c.openFor })), new Date().toISOString().slice(0, 10), existing)
      let adrId = existing?.id
      if (existing) Object.assign(existing, node.properties)
      else {
        adrId = crypto.randomUUID()
        data.nodes.push({ id: adrId, type: node.type, label: node.label, x: 0, y: top, width: 220, height: 90, collapsed: false, ...node.properties } as unknown as C4Node)
      }
      for (const target of constrains) {
        if (!data.relations.some((r) => r.sourceId === adrId && r.targetId === target && r.relationType === 'constrains')) data.relations.push({ id: crypto.randomUUID(), sourceId: adrId!, targetId: target, relationType: 'constrains' } as C4Relation)
      }
    }
    const changed = settled.length > 0 || covered > 0 || notNeeded.length > 0
    const lines = [
      ...(settled.length ? [settledConcernsLine(settled, Object.fromEntries(data.nodes.map((n) => [n.id, n])))] : had.length ? [] : ['Brought in no pack.']),
      ...had,
      ...(settled.some((s) => !s.boundTo.length) ? ['Those unbound come in before the elements they are about; the C4 stage links them.'] : []),
      ...(notNeeded.length ? [`Recorded as not needed, in the ADR "${NOT_NEEDED_LABEL}": ${notNeeded.map((c) => c.pack.name).join(', ')}.`] : []),
      'Go on with the next stage (forge_clarify), or forge_finish after Review.',
    ]
    return ok(lines.join('\n'), {
      readOnly: !changed,
      ...(changed ? { data } : {}),
      ...(scope[PROFILE_GROUP] ? { profile: scope[PROFILE_GROUP] } : {}),
      commit: () => { run.hub = state; markChecked(); run.concerns = [...run.concerns, ...decided] },
    })
  }

  /** Where the run stands, for Studio (see forgeRunStatus); null without a
   *  run. `closing` marks a run the server is leaving unfinished. */
  status(closing = false): Omit<ForgeRunStatus, 'version' | 'updatedAt'> | null {
    const run = this.run
    if (!run) return null
    return {
      ...(run.needId && run.needLabel ? { need: { id: run.needId, label: run.needLabel } } : {}),
      startedAt: run.startedAt,
      state: run.finished ? 'finished' : closing ? 'closed' : 'active',
      stages: FORGE_STAGES.map((stage) => {
        const state = run.stages[stage.id]
        if (state?.status === 'done') {
          return {
            id: stage.id,
            status: 'done' as const,
            ...(state.summary ? { summary: state.summary } : {}),
            added: { nodes: state.added?.nodes.length ?? 0, relations: state.added?.relations.length ?? 0 },
            ...(state.refinements?.length ? { refined: state.refinements.length } : {}),
          }
        }
        if (state?.status === 'generating') return { id: stage.id, status: 'generating' as const, ...(state.pending ? { asking: true } : {}) }
        const why = run.skipped.get(stage.id)
        if (why !== undefined) return { id: stage.id, status: 'skipped' as const, reason: why }
        // A finished run asks nothing any more: a stage clarified but not run is pending.
        return { id: stage.id, status: run.clarified.has(stage.id) && !run.finished ? 'clarifying' as const : 'pending' as const }
      }),
    }
  }

  private ids(facade: ModelFacade): ModelIds {
    return modelIdsOf({ nodes: facade.getNodes(), relations: facade.getRelations(), views: facade.getViews?.() ?? {} })
  }
}
