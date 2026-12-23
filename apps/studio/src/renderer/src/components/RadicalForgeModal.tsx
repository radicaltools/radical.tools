import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { runAIPrompt, type ForgeProgressEvent, type RunnerTool, type ToolCallDetail } from '../ai/runner'
import { activeProviderNeedsKey, loadAISettings } from '../ai/settings'
import { getAdapter } from '../ai/registry'
import { useDiagramFacade } from '../ai/useDiagramFacade'
import {
  FORGE_ARRANGEMENTS,
  FORGE_STAGES,
  FORGE_VIEW_NAMES,
  PRIMARY_TYPE_IDS_FOR_STAGE,
  PROPOSE_REFINEMENT_TOOL,
  acceptedRefinements,
  applyProposal,
  idsAddedSince,
  FORGE_GAP_LIMIT,
  CONCERN_QUESTION_PREFIX,
  CONCERNS_QUESTION_ID,
  buildStageFixPrompt,
  buildCheckFixPrompt,
  goOneByOne,
  oneCounts,
  changeFeedback,
  formatChangeFeedback,
  ruleBehind,
  orderForgeFindings,
  type OneItem,
  type OneOutcome,
  forgeCheckGuard,
  SETTLE_CONCERN,
  SETTLE_CONCERN_TOOL,
  quotesDescription,
  type ForgeCheck,
  forgeLanguageRules,
  stageIssues,
  stageWordIssues,
  WORD_STAGES,
  trialProposal,
  arrangeForgeGroup,
  buildForgeStagePrompt,
  buildPriorStagesBlock,
  defaultForgeStructure,
  describeProposal,
  describeRefinement,
  fileIntoForgeViews,
  dropEmptyForgeViews,
  openForgeStageViews,
  findForgeView,
  forgeArrangeGroups,
  forgeGaps,
  bindUnboundConcerns,
  buildConcernsBlock,
  concernAnswersOf,
  concernBindTargets,
  decidedConcern,
  keptConcernPacks,
  notNeededAdrOf,
  notNeededConcernsAdr,
  settledConcernsLine,
  bringsProposed,
  planHubCheck,
  hubCheckFollows,
  buildHubCheckPrompt,
  hubCandidates,
  hubCheckQuestions,
  shownHubQuestions,
  rescopedChoice,
  decideHubCheck,
  scopeOfForm,
  packInScope,
  emptyHubCheckState,
  SCOPE_QUESTION_PREFIX,
  type HubCheckState,
  type HubCandidate,
  type DecidedConcern,
  forgeStageView,
  formatClarificationAnswers,
  formatForgeGaps,
  formatProposal,
  needLabelFromDescription,
  parseProposal,
  radicalViewpoints,
  refinementGuard,
  rejectRefinements,
  snapshotOf,
  stageRefinements,
  type ClarifyStageQuestion,
  type ForgeArrangeGroup,
  type ForgeArrangement,
  type ForgeGap,
  type ForgeNeedRef,
  type ForgeProposal,
  type ForgeRefinement,
  type ProposalLine,
  type RefinementGuardState,
  type ForgeStageId,
  type ForgeStructure,
} from '@radical/common/ai/forge'
import { buildGherkinFiles } from '@radical/common/formats/exportGherkin'
import { downloadGherkinFiles } from '../export/downloadGherkinFiles'
import { useHubStore } from '@radical/ui/store/hubStore'
import { alreadyProposed, answersProblem, concernPacks, coverWithDecision, decisionStatus, decisionText, type ConcernPack } from '@radical/common/concerns'
import { keysOnTop } from '@radical/ui/components/keysHere'
import { importConcernPackIntoDiagram } from '../hub/importConcept'
import { askClarifyingQuestions, askHubCheck } from '../ai/forgeClarify'
import { buildContextMessage } from '@radical/common/ai/systemPrompt'
import { addTokenUsage, type AISettings, type ChatMessage, type TokenUsage } from '../ai/types'
import { emptyReport, mergeReport, type ApplyReport } from '@radical/common/ai/diagramFacade'
import type { ToolGroup, ToolRunContext } from '@radical/common/ai/tools'
import type { C4Node, C4Relation, DiagramView } from '@radical/common/c4'
import { generateWireframe } from '../ai/mockupWireframe'
import { FORGE_WRITING_NOTICE, useLocalForgeStore } from '../ai/forgeRun'
import { readForgeRun, removeForgeRun, writeForgeRun } from '../ai/forgeRunState'
import { useDocumentsStore } from '../store/documentStore'
import { AiNote, ElementPill, ForgeAlert, ForgeCard, ForgeCheckCard, ForgeStepper, OneByOneCard, type CheckView, GapText, ProgressEvent, ProposalDiff, StatTiles, showElement, type StepItem } from './ForgePanelParts'
import { MarkdownText } from '@radical/ui/components/MarkdownText'
import { addedSince, currentModelIds, removeAdded, type ModelIds } from '../ai/forgeStageOutput'
import { saveForgeBase } from '../persistence/branchChanges'
import { forgeCheckNow, openConcern, saveForgeGate, saveProjectProfile, useProjectProfile } from '../persistence/inspector'
import { PROFILE_GROUP } from '@radical/common/concernScope'

type ClarifyStatus = 'asking' | 'form' | 'done'

/** Batch wireframe generation after the Mockups stage — one tool-less call
 *  per mockup (ai/mockupWireframe.ts), run sequentially so a large batch
 *  doesn't trip provider rate limits. */
interface WireframeRun {
  total: number
  done: number
  failed: number
  /** Label of the mockup currently being drawn (while running). */
  current?: string
  running: boolean
}
type ClarifyAnswers = Record<string, string | string[]>

/** After a stage: its new elements per view, and what the user did with
 *  them — kept in a row, column or grid, and/or laid out. */
interface StageArrange {
  groups: ForgeArrangeGroup[]
  arranged?: ForgeArrangement
  laidOut?: boolean
  message?: string
  failed?: boolean
}

const ARRANGEMENT_LABELS: Record<ForgeArrangement, string> = { row: 'Row', column: 'Column', grid: 'Grid' }

/** "requirement 1, scenario 2": what the refinements touched, by type. */
function refinedSummary(items: ForgeRefinement[]): string {
  const counts = new Map<string, number>()
  for (const r of items) counts.set(r.type, (counts.get(r.type) ?? 0) + 1)
  return [...counts].map(([type, n]) => `${type} ${n}`).join(', ')
}

/** What a stage did to earlier stages: what the user accepted of its
 *  proposals so far, and after the stage what of that it still refines, as
 *  acceptedRefinements lists it. `declined` counts the proposals turned down. */
interface StageRefinements {
  items: ForgeRefinement[]
  declined: number
}

/** A proposal the running stage waits on: what it found, exactly what it
 *  would write, and the answer the user is typing. */
interface PendingProposal {
  stageId: ForgeStageId
  proposal: ForgeProposal
  lines: ProposalLine[]
  reply: string
}

interface ProposalAnswer {
  accept: boolean
  reply: string
}

interface ProgressEntry {
  id: number
  kind: 'text' | 'action'
  text: string
  ok?: boolean
  /** What the call did, in parts: drawn as pills. */
  detail?: ToolCallDetail
  /** Why a call failed or was refused. */
  reason?: string
}

const DOCK_KEY = 'radical-forge-dock'
const clampDockWidth = (w: number): number => Math.round(Math.max(380, Math.min(w, Math.max(380, window.innerWidth * 0.6))))
/** Whether the panel is docked at the right (the default), and the column's width. */
function readDock(): { docked: boolean; width: number } {
  try {
    const v = JSON.parse(localStorage.getItem(DOCK_KEY) ?? '{}') as { docked?: unknown; width?: unknown }
    // A column by default: the panel covers nothing of the model unless the
    // user floats it.
    return { docked: v.docked !== false, width: typeof v.width === 'number' ? clampDockWidth(v.width) : 480 }
  } catch { return { docked: true, width: 480 } }
}
function writeDock(dock: { docked: boolean; width: number }): void {
  try { localStorage.setItem(DOCK_KEY, JSON.stringify(dock)) } catch { /* not kept */ }
}

/** The Hub check after a stage (hubCheck.ts in @radical/common): asking the
 *  AI, the form shown, or done; the packs it is about (by id, as kept with
 *  the run), its questions and answers, the page shown, and what it did. */
interface HubStep {
  status: 'asking' | 'form' | 'done'
  candidates: Array<{ packId: string; openFor: string[]; because?: string }>
  questions: ClarifyStageQuestion[]
  answers: ClarifyAnswers
  /** The answers the questions started at: what Skip takes. */
  defaults: ClarifyAnswers
  page: number
  note?: string
}

/** A page of a stage's questions: its own (key '') or one concern pack's. */
interface ClarifyPage { key: string; pack?: ConcernPack; questions: ClarifyStageQuestion[] }

/** The pack a concern pack's question belongs to (its id), or null. */
function packOfQuestion(id: string): string | null {
  return id.startsWith(CONCERN_QUESTION_PREFIX) ? id.slice(CONCERN_QUESTION_PREFIX.length).split(':')[0] : null
}
interface StageProgress {
  round: number
  entries: ProgressEntry[]
  usage?: TokenUsage
}
/** Compact "3.2K" style formatting — token counts get large fast across a
 *  multi-stage Forge run, and nobody needs the exact digit. */
function formatTokenCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n)
}
/** Caps the live feed so a long run doesn't grow the DOM unbounded — only
 *  the tail is ever shown anyway. */
const PROGRESS_ENTRY_LIMIT = 40
/** Tool-calling rounds a stage takes at a time; one that runs into it stops,
 *  to be kept generating, generated again, or left with what it made. */
const STAGE_ROUND_LIMIT = 40
const FORGE_CHECK_ITERATIONS = 6
/** Tool-calling rounds of the AI call that fixes one gap or finding. */
const ONE_ITEM_ITERATIONS = 4

/** The model's check as the panel keeps it (plain data, kept with the run). */
function checkViewOf(check: ForgeCheck, fixed?: number, outcomes?: OneOutcome[]): CheckView {
  const item = (f: ForgeCheck['toFix'][number]) => ({ key: f.key, rule: f.rule, message: f.message, ...(f.code ? { code: f.code } : {}), ...(f.nodeId ? { nodeId: f.nodeId } : {}) })
  return { passes: check.passes, gate: check.gate, toFix: check.toFix.map(item), toSettle: check.toSettle.map(item), ...(fixed ? { fixed } : {}), ...(outcomes?.length ? { outcomes } : {}) }
}
const PROGRESS_VISIBLE_COUNT = 7

interface Props {
  open: boolean
  /** Opened again after it was closed or another run panel took its place:
   *  the run goes on where it was, not afresh. */
  resume?: boolean
  /** ✕ or Esc: hides the panel; the run goes on. */
  onClose: () => void
  /** Done after the run finished: the next opening starts afresh. */
  onFinish?: () => void
  /** Told when a stage starts or stops generating. */
  onBusy?: (busy: boolean) => void
}

type WizardStep = 'input' | ForgeStageId | 'export'

const STEP_ORDER: WizardStep[] = ['input', ...FORGE_STAGES.map((s) => s.id), 'export']
export const STEP_LABELS: Record<WizardStep, string> = {
  input: 'Description',
  requirements: 'Requirements',
  domain: 'Domain',
  c4: 'C4',
  fitness: 'Fitness',
  scenarios: 'Scenarios',
  states: 'States',
  processes: 'Processes',
  mockups: 'Mockups',
  review: 'Review',
  export: 'Finish',
}

/** Browser-only text-file picker (mirrors documentStore.ts's defaultWebFilePicker,
 *  scoped to plain-text description files instead of .radical/.json). */
function pickTextFile(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.txt,.md,text/plain,text/markdown'
    input.style.display = 'none'
    let settled = false
    const finish = (v: string | null): void => {
      if (settled) return
      settled = true
      try { document.body.removeChild(input) } catch { /* already gone */ }
      resolve(v)
    }
    input.addEventListener('change', () => {
      const f = input.files?.[0]
      if (!f) { finish(null); return }
      const reader = new FileReader()
      reader.onload = () => finish(String(reader.result ?? ''))
      reader.onerror = () => finish(null)
      reader.readAsText(f)
    })
    const onFocus = (): void => {
      window.removeEventListener('focus', onFocus)
      setTimeout(() => { if (!input.files || input.files.length === 0) finish(null) }, 300)
    }
    window.addEventListener('focus', onFocus)
    document.body.appendChild(input)
    input.click()
  })
}

/** A canvas: a stage runs on it, so its new elements are placed there. */
const isCanvas = (view: DiagramView | undefined): boolean => !!view && (!view.kind || view.kind === 'static')

const NO_NODES: Record<string, C4Node> = {}

/** Records open concerns as not needed for this system, in the one
 *  accepted ADR that holds them all (made, or added to when the model has
 *  it), constraining where each is open (notNeededConcernsAdr). Those open
 *  for nothing are left out. Null when none is recorded. */
function recordNotNeeded(diagram: ReturnType<typeof useDiagramFacade>, packs: ConcernPack[]): string | null {
  const entries = packs
    .map((pack) => ({ pack, openFor: concernBindTargets(pack, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.()) }))
    .filter((e) => e.openFor.length)
  if (!entries.length) return null
  const existing = notNeededAdrOf(diagram.getNodes())
  const { node, constrains } = notNeededConcernsAdr(entries, new Date().toISOString().slice(0, 10), existing)
  let id: string
  if (existing) {
    id = existing.id
    diagram.updateNode(id, node.properties as unknown as Partial<C4Node>)
  } else {
    id = diagram.addNode({ type: node.type, label: node.label, x: 0, y: 0, width: 220, height: 90, collapsed: false, ...node.properties } as unknown as Omit<C4Node, 'id'>)
  }
  const relations = Object.values(diagram.getRelations())
  for (const target of constrains) {
    if (relations.some((r) => r.sourceId === id && r.targetId === target && r.relationType === 'constrains')) continue
    diagram.addRelation({ sourceId: id, targetId: target, relationType: 'constrains' } as Omit<C4Relation, 'id'>)
  }
  return id
}
const NO_RELATIONS: Record<string, C4Relation> = {}

export function RadicalForgeModal({ open, resume = false, onClose, onFinish = onClose, onBusy }: Props): React.ReactElement | null {
  const [step, setStep] = useState<WizardStep>('input')
  const [description, setDescription] = useState('')
  /** The `need` node the description lives in — picked on the Description
   *  step, or created from the typed text when the run starts (ensureNeed).
   *  null = a new need will be created. */
  const [needId, setNeedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { onBusy?.(busy) }, [busy, onBusy])
  const [error, setError] = useState<string | null>(null)
  const [stageReports, setStageReports] = useState<Partial<Record<ForgeStageId, ApplyReport>>>({})
  /** The stages that hit the round limit without finishing: they may be regenerated or kept. */
  const [stoppedStages, setStoppedStages] = useState<Partial<Record<ForgeStageId, boolean>>>({})
  const [stageSummaries, setStageSummaries] = useState<Partial<Record<ForgeStageId, string>>>({})
  /** What the model's check.json says of the model after the Review stage
   *  (and on the Finish step), the implementation left out. */
  const [modelCheck, setModelCheck] = useState<CheckView | null>(null)
  /** The rounds of the check run from the Finish step. */
  const [checkFixing, setCheckFixing] = useState(false)
  /** What came of each gap the Review went through one by one. */
  const [oneByOneByStage, setOneByOneByStage] = useState<Partial<Record<ForgeStageId, OneOutcome[]>>>({})
  /** The finding being fixed now, at Finish. */
  const [checkNow, setCheckNow] = useState<string | null>(null)
  /** The Finish step's first check of the model, and the rounds it starts. */
  const [finishChecking, setFinishChecking] = useState(false)
  const [aiSettings, setAiSettings] = useState<AISettings>(() => loadAISettings())
  const [clarifyStatusByStage, setClarifyStatusByStage] = useState<Partial<Record<ForgeStageId, ClarifyStatus>>>({})
  const [clarifyQuestionsByStage, setClarifyQuestionsByStage] = useState<Partial<Record<ForgeStageId, ClarifyStageQuestion[]>>>({})
  const [clarifyAnswersByStage, setClarifyAnswersByStage] = useState<Partial<Record<ForgeStageId, ClarifyAnswers>>>({})
  /** Whether the user accepted the answers the model took from the
   *  description, per stage; the answers are confirmed only after. */
  /** The answers taken from the description the user accepted, by stage and
   *  page of the questions (a pack's id; '' for the stage's own questions). */
  const [proposalsAcceptedByStage, setProposalsAcceptedByStage] = useState<Partial<Record<ForgeStageId, Record<string, boolean>>>>({})
  /** The page of the questions shown: 0 the stage's own and the choice of
   *  packs, then one page per pack kept. */
  const [packPageByStage, setPackPageByStage] = useState<Partial<Record<ForgeStageId, number>>>({})
  /** What each stage's last run added, for its result (stageAddedRef keeps it for Regenerate). */
  const [addedByStage, setAddedByStage] = useState<Partial<Record<ForgeStageId, ModelIds & { fromPacks: string[] }>>>({})
  const [progressByStage, setProgressByStage] = useState<Partial<Record<ForgeStageId, StageProgress>>>({})
  /** Running total across every stage generated so far this wizard session —
   *  undefined until the first stage with usage data completes. */
  const [sessionUsage, setSessionUsage] = useState<TokenUsage | undefined>(undefined)
  const [wireframeRun, setWireframeRun] = useState<WireframeRun | null>(null)
  /** The user answered Not now to drawing the wireframes after the Mockups stage. */
  const [wireframesDeclined, setWireframesDeclined] = useState(false)
  /** The header's ⋯ menu: open, and its box (a click outside closes it). */
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!menuOpen) return
    const away = (e: PointerEvent): void => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false) }
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); setMenuOpen(false) } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc, true) }
  }, [menuOpen])
  const [arrangeByStage, setArrangeByStage] = useState<Partial<Record<ForgeStageId, StageArrange>>>({})
  const [refinementsByStage, setRefinementsByStage] = useState<Partial<Record<ForgeStageId, StageRefinements>>>({})
  const [pendingProposal, setPendingProposal] = useState<PendingProposal | null>(null)
  // Settles the proposal the stage waits on with the user's answer.
  const answerRef = useRef<((answer: ProposalAnswer) => void) | null>(null)
  /** The gaps the model had right after each stage, by the rules of the stages done. */
  const [gapsByStage, setGapsByStage] = useState<Partial<Record<ForgeStageId, ForgeGap[]>>>({})
  /** The packs the Hub checks brought in: every later stage is told they
   *  are decided, and those still unbound after C4 are bound where they
   *  apply (a ref, as runStage reads it right after it is set). */
  const decidedRef = useRef<DecidedConcern[]>([])
  /** What the run's Hub checks settled: the project profile's answers, the
   *  packs decided. A profile kept with the model stands over the run's. */
  const [ownHubState, setHubState] = useState<HubCheckState>(emptyHubCheckState)
  const profile = useProjectProfile()
  const hubState = useMemo((): HubCheckState => (profile ? { ...ownHubState, scope: { ...ownHubState.scope, [PROFILE_GROUP]: profile } } : ownHubState), [ownHubState, profile])
  /** The Hub check before the C4 stage and after it, kept by the stage it follows. */
  const [hubByStage, setHubByStage] = useState<Partial<Record<ForgeStageId, HubStep>>>({})
  const [layingOut, setLayingOut] = useState(false)
  /** Furthest step reached by normal forward navigation — stepper tabs past
   *  it stay disabled. An early finish jumps to the last step without
   *  raising this, so stages the user never reached can't be opened from
   *  the stepper (they resume via ← Back instead). */
  const [reachedIndex, setReachedIndex] = useState(0)
  /** Stage the user explicitly finished the run at ("Finish here"), or null
   *  when the run went through every stage / hasn't finished. */
  const [finishedAt, setFinishedAt] = useState<ForgeStageId | null>(null)
  /** The view structure the run files into, picked on the Description step:
   *  Radical with the viewpoints ticked under Customise, or Layer canvases. */
  const [structureKind, setStructureKind] = useState<ForgeStructure['kind']>('radical')
  const [chosenViewpoints, setChosenViewpoints] = useState<string[]>([])
  const [customising, setCustomising] = useState(false)
  const progressIdRef = useRef(0)
  const progressListRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  // Stages the clarify effect below has already started for this wizard run
  // — a ref, not state, so starting a fetch doesn't itself change an effect
  // dependency (see the effect for why that would matter).
  const clarifyStartedRef = useRef<Set<ForgeStageId>>(new Set())
  // What each stage's last run added, so Regenerate can take it out first.
  const stageAddedRef = useRef<Partial<Record<ForgeStageId, ModelIds>>>({})
  const diagram = useDiagramFacade()

  const currentStageId: ForgeStageId | null = FORGE_STAGES.some((s) => s.id === step) ? (step as ForgeStageId) : null

  const hubConcepts = useHubStore((s) => s.concepts)
  const fetchHubConcepts = useHubStore((s) => s.fetchConcepts)
  const loadHubConcept = useHubStore((s) => s.loadConcept)
  // Whether the Hub's index is in: a stage that offers concern packs asks
  // only then, else it asked with no pack at all, the baseline ones too.
  const hubSettled = useHubStore((s) => !s.loading && s.hub !== null)
  // Metamodels without the governance `need` type (plain C4, custom ones)
  // run Forge as before, without storing the description in the model.
  const hasNeedType = useDiagramStore((s) => !!s.metamodel?.nodeTypes.need)
  const metamodel = useDiagramStore((s) => s.metamodel)
  const viewpointChoices = useMemo(() => radicalViewpoints(metamodel), [metamodel])
  const structure = useMemo<ForgeStructure>(
    () => (structureKind === 'radical' ? { kind: 'radical', viewpoints: chosenViewpoints } : { kind: 'layers' }),
    [structureKind, chosenViewpoints],
  )

  // The run is kept for its model, in this browser, across a reload
  // (forgeRunState.ts). A run read back is not reset by the next opening.
  const docId = useDocumentsStore((s) => s.activeId)
  const restoredRef = useRef(false)
  // The stage being generated, with the model before it: kept with the run,
  // so a reload in its middle knows what it had made (taken out by Generate).
  const generatingRef = useRef<{ stageId: ForgeStageId; before: ModelIds } | null>(null)
  const interruptRef = useRef<{ stageId: ForgeStageId; before: ModelIds } | null>(null)
  const [interruptedStage, setInterruptedStage] = useState<ForgeStageId | null>(null)

  // A clean run: when the wizard opens after a finished run (or for the
  // first time), and on New run. Closed with ✕ or Esc, or put aside for
  // another run panel, it comes back where it was, the run going on meanwhile.
  const resetRun = useCallback((): void => {
    setStep('input')
    setDescription('')
    setNeedId(null)
    setBusy(false)
    setError(null)
    setStageReports({})
    setStageSummaries({})
    setModelCheck(null)
    setAiSettings(loadAISettings())
    setClarifyStatusByStage({})
    setClarifyQuestionsByStage({})
    setClarifyAnswersByStage({})
    setProgressByStage({})
    setSessionUsage(undefined)
    setWireframeRun(null)
    setWireframesDeclined(false)
    setArrangeByStage({})
    setRefinementsByStage({})
    setPendingProposal(null)
    setGapsByStage({})
    setOneByOneByStage({})
    setHubState(emptyHubCheckState())
    setHubByStage({})
    setPackPageByStage({})
    setAddedByStage({})
    setProposalsAcceptedByStage({})
    decidedRef.current = []
    setReachedIndex(0)
    setFinishedAt(null)
    // The structure the model already has, or Radical.
    const { metamodel: mm, views } = useDiagramStore.getState()
    const preset = defaultForgeStructure(mm, views)
    setStructureKind(preset.kind)
    setChosenViewpoints(preset.kind === 'radical' ? preset.viewpoints : radicalViewpoints(mm).filter((c) => c.chosen).map((c) => c.id))
    setCustomising(false)
    clarifyStartedRef.current = new Set()
    stageAddedRef.current = {}
  }, [])
  const resumeRef = useRef(resume)
  resumeRef.current = resume
  useEffect(() => {
    if (!open || resumeRef.current) return
    if (restoredRef.current) { restoredRef.current = false; return }
    resetRun()
  }, [open, resetRun])

  // The run as kept: plain data, the in-flight parts left out (a proposal
  // waiting, a clarify call asking) and the stage being generated named.
  const keptRun = (): Record<string, unknown> => ({
    step, description, needId, stageReports, stoppedStages, stageSummaries, modelCheck,
    clarifyStatusByStage, clarifyQuestionsByStage, clarifyAnswersByStage, proposalsAcceptedByStage, packPageByStage,
    addedByStage, sessionUsage, wireframesDeclined, arrangeByStage, refinementsByStage, gapsByStage, hubState, oneByOneByStage,
    // A Hub check cut off while it asked asks again.
    hubByStage: Object.fromEntries(Object.entries(hubByStage).filter(([, h]) => h?.status !== 'asking')),
    reachedIndex, finishedAt, structureKind, chosenViewpoints,
    usageByStage: Object.fromEntries(Object.entries(progressByStage).map(([k, p]) => [k, p?.usage])),
    decided: decidedRef.current, stageAdded: stageAddedRef.current,
    clarifyStarted: [...clarifyStartedRef.current], generating: generatingRef.current ?? interruptRef.current,
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- What was kept as JSON; every field is read with a default.
  const applyKeptRun = (k: Record<string, any>): void => {
    setStep(k.step ?? 'input')
    setDescription(k.description ?? '')
    setNeedId(k.needId ?? null)
    setBusy(false)
    setError(null)
    setStageReports(k.stageReports ?? {})
    setStoppedStages(k.stoppedStages ?? {})
    setStageSummaries(k.stageSummaries ?? {})
    setModelCheck(k.modelCheck ?? null)
    // A clarify call cut off by the reload asks again.
    const asking = new Set(Object.entries(k.clarifyStatusByStage ?? {}).filter(([, v]) => v === 'asking').map(([id]) => id))
    setClarifyStatusByStage(Object.fromEntries(Object.entries(k.clarifyStatusByStage ?? {}).filter(([id]) => !asking.has(id))))
    setClarifyQuestionsByStage(k.clarifyQuestionsByStage ?? {})
    setClarifyAnswersByStage(k.clarifyAnswersByStage ?? {})
    setProposalsAcceptedByStage(k.proposalsAcceptedByStage ?? {})
    setPackPageByStage(k.packPageByStage ?? {})
    setAddedByStage(k.addedByStage ?? {})
    setSessionUsage(k.sessionUsage)
    setWireframeRun(null)
    setWireframesDeclined(!!k.wireframesDeclined)
    setArrangeByStage(k.arrangeByStage ?? {})
    setRefinementsByStage(k.refinementsByStage ?? {})
    setGapsByStage(k.gapsByStage ?? {})
    setOneByOneByStage(k.oneByOneByStage ?? {})
    setHubState(k.hubState ?? emptyHubCheckState())
    setHubByStage(k.hubByStage ?? {})
    setPendingProposal(null)
    setReachedIndex(k.reachedIndex ?? 0)
    setFinishedAt(k.finishedAt ?? null)
    if (k.structureKind) setStructureKind(k.structureKind)
    if (Array.isArray(k.chosenViewpoints)) setChosenViewpoints(k.chosenViewpoints)
    setProgressByStage(Object.fromEntries(Object.entries(k.usageByStage ?? {}).map(([id, usage]) => [id, { round: 0, entries: [], ...(usage ? { usage } : {}) }])))
    decidedRef.current = [...(k.decided ?? []), ...(k.reviewDecided ?? [])]
    stageAddedRef.current = k.stageAdded ?? {}
    clarifyStartedRef.current = new Set((k.clarifyStarted ?? []).filter((id: ForgeStageId) => !asking.has(id)))
    // A stage the reload cut off: what it made is in the model; Generate takes it out first.
    interruptRef.current = k.generating ?? null
    setInterruptedStage(k.generating?.stageId ?? null)
  }
  // Read back when Studio opens a model, and on a switch to another model.
  const keptForRef = useRef<string | null | undefined>(undefined)
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    if (keptForRef.current === docId || busy) return
    const first = keptForRef.current === undefined
    let current = true
    void (docId ? readForgeRun(docId) : Promise.resolve(null)).then((kept) => {
      if (!current) return
      // Kept from here on: nothing is written for a model before it is read.
      keptForRef.current = docId
      if (kept) { applyKeptRun(kept.state); restoredRef.current = !openRef.current; return }
      if (!first) resetRun()
    })
    return () => { current = false }
  }, [docId]) // eslint-disable-line react-hooks/exhaustive-deps -- A run is read once per model, not at every step of it.
  // Kept as it changes; a run not begun (nothing written) is kept as none.
  useEffect(() => {
    if (!docId || keptForRef.current !== docId) return
    const begun = step !== 'input' || description.trim() !== ''
    const t = setTimeout(() => { void (begun ? writeForgeRun(docId, keptRun()) : removeForgeRun(docId)) }, 200)
    return () => clearTimeout(t)
  })

  // Docked: a column at the window's right edge, the rest of the app made
  // narrower beside it instead of covered (the choice and width kept).
  const [docked, setDocked] = useState(() => readDock().docked)
  const [dockWidth, setDockWidth] = useState(() => readDock().width)
  useEffect(() => {
    const body = document.body
    body.classList.toggle('forge-docked', open && docked)
    document.documentElement.style.setProperty('--forge-dock-w', `${dockWidth}px`)
    return () => { body.classList.remove('forge-docked') }
  }, [open, docked, dockWidth])
  const toggleDock = useCallback(() => {
    setDocked((d) => { writeDock({ docked: !d, width: dockWidth }); return !d })
  }, [dockWidth])
  const startDockResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault()
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    let width = dockWidth
    const move = (ev: PointerEvent): void => {
      width = clampDockWidth(window.innerWidth - ev.clientX)
      setDockWidth(width)
    }
    const up = (): void => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      writeDock({ docked: true, width })
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
  }, [dockWidth])

  // What the run does, for the Forge button while the panel is hidden.
  const runStageTitle = FORGE_STAGES.find((st) => st.id === step)?.title ?? null
  useEffect(() => {
    useLocalForgeStore.setState({
      phase: runStageTitle ? (busy && !pendingProposal ? 'working' : 'waiting') : null,
      stage: runStageTitle,
      hidden: !open,
      writing: busy || finishChecking,
    })
  }, [open, busy, finishChecking, pendingProposal, runStageTitle])
  // Any other way out of Designer during a run (a route, a command): back to
  // Designer at once, said; Viewer keeps no edit (autosave.ts).
  const running = busy || finishChecking || runStageTitle !== null
  useEffect(() => {
    if (!running) return
    // A run that begins, or comes back after a reload, finds Studio where it
    // is: out of Viewer or Presenter at once (Studio opens in Viewer by default).
    const now = useDiagramStore.getState()
    if (now.appMode === 'viewer' || now.appMode === 'presenter') now.setAppMode('designer')
    return useDiagramStore.subscribe((s, prev) => {
      if (s.appMode === prev.appMode || s.appMode === 'designer' || prev.appMode !== 'designer') return
      s.setAppMode('designer')
      s.pushNotification(FORGE_WRITING_NOTICE, 'info')
    })
  }, [running])

  useEffect(() => {
    if (open) fetchHubConcepts()
  }, [open, fetchHubConcepts])

  // Keep settings fresh if the user opens "AI providers…" mid-wizard.
  useEffect(() => {
    if (!open) return
    const refresh = (): void => setAiSettings(loadAISettings())
    window.addEventListener('storage', refresh)
    window.addEventListener('radical:ai-settings-changed', refresh as EventListener)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('radical:ai-settings-changed', refresh as EventListener)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    // Not under a dialog opened over the panel: Esc is that dialog's.
    // Closing hides the panel: the run goes on, a stage being generated too.
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape' && keysOnTop(panelRef.current, e)) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const providerLabel = getAdapter(aiSettings.active).label
  const needsKey = activeProviderNeedsKey(aiSettings)
  const unavailableReason = !aiSettings.enabled
    ? 'AI features are disabled.'
    : needsKey
      ? `Set an API key for ${providerLabel} first.`
      : null

  const openAISettings = useCallback(() => {
    window.dispatchEvent(new CustomEvent('radical:open-ai-settings'))
  }, [])

  const handleUpload = useCallback(async () => {
    const text = await pickTextFile()
    if (text) setDescription(text)
  }, [])

  // The Hub's concern packs: the Hub check before and after C4 brings them in.
  const packs = useMemo(() => concernPacks(hubConcepts), [hubConcepts])

  // Fires once per stage, the moment it becomes current: asks the model
  // whether it needs clarifying questions before generating. Skips the call
  // entirely when AI isn't configured (Generate is disabled anyway) or the
  // stage was already generated (revisiting a done stage shouldn't re-ask).
  //
  // Guards re-entry with a ref (clarifyStartedRef), not the clarifyStatusByStage
  // state this effect itself sets: putting that state in the dependency array
  // made every setClarifyStatusByStage call re-trigger the effect, whose
  // cleanup then set `cancelled = true` on the in-flight request before the
  // re-run's own guard bailed out (status was already non-empty) — the
  // response would arrive, see `cancelled`, and silently no-op, leaving the
  // stage stuck on "Checking for clarifying questions…" forever. Reading
  // stageReports/unavailableReason/description/aiSettings
  // without listing them is deliberate for the same reason — this is a
  // fire-once-per-stage-entry effect, not a sync-on-every-change one.
  useEffect(() => {
    if (!open || !currentStageId) return
    if (clarifyStartedRef.current.has(currentStageId)) return
    if (stageReports[currentStageId] || unavailableReason) {
      clarifyStartedRef.current.add(currentStageId)
      setClarifyStatusByStage((s) => ({ ...s, [currentStageId]: 'done' }))
      return
    }
    clarifyStartedRef.current.add(currentStageId)
    const stage = FORGE_STAGES.find((s) => s.id === currentStageId)!
    setClarifyStatusByStage((s) => ({ ...s, [currentStageId]: 'asking' }))
    // So the model doesn't re-ask something the user already answered in an
    // earlier stage's clarify round (e.g. auth mechanism asked again at the
    // C4 stage after already being answered at Requirements).
    const priorQA = FORGE_STAGES
      .slice(0, FORGE_STAGES.findIndex((s) => s.id === currentStageId))
      .map((s) => formatClarificationAnswers(clarifyQuestionsByStage[s.id], clarifyAnswersByStage[s.id]))
      .filter(Boolean)
      .join('\n\n')
    askClarifyingQuestions(stage.title, description, aiSettings, undefined, priorQA)
      .then(({ questions, usage }) => {
        setClarifyQuestionsByStage((q) => ({ ...q, [currentStageId]: questions }))
        // A question starts at its proposed answer, and a multiSelect one
        // with its defaults checked, else everything.
        const defaults: ClarifyAnswers = {}
        for (const q of questions) {
          if (q.kind === 'select' && q.multiSelect) defaults[q.id] = q.defaultOptions ?? q.options ?? []
          else if (q.defaultOption) defaults[q.id] = q.defaultOption
        }
        setClarifyAnswersByStage((a) => ({ ...a, [currentStageId]: defaults }))
        setProposalsAcceptedByStage((a) => ({ ...a, [currentStageId]: {} }))
        setPackPageByStage((pg) => ({ ...pg, [currentStageId]: 0 }))
        setClarifyStatusByStage((s) => ({ ...s, [currentStageId]: questions.length ? 'form' : 'done' }))
        // The clarify call is real spend too, even though it never touches
        // the diagram — count it in both the per-stage and session totals
        // just like a generation round.
        if (usage) {
          setProgressByStage((p) => ({ ...p, [currentStageId]: { ...(p[currentStageId] ?? { round: 0, entries: [] }), usage: addTokenUsage(p[currentStageId]?.usage, usage) } }))
          setSessionUsage((u) => addTokenUsage(u, usage))
        }
      })
      .catch(() => {
        // A failed clarify call shouldn't block generation — just skip
        // straight to "done" (no questions); the real error (if any) will
        // resurface when Generate itself is clicked.
        setClarifyStatusByStage((s) => ({ ...s, [currentStageId]: 'done' }))
      })
  }, [open, currentStageId]) // eslint-disable-line react-hooks/exhaustive-deps -- Asked once as a stage is entered, with what there is then (see above).

  const setClarifyAnswer = useCallback((stageId: ForgeStageId, questionId: string, value: string | string[]) => {
    setClarifyAnswersByStage((prev) => ({
      ...prev,
      [stageId]: { ...(prev[stageId] ?? {}), [questionId]: value },
    }))
  }, [])

  const toggleClarifyOption = useCallback((stageId: ForgeStageId, questionId: string, option: string) => {
    setClarifyAnswersByStage((prev) => {
      const current = (prev[stageId]?.[questionId] as string[] | undefined) ?? []
      const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option]
      return { ...prev, [stageId]: { ...(prev[stageId] ?? {}), [questionId]: next } }
    })
  }, [])

  const submitClarify = useCallback((stageId: ForgeStageId) => {
    setClarifyStatusByStage((s) => ({ ...s, [stageId]: 'done' }))
  }, [])

  const skipClarify = useCallback((stageId: ForgeStageId, answers: ClarifyAnswers = {}) => {
    setClarifyAnswersByStage((a) => ({ ...a, [stageId]: answers }))
    setClarifyStatusByStage((s) => ({ ...s, [stageId]: 'done' }))
  }, [])

  const editClarify = useCallback((stageId: ForgeStageId) => {
    setClarifyStatusByStage((s) => ({ ...s, [stageId]: 'form' }))
  }, [])

  /** Shows a stage's proposal and waits for the user's answer; Cancel stops
   *  the stage instead. */
  const askUser = useCallback((stageId: ForgeStageId, proposal: ForgeProposal, lines: ProposalLine[], signal: AbortSignal): Promise<ProposalAnswer> => {
    return new Promise<ProposalAnswer>((resolve, reject) => {
      if (signal.aborted) { reject(new Error('Aborted')); return }
      const onAbort = (): void => {
        answerRef.current = null
        setPendingProposal(null)
        reject(new Error('Aborted'))
      }
      signal.addEventListener('abort', onAbort, { once: true })
      answerRef.current = (answer) => {
        signal.removeEventListener('abort', onAbort)
        resolve(answer)
      }
      setPendingProposal({ stageId, proposal, lines, reply: '' })
    })
  }, [])

  /** Generates a stage. `answersNow` are its answers when they were just
   *  set (Skip questions), before the state holding them is read again. */
  /** What the model fails of its check.json (the implementation left out),
   *  fixed one finding at a time, the open concerns first. The AI writes directly (the person asked for a
   *  model that passes, fixed and not only shown), but deletes nothing the
   *  run did not make and never changes the words of a need. An open
   *  concern it settles with settle_concern only when the description
   *  calls for it (its words quoted, checked here): the pack with the
   *  answers the description gives, bound to the elements. The others are
   *  the person's to decide (the user: "only from the description"). */
  const checkRounds = useCallback(async (
    options: Omit<Parameters<typeof runAIPrompt>[0], 'prompt' | 'maxIterations' | 'guard' | 'extraTools' | 'relevantTypeIds'>,
    madeBefore: ReadonlySet<string>,
    onNow?: (what: string | null) => void,
  ): Promise<{ check: ForgeCheck | null; fixed: number; usage?: TokenUsage; report?: ApplyReport; outcomes: OneOutcome[] }> => {
    let check = await forgeCheckNow()
    if (!check) return { check: null, fixed: 0, outcomes: [] }
    const first = check.toFix.length
    let settled = 0
    const made = new Set(madeBefore)
    let usage: TokenUsage | undefined
    let report: ApplyReport | undefined
    const typeOf = (id: string): string | undefined => useDiagramStore.getState().c4Nodes[id]?.type
    const settle: RunnerTool = {
      def: SETTLE_CONCERN_TOOL,
      run: async (input, ctx) => {
        const args = (input ?? {}) as { packId?: unknown; quote?: unknown; answers?: unknown; bindTo?: unknown }
        const pack = packs.find((p) => p.id === args.packId)
        if (!pack) return { ok: false, resultText: `${SETTLE_CONCERN}: no concern pack ${String(args.packId)}; use the code of a concern-unaddressed finding.` }
        if (!packInScope(pack, hubState.scope) && !quotesDescription(description, args.quote)) return { ok: false, resultText: `${SETTLE_CONCERN}: the description has no words ${JSON.stringify(String(args.quote ?? ''))}. Settle a concern only when the description calls for it, quoting its words as written; leave the others to the person.` }
        const answers = Object.fromEntries(Object.entries((args.answers ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === 'string')) as Record<string, string>
        const problem = answersProblem(pack, answers)
        if (problem) return { ok: false, resultText: `${SETTLE_CONCERN}: ${problem}.` }
        const nodes = diagram.getNodes()
        const waiting = alreadyProposed(pack, nodes)
        if (waiting) return { ok: false, resultText: `${SETTLE_CONCERN}: ${waiting}. Only the person can answer it: leave it to them when the description does not.` }
        const given = Array.isArray(args.bindTo) ? args.bindTo.filter((id): id is string => typeof id === 'string').map(ctx.resolveId) : []
        const missing = given.find((id) => !nodes[id])
        if (missing) return { ok: false, resultText: `${SETTLE_CONCERN}: the model has no element ${missing}.` }
        const bindTo = given.length ? given : concernBindTargets(pack, nodes, diagram.getRelations(), diagram.getMetamodel?.())
        // Decided earlier in the run for other elements: that decision covers these too.
        const decided = bindTo.length ? coverWithDecision(pack, bindTo, nodes, diagram.getRelations()) : null
        if (decided) {
          const before = new Set(Object.keys(diagram.getRelations()))
          for (const r of decided.relations) diagram.addRelation(r)
          for (const id of Object.keys(diagram.getRelations())) if (!before.has(id)) made.add(id)
          settled++
          return { ok: true, resultText: `The model has the decision of "${pack.name}" already ("${decided.adr.label}"): it and its checks now also cover ${bindTo.map((id) => nodes[id]?.label ?? id).join(', ')}.` }
        }
        try {
          const { insert } = importConcernPackIntoDiagram(await loadHubConcept(pack.id), { ...concernAnswersOf(pack, undefined, hubState.scope), ...answers }, bindTo)
          for (const id of [...Object.keys(insert.nodes), ...Object.keys(insert.relations ?? {})]) made.add(id)
          settled++
          return { ok: true, resultText: `${decisionStatus(pack.templateParams, answers) === 'proposed' ? `Brought in "${pack.name}" as proposed, for the person to answer` : `Settled "${pack.name}"`}: its decision and checks came in${bindTo.length ? `, bound to ${bindTo.map((id) => nodes[id]?.label ?? id).join(', ')}` : ', bound to nothing yet'}.` }
        } catch (err) {
          return { ok: false, resultText: `${SETTLE_CONCERN}: ${(err as Error).message || String(err)}` }
        }
      },
    }
    const guard = (name: string, input: unknown, ctx: ToolRunContext) => forgeCheckGuard(name, input, ctx.resolveId, made, typeOf)
    // After each round that changed the model: what the check finds now
    // that it did not, and what is gone (see runStage).
    let checkLast = check.found
    const afterRound = async (): Promise<string | null> => {
      const now = await forgeCheckNow()
      if (!now) return null
      const fb = changeFeedback(checkLast, now.found)
      checkLast = now.found
      return formatChangeFeedback(fb, true)
    }
    const took = (fix: Awaited<ReturnType<typeof runAIPrompt>>): void => {
      usage = addTokenUsage(usage, fix.usage)
      if (report) mergeReport(report, fix.report); else report = fix.report
    }
    // The open concerns first, in one call: those the description calls for
    // or the project profile switches on are settled there, and what their packs
    // bring is checked with the rest.
    if (check.toSettle.length) {
      took(await runAIPrompt({ ...options, prompt: buildCheckFixPrompt({ ...check, toFix: [] }, made, undefined, packs, hubState.scope), maxIterations: FORGE_CHECK_ITERATIONS, extraTools: [settle], guard, afterRound }))
      check = (await forgeCheckNow()) ?? check
    }
    // Then what fails, one finding at a time: an AI call each, fixing it or
    // saying why it does not apply, the model checked again after it and the
    // AI told what came of its change (the user, 2026-11-30: "it has to go
    // one by one"; does the AI hear whether its fix worked?).
    const itemOf = (f: { rule: string; message: string; nodeId?: string; severity: string }): OneItem => ({ rule: f.rule, message: f.message, severity: f.severity, ...(f.nodeId ? { nodeId: f.nodeId } : {}) })
    let firstRead = true
    const outcomes = await goOneByOne<ChatMessage>({
      kind: 'finding',
      description,
      itemsNow: async () => {
        // The check of the concerns' round is the first read; each later one
        // checks the model afresh.
        if (!firstRead) check = (await forgeCheckNow()) ?? check
        firstRead = false
        return orderForgeFindings(check!.found, made).map(itemOf)
      },
      ask: async (prompt, history) => {
        const fix = await runAIPrompt({ ...options, prompt, history, maxIterations: ONE_ITEM_ITERATIONS, guard, afterRound })
        took(fix)
        return { summary: fix.summary, history: fix.history }
      },
      onNow: (what) => onNow?.(what),
      signal: options.signal,
    })
    return { check, fixed: Math.max(0, first - check.toFix.length) + settled, usage, report, outcomes }
  }, [packs, loadHubConcept, diagram, description, hubState])

  /** The Review stage: the open gaps one at a time (see runStage). */
  const reviewOneByOne = useCallback(async (
    done: ForgeStageId[],
    runOptions: Omit<Parameters<typeof runAIPrompt>[0], 'prompt'>,
    onProgress: (event: ForgeProgressEvent) => void,
  ): Promise<Awaited<ReturnType<typeof runAIPrompt>>> => {
    const gapsNow = (): OneItem[] => forgeGaps(done, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.())
      .map((g) => ({ rule: g.rule, message: g.message, ...(g.nodeId ? { nodeId: g.nodeId } : {}) }))
    const made = new Set(Object.values(stageAddedRef.current).flatMap((a) => a ? [...a.nodes, ...a.relations] : []))
    const typeOf = (id: string): string | undefined => useDiagramStore.getState().c4Nodes[id]?.type
    let report: ApplyReport | undefined
    let usage: TokenUsage | undefined
    const outcomes = await goOneByOne<ChatMessage>({
      kind: 'gap',
      description,
      itemsNow: gapsNow,
      ask: async (prompt, history) => {
        const fix = await runAIPrompt({
          ...runOptions, extraTools: [], prompt, history, maxIterations: ONE_ITEM_ITERATIONS,
          guard: (name: string, input: unknown, ctx: ToolRunContext) => forgeCheckGuard(name, input, ctx.resolveId, made, typeOf),
        })
        usage = addTokenUsage(usage, fix.usage)
        if (report) mergeReport(report, fix.report); else report = fix.report
        return { summary: fix.summary, history: fix.history }
      },
      onNow: (what) => { if (what) onProgress({ type: 'text', text: `Gap ${what}` }) },
      signal: runOptions.signal,
    })
    setOneByOneByStage((o) => ({ ...o, review: outcomes }))
    const c = oneCounts(outcomes)
    const summary = outcomes.length
      ? `Went through ${outcomes.length} gap${outcomes.length === 1 ? '' : 's'} one by one: ${c.fixed} fixed, ${c.notApplicable} not applicable, ${c.left} left${c.broughtIn ? ` (${c.broughtIn} brought in new ones, gone through as well)` : ''}.`
      : 'No gap was open: nothing to change.'
    return { summary, report: report ?? emptyReport(), raw: '', iterations: outcomes.length, history: [], ...(usage ? { usage } : {}) }
  }, [diagram, description])

  const runStage = useCallback(async (stageId: ForgeStageId, answersNow?: ClarifyAnswers, mode: 'fresh' | 'continue' = 'fresh') => {
    const stageAnswers = answersNow ?? clarifyAnswersByStage[stageId]
    if (busy || unavailableReason) return
    // Keep generating: a stage that stopped at its round limit goes on from
    // where it stopped, with what it made, for another batch of rounds.
    const going = mode === 'continue' && !!stageReports[stageId]
    const earlier = going ? { report: stageReports[stageId]!, summary: stageSummaries[stageId] ?? '', added: stageAddedRef.current[stageId], fromPacks: addedByStage[stageId]?.fromPacks ?? [], refined: refinementsByStage[stageId] } : null
    // A stage writes Designer's model: Viewer keeps no edit (as Start does).
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    setBusy(true)
    setError(null)
    // Regenerate replaces the previous attempt instead of adding a second
    // copy, and takes back what it did to earlier stages first.
    // What it made before a reload cut it off counts as its previous attempt.
    const cut = interruptRef.current?.stageId === stageId ? interruptRef.current : null
    const previous = going ? undefined : stageAddedRef.current[stageId] ?? (cut ? idsAddedSince(cut.before, currentModelIds()) : undefined)
    if (cut) { interruptRef.current = null; setInterruptedStage(null) }
    if (previous) {
      rejectRefinements(diagram, refinementsByStage[stageId]?.items ?? [])
      removeAdded(previous)
      // Its result goes with what it made: a failed attempt shows none.
      setStageReports((r) => { const next = { ...r }; delete next[stageId]; return next })
      setStageSummaries((sm) => { const next = { ...sm }; delete next[stageId]; return next })
      setAddedByStage((a) => { const next = { ...a }; delete next[stageId]; return next })
    }
    setArrangeByStage((a) => ({ ...a, [stageId]: undefined }))
    if (!going) setRefinementsByStage((r) => ({ ...r, [stageId]: undefined }))
    setStoppedStages((st) => ({ ...st, [stageId]: false }))
    if (stageId === 'review') setModelCheck(null)
    // The stages done before this one: their rules find the gaps it gets.
    const stageIdx = FORGE_STAGES.findIndex((s) => s.id === stageId)
    const done = FORGE_STAGES.slice(0, stageIdx).filter((s) => stageReports[s.id]).map((s) => s.id)
    // The stage's views are made before it begins, and it builds on its
    // canvas, so its elements land there as they come. A table or wiki has
    // no places: the stage then runs on All elements.
    const before = currentModelIds()
    generatingRef.current = { stageId, before }
    const opened = openForgeStageViews(diagram, stageId, structure)
    const stageView = forgeStageView(useDiagramStore.getState().views, stageId, structure)
    useDiagramStore.getState().setActiveView(isCanvas(stageView) ? stageView!.id : null)
    // Its Hub check runs again after it: what it brings may differ.
    setHubByStage((h) => { const next = { ...h }; delete next[stageId]; return next })
    // The questions asked and the answers given go into the need word for
    // word, as the agent adds them over MCP: the requirements quote them, and
    // radical check holds them to it. Before the stage's snapshot: the need
    // is no refinement of the stage. In the description too, which a Start
    // again writes back to the need.
    if (stageId === 'requirements' && needId) {
      const qa = formatClarificationAnswers(clarifyQuestionsByStage[stageId], stageAnswers)
      const need = useDiagramStore.getState().c4Nodes[needId]
      const text = need?.description ?? ''
      const missing = qa ? qa.split('\n\n').filter((block) => block.trim() && !text.includes(block)) : []
      if (need && missing.length) {
        const next = `${text.trimEnd()}\n\n${missing.join('\n\n')}`
        useDiagramStore.getState().updateNode(needId, { description: next })
        setDescription(next)
      }
    }
    const snapshot = snapshotOf(diagram)
    // What the accepted proposals wrote: only that is the stage's refinement,
    // not an edit made meanwhile in the folder or by another program.
    const accepted: ForgeRefinement[] = []
    setProgressByStage((p) => ({ ...p, [stageId]: { round: 0, entries: [] } }))
    const ctl = new AbortController()
    abortRef.current = ctl
    const onProgress = (event: ForgeProgressEvent): void => {
      setProgressByStage((p) => {
        const cur = p[stageId] ?? { round: 0, entries: [] }
        if (event.type === 'round') return { ...p, [stageId]: { ...cur, round: event.round } }
        if (event.type === 'usage') return { ...p, [stageId]: { ...cur, usage: event.usage } }
        const id = progressIdRef.current++
        const entry: ProgressEntry = event.type === 'text'
          ? { id, kind: 'text', text: event.text }
          : { id, kind: 'action', text: event.label, ok: event.ok, ...(event.detail ? { detail: event.detail } : {}), ...(event.reason ? { reason: event.reason } : {}) }
        const entries = [...cur.entries, entry].slice(-PROGRESS_ENTRY_LIMIT)
        return { ...p, [stageId]: { ...cur, entries } }
      })
    }
    try {
      const answers = stageAnswers
      const clarifications = formatClarificationAnswers(clarifyQuestionsByStage[stageId], answers)
      const priorStageSummaries = buildPriorStagesBlock(
        FORGE_STAGES.slice(0, stageIdx).map((s) => ({ title: s.title, summary: stageSummaries[s.id] ?? '' })),
      )
      const needNode = needId ? useDiagramStore.getState().c4Nodes[needId] : undefined
      const needRef: ForgeNeedRef | undefined = needNode ? { id: needNode.id, label: needNode.label } : undefined
      const gaps = formatForgeGaps(forgeGaps(done, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.()))
      const concerns = buildConcernsBlock(stageId, decidedRef.current, diagram.getNodes())
      // The languages as over MCP: Studio asks for none, so the defaults
      // (talk in the description's language, write the model in English).
      // Going on: the stage is told what it made before it stopped.
      const madeBefore = earlier?.added?.nodes.map((id) => diagram.getNodes()[id]).filter(Boolean).map((n) => `- ${n.id} ${n.type} "${n.label}"`) ?? []
      const goOn = earlier ? [
        '',
        `This stage stopped after ${STAGE_ROUND_LIMIT} rounds without finishing, and the user asked it to keep going. What it made so far is in the model and stays:`,
        ...(madeBefore.length ? madeBefore.slice(0, 80) : ['(nothing yet)']),
        ...(madeBefore.length > 80 ? [`… and ${madeBefore.length - 80} more`] : []),
        'Go on from there: add what the stage still lacks, fix what is wrong, and add nothing it already has. Then end with your summary of the whole stage.',
      ] : []
      const prompt = [buildForgeStagePrompt(stageId, description, concerns, clarifications, priorStageSummaries, needRef, gaps), ...goOn, '', 'Languages:', ...forgeLanguageRules().map((rule) => `- ${rule}`)].join('\n')
      const relevantTypeIds = new Set(PRIMARY_TYPE_IDS_FOR_STAGE[stageId])
      // The stage writes its own elements; what it would add to or change in
      // earlier stages it proposes, and waits for the user's answer.
      const guardState: RefinementGuardState = { stage: stageId, before: snapshot, proposed: new Set() }
      const propose: RunnerTool = {
        def: PROPOSE_REFINEMENT_TOOL,
        run: async (input, ctx) => {
          const proposal = parseProposal(input)
          if (typeof proposal === 'string') return { ok: false, resultText: `propose_refinement: ${proposal}` }
          const lines = describeProposal(proposal, diagram.getNodes(), diagram.getRelations(), ctx.resolveId)
          // Tried on a copy first, as over MCP: the user is asked only about
          // a proposal that applies.
          const trial = await trialProposal(proposal, ctx)
          if (!trial.ok) return { ok: false, resultText: `propose_refinement: ${trial.text} Fix the proposal before you ask the user.` }
          const answer = await askUser(stageId, proposal, lines, ctl.signal)
          const said = answer.reply.trim() ? ` They replied: "${answer.reply.trim()}"` : ''
          if (!answer.accept) {
            setRefinementsByStage((r) => ({ ...r, [stageId]: { items: r[stageId]?.items ?? [], declined: (r[stageId]?.declined ?? 0) + 1 } }))
            return { ok: true, resultText: `The user did not add it; nothing was written. Do not propose it again.${said}` }
          }
          const outcome = await applyProposal(proposal, ctx)
          if (!outcome.ok) return { ok: false, resultText: `The user added it, but ${outcome.text}` }
          for (const id of outcome.added) guardState.proposed.add(id)
          accepted.push(...outcome.refinements)
          setRefinementsByStage((r) => ({ ...r, [stageId]: { items: [...(r[stageId]?.items ?? []), ...outcome.refinements], declined: r[stageId]?.declined ?? 0 } }))
          return { ok: true, resultText: `The user added it. ${outcome.text}${said}\n${formatProposal(proposal, lines)}` }
        },
      }
      // After each round that changed the model the AI hears what radical
      // check finds now that it did not, told apart by what a later stage
      // fills, what this stage is to fill, and what to fix now (the user,
      // 2026-11-30: every change should tell the agent how it affects the
      // model; sometimes later stages fill it, sometimes it is its error).
      const checkBefore = (await forgeCheckNow())?.found ?? []
      let checkLast = checkBefore
      const afterRound = async (): Promise<string | null> => {
        const now = await forgeCheckNow()
        if (!now) return null
        const fb = changeFeedback(checkLast, now.found, { current: stageId, done })
        checkLast = now.found
        return formatChangeFeedback(fb, true)
      }
      const runOptions = {
        settings: aiSettings, diagram, signal: ctl.signal, onProgress, relevantTypeIds, afterRound,
        // Forge builds the model; editing types or slides is out of scope and costs schema tokens every stage.
        excludeToolGroups: ['metamodel', 'presentation', 'milestone'] as ToolGroup[],
        extraTools: [propose],
        guard: (name: string, input: unknown, ctx: ToolRunContext) => refinementGuard(guardState, name, input, ctx.resolveId),
      }
      // Each proposal takes a round of its own.
      // The Review goes through the open gaps one at a time: an AI call
      // each that fixes it or says why it does not apply, the model checked
      // again after it; it writes directly and reports what came of each
      // (the user, 2026-11-30: "it has to go one by one").
      const result = stageId === 'review'
        ? await reviewOneByOne(done, runOptions, onProgress)
        : await runAIPrompt({ ...runOptions, prompt, maxIterations: STAGE_ROUND_LIMIT })
      // What the stage broke it fixes in one more round, as the agent does
      // over MCP with get_issues: only the issues it brought in.
      // And, for the stages the person's words hold, what radical check finds
      // against them (MCP's review_requirements): a quote missing or not in
      // the need, a value lost on the way.
      // And what the stage brought in of radical check that no later stage
      // fills: the stage's own to fix.
      const issuesNow = async (): Promise<ReturnType<typeof stageIssues>> => {
        const own = [
          ...stageIssues(snapshot, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.()),
          ...(WORD_STAGES.has(stageId) ? stageWordIssues(snapshot, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.()) : []),
        ]
        const said = new Set(own.map((i) => `${i.nodeId ?? ''}|${i.message}`))
        const check = (await forgeCheckNow())?.found ?? []
        // The metamodel's issues are the stage's own above, and so is a goal over them.
        const fromCheck = changeFeedback(checkBefore, check, { done: [...done, stageId] }).now
          .filter((f) => ruleBehind(f) !== 'metamodel' && !said.has(`${f.nodeId ?? ''}|${f.message}`))
          .map((f) => ({ id: f.rule, severity: 'error' as const, message: f.message, ...(f.nodeId ? { nodeId: f.nodeId } : {}), ...(f.relationId ? { relationId: f.relationId } : {}) }))
        return [...own, ...fromCheck]
      }
      const broken = await issuesNow()
      if (broken.length) {
        const stageTitle = FORGE_STAGES.find((s) => s.id === stageId)!.title
        const fix = await runAIPrompt({ ...runOptions, prompt: buildStageFixPrompt(stageTitle, broken), maxIterations: 1 })
        mergeReport(result.report, fix.report)
        const left = (await issuesNow()).length
        result.summary = [result.summary, `Fixed ${broken.length - left} of the ${broken.length} issue${broken.length === 1 ? '' : 's'} it brought in${left ? `; ${left} left` : ''}.`].join(' ')
        result.usage = addTokenUsage(result.usage, fix.usage)
      }
      // The model's check.json, the implementation left out, comes after the
      // Review stage's Hub check: the Finish step checks the model and gives
      // what fails to the AI in rounds.
      // The round limit is not the stage's end: kept apart, so the user
      // chooses to regenerate or go on with what it made.
      setStoppedStages((st) => ({ ...st, [stageId]: !!result.stopped }))
      if (result.stopped) result.summary = `Stopped after ${STAGE_ROUND_LIMIT} rounds without finishing. ${result.summary === 'Stopped.' ? '' : result.summary}`.trim()
      // Going on: one result for the whole stage, what it did before first.
      if (earlier) {
        const whole = { ...earlier.report }
        mergeReport(whole, result.report)
        result.report = whole
        result.summary = [earlier.summary.replace(/^Stopped after \d+ rounds without finishing\.\s*/, ''), result.summary].filter(Boolean).join(' ')
      }
      // What the C4 stage left of the concern packs unbound is bound where
      // each pack's trigger points, and said in its summary.
      let bound: string[] = []
      if (stageId === 'c4' && decidedRef.current.length) {
        const binding = bindUnboundConcerns(decidedRef.current, packs, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.())
        for (const rel of binding.relations) diagram.addRelation(rel)
        bound = binding.lines
      }
      setStageReports((r) => ({ ...r, [stageId]: result.report }))
      setStageSummaries((s) => ({ ...s, [stageId]: [result.summary || 'Done.', ...bound].filter(Boolean).join(' ') }))
      if (result.usage) {
        setProgressByStage((p) => ({ ...p, [stageId]: { ...(p[stageId] ?? { round: 0, entries: [] }), usage: result.usage } }))
        setSessionUsage((u) => addTokenUsage(u, result.usage))
      }
    } catch (err) {
      setError((err as Error).message || String(err))
    } finally {
      answerRef.current = null
      setPendingProposal(null)
      const now = addedSince(before)
      // Going on: what the stage made is what it made before and now.
      const added = earlier?.added
        ? { nodes: [...earlier.added.nodes, ...now.nodes], relations: [...earlier.added.relations, ...now.relations], views: [...earlier.added.views, ...now.views] }
        : now
      stageAddedRef.current[stageId] = added
      // What the concern packs brought in came before the AI's first round.
      setAddedByStage((a) => ({ ...a, [stageId]: { ...added, fromPacks: [...(earlier?.fromPacks ?? []), ...now.nodes.filter((id) => snapshot.nodes[id])] } }))
      const changed = stageRefinements(stageId, snapshot, snapshotOf(diagram))
      const refinements = [...(earlier?.refined?.items ?? []), ...(stageId === 'review' ? changed : acceptedRefinements(changed, accepted))]
      setRefinementsByStage((r) => ({ ...r, [stageId]: { items: refinements, declined: r[stageId]?.declined ?? 0 } }))
      setGapsByStage((g) => ({ ...g, [stageId]: forgeGaps([...done, stageId], diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.()) }))
      // Each element into the run's structure, and the stage's view on screen
      // (or the first it filled).
      const filed = fileIntoForgeViews(diagram, now.nodes, stageId, structure)
      // The views made for the stage that it left empty go again.
      const dropped = dropEmptyForgeViews(diagram, opened)
      added.views = added.views.filter((v) => !dropped.includes(v))
      if (added !== now) now.views = now.views.filter((v) => !dropped.includes(v))
      const target = forgeStageView(useDiagramStore.getState().views, stageId, structure)?.id
        ?? filed.find((f) => f.nodeIds.length)?.viewId
      if (target) useDiagramStore.getState().setActiveView(target)
      setArrangeByStage((a) => ({ ...a, [stageId]: { groups: forgeArrangeGroups(diagram, added.nodes, stageId, structure) } }))
      generatingRef.current = null
      abortRef.current = null
      setBusy(false)
    }
  }, [busy, unavailableReason, description, needId, packs, clarifyAnswersByStage, clarifyQuestionsByStage, aiSettings, diagram, stageSummaries, structure, refinementsByStage, stageReports, addedByStage, askUser, reviewOneByOne])

  /** Fix with AI, on the Finish step: the rounds of the check. */
  const fixModelCheck = useCallback(async () => {
    if (busy || unavailableReason) return
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    setBusy(true)
    setCheckFixing(true)
    setError(null)
    const ctl = new AbortController()
    abortRef.current = ctl
    try {
      const made = new Set(Object.values(stageAddedRef.current).flatMap((a) => a ? [...a.nodes, ...a.relations] : []))
      const outcome = await checkRounds({ settings: aiSettings, diagram, signal: ctl.signal, excludeToolGroups: ['metamodel', 'presentation', 'milestone'] as ToolGroup[] }, made, setCheckNow)
      if (outcome.usage) setSessionUsage((u) => addTokenUsage(u, outcome.usage))
      if (outcome.check) setModelCheck((prev) => checkViewOf(outcome.check!, (prev?.fixed ?? 0) + outcome.fixed, outcome.outcomes))
    } catch (err) {
      setError((err as Error).message || String(err))
    } finally {
      abortRef.current = null
      setCheckNow(null)
      setCheckFixing(false)
      setBusy(false)
    }
  }, [busy, unavailableReason, aiSettings, diagram, checkRounds])

  /** Not needed on the check's card: the open concern is recorded as not
   *  needed for this system, and the check is read again. */
  const declineConcern = useCallback(async (item: { code?: string }) => {
    const pack = packs.find((p) => p.id === item.code)
    if (!pack) return
    recordNotNeeded(diagram, [pack])
    const check = await forgeCheckNow()
    if (check) setModelCheck((prev) => checkViewOf(check, prev?.fixed, prev?.outcomes))
  }, [packs, diagram])

  // The Finish step says what the model's check says now (the run may have
  // finished early, or the model been edited since the Review stage), and a
  // model that fails it is fixed at once, once each time the step is reached.
  // Until that first check (and its rounds) is done the run still holds
  // Designer: the rounds write the model, which Viewer would not keep.
  const autoFixedRef = useRef(false)
  useEffect(() => {
    if (step !== 'export') { autoFixedRef.current = false; setFinishChecking(false); return }
    if (busy) return
    let current = true
    const first = !autoFixedRef.current
    autoFixedRef.current = true
    if (first) setFinishChecking(true)
    void forgeCheckNow().then(async (check) => {
      if (current && check) setModelCheck((prev) => checkViewOf(check, prev?.fixed, prev?.outcomes))
      if (first && check && !check.passes && !unavailableReason) await fixModelCheck()
      if (first) setFinishChecking(false)
    })
    return () => { current = false }
  }, [step, busy, unavailableReason, fixModelCheck])

  /** The user's answer to the proposal the stage waits on. */
  const answerProposal = useCallback((accept: boolean) => {
    const settle = answerRef.current
    if (!settle || !pendingProposal) return
    answerRef.current = null
    setPendingProposal(null)
    settle({ accept, reply: pendingProposal.reply })
  }, [pendingProposal])

  /** Keeps the stage's new elements in a row, column or grid on their view. */
  const arrangeStage = useCallback((stageId: ForgeStageId, arrangement: ForgeArrangement) => {
    const current = arrangeByStage[stageId]
    if (!current || busy || layingOut) return
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    const results = current.groups
      .filter((g) => g.nodeIds.length >= 2)
      .map((g) => arrangeForgeGroup(diagram, g, arrangement))
    const failed = results.some((r) => !r.ok)
    setArrangeByStage((a) => ({
      ...a,
      [stageId]: { ...current, arranged: failed ? current.arranged : arrangement, message: results.map((r) => r.text).join(' '), failed },
    }))
  }, [arrangeByStage, busy, layingOut, diagram])

  /** Smart Layout on every view the stage added to, its own view last so it
   *  stays on screen. */
  const layoutStage = useCallback(async (stageId: ForgeStageId) => {
    const current = arrangeByStage[stageId]
    if (!current || busy || layingOut || !diagram.runLayout) return
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    const own = forgeStageView(useDiagramStore.getState().views, stageId, structure)?.id
    const viewIds = [...new Set(current.groups.map((g) => g.viewId))].sort((a, b) => Number(a === own) - Number(b === own))
    setLayingOut(true)
    try {
      const texts: string[] = []
      for (const viewId of viewIds) {
        const outcome = await diagram.runLayout(viewId)
        texts.push(outcome.text)
        if (!outcome.ok) throw new Error(outcome.text)
      }
      setArrangeByStage((a) => ({ ...a, [stageId]: { ...current, laidOut: true, message: texts.join(' '), failed: false } }))
    } catch (err) {
      setArrangeByStage((a) => ({ ...a, [stageId]: { ...current, message: (err as Error).message || String(err), failed: true } }))
    } finally {
      setLayingOut(false)
    }
  }, [arrangeByStage, busy, layingOut, diagram, structure])

  const cancelStage = useCallback(() => { abortRef.current?.abort() }, [])

  const generateMissingWireframes = useCallback(async () => {
    if (busy || unavailableReason) return
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    const { c4Nodes } = useDiagramStore.getState()
    const targets = Object.values(c4Nodes).filter(
      (n) => n.type === 'mockup' && !(n as unknown as Record<string, unknown>).wireframe,
    )
    if (!targets.length) return
    setBusy(true)
    setError(null)
    const ctl = new AbortController()
    abortRef.current = ctl
    let done = 0
    let failed = 0
    setWireframeRun({ total: targets.length, done, failed, running: true })
    try {
      for (const target of targets) {
        if (ctl.signal.aborted) break
        setWireframeRun({ total: targets.length, done, failed, current: target.label, running: true })
        try {
          // Re-read the model each time: earlier wireframes / user edits
          // made while the batch runs are then part of the next prompt.
          const { c4Nodes: nodes, c4Relations, updateNode } = useDiagramStore.getState()
          if (!nodes[target.id]) continue
          const { svg, usage } = await generateWireframe(target.id, nodes, c4Relations, aiSettings, ctl.signal)
          updateNode(target.id, { wireframe: svg } as Parameters<typeof updateNode>[1])
          if (usage) setSessionUsage((u) => addTokenUsage(u, usage))
        } catch (err) {
          if (ctl.signal.aborted) break
          failed++
          setError(`${target.label}: ${(err as Error).message || String(err)}`)
        }
        done++
      }
    } finally {
      setWireframeRun({ total: targets.length, done, failed, running: false })
      abortRef.current = null
      setBusy(false)
    }
  }, [busy, unavailableReason, aiSettings])

  // The step bar scrolls once badges widen it: keep the current step in sight.
  useEffect(() => {
    if (!open) return
    const el = document.querySelector<HTMLElement>('.forge-panel .forge-step.active')
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [open, step, refinementsByStage, pendingProposal])

  // Keep the live progress feed scrolled to its newest entry.
  useEffect(() => {
    const el = progressListRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [progressByStage, currentStageId])

  // What Forge asks comes into view: the panel scrolls to its top when the
  // Hub check opens its form or a proposal waits for an answer.
  const askingNow = currentStageId ? `${hubByStage[currentStageId]?.status === 'form' ? 'hub' : ''}${pendingProposal?.stageId === currentStageId ? 'proposal' : ''}` : ''
  useEffect(() => {
    if (askingNow) panelRef.current?.querySelector('.forge-body')?.scrollTo({ top: 0 })
  }, [askingNow, currentStageId])
  const stepIndex = STEP_ORDER.indexOf(step)
  const goTo = useCallback((s: WizardStep) => { if (!busy) setStep(s) }, [busy])
  const goNext = useCallback(() => {
    const next = STEP_ORDER[stepIndex + 1]
    if (!next) return
    setStep(next)
    setReachedIndex((r) => Math.max(r, stepIndex + 1))
    setFinishedAt(null)
  }, [stepIndex])
  /** Stores the description as a `need` node before the first stage runs:
   *  a picked need gets the (possibly edited) text written back, otherwise a
   *  new need is created — and remembered, so going Back and starting again
   *  updates it instead of adding a duplicate. */
  const ensureNeed = useCallback(() => {
    if (!hasNeedType) return
    const { c4Nodes, addNode, updateNode, setActiveView } = useDiagramStore.getState()
    const text = description.trim()
    const existing = needId ? c4Nodes[needId] : undefined
    // The run's views start with the need: Conceptual, or the views of the
    // viewpoints that show it (Traceability first).
    const showNeed = (id: string): void => {
      const filed = fileIntoForgeViews(diagram, [id], undefined, structure)
      const target = forgeStageView(useDiagramStore.getState().views, 'requirements', structure)?.id ?? filed[0]?.viewId
      if (target) useDiagramStore.getState().setActiveView(target)
    }
    if (existing) {
      if ((existing.description ?? '').trim() !== text) updateNode(existing.id, { description: text })
      showNeed(existing.id)
      return
    }
    // A new node joins the canvas on screen: make that Conceptual, or All
    // elements.
    setActiveView(structure.kind === 'layers' ? findForgeView(useDiagramStore.getState().views, 'conceptual')?.id ?? null : null)
    const def = useDiagramStore.getState().metamodel?.nodeTypes.need
    const id = addNode({
      type: 'need',
      label: needLabelFromDescription(text),
      description: text,
      kind: 'brief',
      source: 'Radical Forge',
      collapsed: false,
      x: 80,
      y: -200,
      width: def?.width ?? 200,
      height: def?.height ?? 80,
    } as Parameters<typeof addNode>[0])
    if (!id) return
    setNeedId(id)
    showNeed(id)
  }, [hasNeedType, description, needId, diagram, structure])
  const startRun = useCallback(async () => {
    // Forge builds and lays out the model: that is Designer's work.
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    // A folder git saved no base for gets the model as it is now, so
    // Changes on branch shows what the run changes.
    await saveForgeBase().catch(() => false)
    // A model kept in a folder without check.json starts with the strict gate.
    await saveForgeGate().catch(() => false)
    ensureNeed()
    goNext()
  }, [ensureNeed, goNext])
  const goBack = useCallback(() => {
    // Back from an early finish resumes the run where it was stopped.
    if (step === 'export' && finishedAt) {
      setStep(finishedAt)
      setFinishedAt(null)
      return
    }
    const prev = STEP_ORDER[stepIndex - 1]
    if (prev) setStep(prev)
  }, [step, stepIndex, finishedAt])
  /** Explicitly end the run at the current stage — everything generated so
   *  far stays in the model; later stages (and this one, if it was never
   *  generated) are reported as skipped on the finish step. */
  const finishHere = useCallback(() => {
    if (busy || !currentStageId) return
    setFinishedAt(currentStageId)
    setStep('export')
  }, [busy, currentStageId])

  /** The packs a Hub check is about, from the ids kept with the run. */
  const hubCandidatesOf = useCallback((h: HubStep | undefined): HubCandidate[] => (h?.candidates ?? [])
    .map((c) => ({ pack: packs.find((p) => p.id === c.packId)!, openFor: c.openFor, ...(c.because ? { because: c.because } : {}) }))
    .filter((c) => !!c.pack), [packs])

  /** The Hub check after a stage (Continue →): the packs the model raises
   *  by their triggers, and those the AI proposes, as the project profile
   *  switches them on; a form when there is anything to decide, else on to
   *  the next stage at once. */
  const startHubCheck = useCallback(async (stageId: ForgeStageId) => {
    if (busy) return
    const plan = planHubCheck(packs, diagram.getNodes(), diagram.getRelations(), diagram.getMetamodel?.(), hubState)
    const nothing = (): void => {
      setHubByStage((h) => ({ ...h, [stageId]: { status: 'done', candidates: [], questions: [], answers: {}, defaults: {}, page: 0, note: 'Hub: nothing new.' } }))
      goNext()
    }
    if (!plan.woken.length && (!plan.others.length || unavailableReason)) { nothing(); return }
    setError(null)
    setHubByStage((h) => ({ ...h, [stageId]: { status: 'asking', candidates: [], questions: [], answers: {}, defaults: {}, page: 0 } }))
    let proposal = { scope: [], packs: [], answers: [] } as Parameters<typeof hubCandidates>[1]
    if (!unavailableReason) {
      try {
        const stageTitle = FORGE_STAGES.find((st) => st.id === stageId)!.title
        const summary = buildContextMessage(diagram.getNodes(), diagram.getRelations(), null, diagram.getViews?.(), 20_000)
        const asked = await askHubCheck(buildHubCheckPrompt(description, stageTitle, plan, hubState, summary, 'json'), packs, description, aiSettings)
        proposal = asked.proposal
        if (asked.usage) {
          setProgressByStage((p) => ({ ...p, [stageId]: { ...(p[stageId] ?? { round: 0, entries: [] }), usage: addTokenUsage(p[stageId]?.usage, asked.usage) } }))
          setSessionUsage((u) => addTokenUsage(u, asked.usage))
        }
      } catch (err) {
        // The AI's part failed: the packs the model raises are still asked about.
        setError(`The Hub check's AI call failed: ${(err as Error).message || String(err)}`)
      }
    }
    const candidates = hubCandidates(plan, proposal)
    if (!candidates.length) { nothing(); return }
    const questions = hubCheckQuestions(candidates, hubState, proposal)
    const defaults: ClarifyAnswers = {}
    for (const q of questions) {
      if (q.kind === 'select' && q.multiSelect) defaults[q.id] = q.defaultOptions ?? q.options ?? []
      else if (q.defaultOption) defaults[q.id] = q.defaultOption
    }
    setHubByStage((h) => ({ ...h, [stageId]: {
      status: 'form',
      candidates: candidates.map((c) => ({ packId: c.pack.id, openFor: c.openFor, ...(c.because ? { because: c.because } : {}) })),
      questions, answers: defaults, defaults, page: 0,
    } }))
  }, [busy, packs, diagram, hubState, unavailableReason, description, aiSettings, goNext])

  /** An answer in the Hub check's form; one of the project profile checks the packs it switches on and unchecks those it switches off. */
  const setHubAnswer = useCallback((stageId: ForgeStageId, questionId: string, value: string | string[]) => {
    setHubByStage((prev) => {
      const h = prev[stageId]
      if (!h) return prev
      let answers: ClarifyAnswers = { ...h.answers, [questionId]: value }
      if (questionId.startsWith(SCOPE_QUESTION_PREFIX)) {
        answers = { ...answers, [CONCERNS_QUESTION_ID]: rescopedChoice(hubCandidatesOf(h), h.questions, answers, h.answers, hubState) }
      }
      return { ...prev, [stageId]: { ...h, answers } }
    })
  }, [hubCandidatesOf, hubState])

  const toggleHubPack = useCallback((stageId: ForgeStageId, name: string) => {
    setHubByStage((prev) => {
      const h = prev[stageId]
      if (!h) return prev
      const current = (h.answers[CONCERNS_QUESTION_ID] as string[] | undefined) ?? []
      const next = current.includes(name) ? current.filter((o) => o !== name) : [...current, name]
      return { ...prev, [stageId]: { ...h, answers: { ...h.answers, [CONCERNS_QUESTION_ID]: next } } }
    })
  }, [])

  /** Bring in (or Skip: the answers the questions started at): the packs
   *  kept come in, bound where their trigger points or unbound until C4
   *  binds them, every later stage told they are decided; a woken pack left
   *  out is recorded as not needed, in the one ADR that holds them all. */
  const confirming = useRef(false)
  const confirmHubCheck = useCallback(async (stageId: ForgeStageId, skip = false, override: ClarifyAnswers = {}) => {
    const h = hubByStage[stageId]
    if (!h || busy || confirming.current) return
    confirming.current = true
    const answers = { ...(skip ? h.defaults : h.answers), ...override }
    const candidates = hubCandidatesOf(h)
    const scope = scopeOfForm(h.questions, answers, candidates, hubState)
    const kept = keptConcernPacks(candidates.map((c) => c.pack), answers).map((p) => p.id)
    // Busy from the first wait on: a second click brought every pack in twice.
    setBusy(true)
    setError(null)
    // The profile the person confirmed, kept with the model: a pack it
    // switches off then needs no record of its own.
    let profileKept = true
    const answered = scope[PROFILE_GROUP]
    if (answered && JSON.stringify(answered) !== JSON.stringify(profile)) {
      try { await saveProjectProfile(answered) } catch { profileKept = false }
    }
    const { bring, notNeeded, state } = decideHubCheck(candidates, kept, scope, hubState, profileKept)
    if (useDiagramStore.getState().appMode !== 'designer') useDiagramStore.getState().setAppMode('designer')
    const settled: Array<{ name: string; boundTo: string[]; proposed?: boolean }> = []
    const had: string[] = []
    try {
      for (const c of bring) {
        try {
          const nodes = diagram.getNodes()
          // Its decision is in the model, waiting for its answer: left as it is.
          if (alreadyProposed(c.pack, nodes)) { had.push(c.pack.name); continue }
          const concept = await loadHubConcept(c.pack.id)
          const bindTo = c.openFor.length ? concernBindTargets(c.pack, nodes, diagram.getRelations(), diagram.getMetamodel?.()) : []
          const own = concernAnswersOf(c.pack, answers, scope)
          // Accepted, it covers these elements too, unless the person changed an answer to another decision.
          const changed = JSON.stringify(own) !== JSON.stringify(concernAnswersOf(c.pack, h.defaults, scope))
          const again = coverWithDecision(c.pack, bindTo, nodes, diagram.getRelations(), changed ? decisionText(concept, own) : undefined)
          if (again) {
            for (const r of again.relations) diagram.addRelation(r)
            if (!decidedRef.current.some((d) => d.packId === c.pack.id)) decidedRef.current = [...decidedRef.current, { packId: c.pack.id, name: c.pack.name, concern: c.pack.concern.id, adrIds: [again.adr.id], fitnessIds: again.rules }]
            had.push(c.pack.name)
            continue
          }
          const { insert } = importConcernPackIntoDiagram(concept, own, bindTo)
          decidedRef.current = [...decidedRef.current, decidedConcern(c.pack, insert)]
          settled.push({ name: c.pack.name, boundTo: bindTo, proposed: bringsProposed(insert) })
        } catch (err) {
          setError(`${c.pack.name}: ${(err as Error).message || String(err)}`)
        }
      }
      if (notNeeded.length) recordNotNeeded(diagram, notNeeded.map((c) => c.pack))
      setHubState(state)
      const note = [
        settledConcernsLine(settled, diagram.getNodes()),
        had.length ? `Decided in the model already, and not brought in again: ${had.join(', ')}.` : '',
        notNeeded.length ? `Recorded as not needed: ${notNeeded.map((c) => c.pack.name).join(', ')}.` : '',
        !settled.length && !notNeeded.length && !had.length ? 'Hub: nothing brought in.' : '',
      ].filter(Boolean).join(' ')
      setHubByStage((prev) => ({ ...prev, [stageId]: { ...h, answers, status: 'done', note } }))
    } finally {
      confirming.current = false
      setBusy(false)
    }
    goNext()
  }, [hubByStage, busy, hubCandidatesOf, hubState, loadHubConcept, diagram, goNext, profile])

  /** The pages of a Hub check's form: the project profile and the packs
   *  first, then the questions of each pack kept, one pack a page. */
  const hubPages = (h: HubStep): ClarifyPage[] => {
    const candidatePacks = hubCandidatesOf(h).map((c) => c.pack)
    const all = shownHubQuestions(h.questions, hubCandidatesOf(h), h.answers)
    const pages: ClarifyPage[] = [{ key: '', questions: all.filter((q) => !packOfQuestion(q.id)) }]
    for (const pack of keptConcernPacks(candidatePacks, h.answers)) {
      const questions = all.filter((q) => packOfQuestion(q.id) === pack.id)
      if (questions.length) pages.push({ key: pack.id, pack, questions })
    }
    return pages
  }

  // Only while open: the dialog stays mounted, and the live layout replaces
  // c4Nodes every frame.
  const nodes = useDiagramStore((s) => (open ? s.c4Nodes : NO_NODES))
  const relations = useDiagramStore((s) => (open ? s.c4Relations : NO_RELATIONS))
  const gherkinFiles = useMemo(() => buildGherkinFiles(nodes, relations), [nodes, relations])
  const needs = useMemo(
    () => Object.values(nodes).filter((n) => n.type === 'need').sort((a, b) => a.label.localeCompare(b.label)),
    [nodes],
  )
  /** Picking a need loads its text; going back to "A new description"
   *  clears the textarea only if it still holds that need's text. */
  const pickNeed = useCallback((id: string | null) => {
    const picked = id ? nodes[id] : undefined
    const previous = needId ? nodes[needId] : undefined
    setNeedId(picked ? picked.id : null)
    if (picked) setDescription(picked.description ?? '')
    else if (previous && description === (previous.description ?? '')) setDescription('')
  }, [nodes, needId, description])
  const mockupStats = useMemo(() => {
    const mockups = Object.values(nodes).filter((n) => n.type === 'mockup')
    const missing = mockups.filter((n) => !(n as unknown as Record<string, unknown>).wireframe).length
    return { total: mockups.length, missing }
  }, [nodes])

  /** The answer controls of one clarifying question: a text box, or its
   *  options as radios (checkboxes for multiSelect). */
  const clarifyAnswerInput = (stageId: ForgeStageId, q: ClarifyStageQuestion): React.ReactNode => (
    q.kind === 'text' ? (
      <input
        type="text"
        className="forge-clarify-input"
        value={(clarifyAnswersByStage[stageId]?.[q.id] as string) ?? ''}
        onChange={(e) => setClarifyAnswer(stageId, q.id, e.target.value)}
      />
    ) : (
      <div className="forge-clarify-options">
        {(q.options ?? []).map((opt) => {
          const answer = clarifyAnswersByStage[stageId]?.[q.id]
          const checked = q.multiSelect
            ? ((answer as string[] | undefined) ?? []).includes(opt)
            : answer === opt
          return (
            <label key={opt} className="forge-clarify-option">
              <input
                type={q.multiSelect ? 'checkbox' : 'radio'}
                checked={checked}
                onChange={() => q.multiSelect
                  ? toggleClarifyOption(stageId, q.id, opt)
                  : setClarifyAnswer(stageId, q.id, opt)}
              />
              {opt}
            </label>
          )
        })}
      </div>
    )
  )

  /** The pages of a stage's questions: one, its own (the concern packs are
   *  the Hub check's, after the stage). */
  const clarifyPages = (stageId: ForgeStageId): ClarifyPage[] => [{ key: '', questions: clarifyQuestionsByStage[stageId] ?? [] }]
  const pageIndexOf = (stageId: ForgeStageId, pages: ClarifyPage[]): number => Math.min(packPageByStage[stageId] ?? 0, pages.length - 1)

  const isLastStage = currentStageId === FORGE_STAGES[FORGE_STAGES.length - 1].id
  const nextStage = currentStageId ? FORGE_STAGES[FORGE_STAGES.findIndex((st) => st.id === currentStageId) + 1] : undefined
  /** What generating a stage is called on its button: the Review reviews the model. */
  const generateOf = (st: { id: ForgeStageId; title: string }): string => (st.id === 'review' ? 'Review the model' : `Generate ${st.title}`)
  /** A step's name as the bar says it: a stage's title, else the step's label. */
  const stepTitle = (s: WizardStep): string => FORGE_STAGES.find((st) => st.id === s)?.title ?? STEP_LABELS[s]
  const wireframesAsking = currentStageId === 'mockups' && !!stageReports.mockups && mockupStats.total > 0 && !wireframeRun?.running && mockupStats.missing > 0 && !wireframesDeclined
  const barButton = (kind: 'primary' | 'secondary', label: string, onClick: () => void, opts: { disabled?: boolean; title?: string } = {}): React.ReactNode => (
    <button type="button" className={`forge-btn forge-btn-${kind}`} onClick={onClick} disabled={opts.disabled} title={opts.title ?? label}>{label}</button>
  )
  // The panel's one action bar: one row, the step's main action at its right
  // end and at most one other beside it, each button saying what happens when
  // it is clicked (requirements One action bar in the Forge panel, Forge
  // buttons say what happens). Regenerating a stage, finishing here and a new
  // run are in the ⋯ menu of the header; a stage that stopped offers to be
  // generated again here as well.
  /** What keeping a stopped stage going is called on its button. */
  const keepGoingOf = (st: { id: ForgeStageId; title: string }): string => (st.id === 'review' ? 'Keep reviewing the model' : `Keep generating ${st.title}`)
  /** Going on from a stage with what it made: its Hub check when one follows
   *  it (before and after C4), else the next stage, or the run's end. */
  const goOnFrom = (stageId: ForgeStageId): { label: string; run: () => void; waiting: boolean; title?: string } => {
    const hubDone = !hubCheckFollows(stageId) || hubByStage[stageId]?.status === 'done'
    const waiting = !hubSettled && !hubDone
    return {
      label: !hubDone ? 'Check the Hub →' : nextStage ? `Go to ${nextStage.title} →` : 'Finish the run →',
      run: () => { if (hubDone) goNext(); else void startHubCheck(stageId) },
      waiting,
      ...(waiting ? { title: 'Loading the Hub…' } : !hubDone ? { title: `Check what the model needs from the Hub, then ${nextStage ? nextStage.title : 'finish the run'}` } : {}),
    }
  }
  const stageAction: React.ReactNode = (() => {
    if (!currentStageId) return null
    const stage = FORGE_STAGES.find((st) => st.id === currentStageId)!
    const clarifyStatus = clarifyStatusByStage[currentStageId]
    if (pendingProposal?.stageId === currentStageId) {
      // One generic label: the card above says what the change is (the user, 2026-11-30).
      return (
        <>
          {barButton('secondary', 'Leave it out', () => answerProposal(false), { title: 'Do not make this change; the stage goes on without it' })}
          {barButton('primary', 'Make this change', () => answerProposal(true), { title: 'Make the change shown above to the earlier stage; the stage goes on' })}
        </>
      )
    }
    if (busy) return barButton('secondary', wireframeRun?.running ? 'Stop drawing' : 'Stop this stage', cancelStage, { title: wireframeRun?.running ? 'Stop after the wireframe being drawn' : 'Stop generating; what the stage made so far stays in the model' })
    const hub = hubByStage[currentStageId]
    if (hub?.status === 'asking') return barButton('primary', 'Checking the Hub…', () => {}, { disabled: true })
    if (hub?.status === 'form') {
      const pages = hubPages(hub)
      const index = Math.min(hub.page, pages.length - 1)
      const page = pages[index]
      const last = index === pages.length - 1
      const goPage = (i: number): void => setHubByStage((h) => ({ ...h, [currentStageId]: { ...hub, page: i } }))
      const kept = keptConcernPacks(hubCandidatesOf(hub).map((c) => c.pack), hub.answers).length
      const then = nextStage ? `then ${nextStage.title}` : 'then the run ends'
      return (
        <>
          {page.pack
            ? barButton('secondary', 'Leave out this pack', () => toggleHubPack(currentStageId, page.pack!.name), { title: `${page.pack.name} does not come in; the model records it as not needed if its elements raise it` })
            : barButton('secondary', 'Leave out every pack', () => void confirmHubCheck(currentStageId, false, { [CONCERNS_QUESTION_ID]: [] }), { title: `No pack comes in; those the model raises are recorded as not needed, ${then}` })}
          {last
            ? barButton('primary', kept ? `Bring in ${kept} pack${kept === 1 ? '' : 's'}` : 'Bring in no pack', () => void confirmHubCheck(currentStageId), { title: `Bring the checked packs into the model, ${then}` })
            : barButton('primary', `Next pack: ${index + 1} of ${pages.length - 1} →`, () => goPage(index + 1), { title: `Next: ${pages[index + 1].pack!.name}` })}
        </>
      )
    }
    if (clarifyStatus === 'form') {
      const pages = clarifyPages(currentStageId)
      const index = pageIndexOf(currentStageId, pages)
      const page = pages[index]
      const awaitingAcceptance = page.questions.some((q) => q.fromDescription !== undefined) && !proposalsAcceptedByStage[currentStageId]?.[page.key]
      const last = index === pages.length - 1
      return (
        <>
          {/* One button that says what goes to the stage: without answers,
              with some (Forge decides the rest) or with all of them; with
              nothing chosen two buttons would do the same (the user, 2026-11-30). */}
          {(() => {
            const answers = clarifyAnswersByStage[currentStageId] ?? {}
            const given = page.questions.filter((q) => { const a = answers[q.id]; return Array.isArray(a) ? a.length > 0 : !!a?.trim() }).length
            if (!last) return barButton('primary', 'Next pack →', () => setPackPageByStage((pg) => ({ ...pg, [currentStageId]: index + 1 })), { disabled: awaitingAcceptance, title: `Next: ${pages[index + 1].pack!.name}` })
            if (!given) {
              return barButton('primary', 'Generate without answers', () => {
                skipClarify(currentStageId, {})
                void runStage(currentStageId, {})
              }, { title: `Generate ${stage.title} from the description alone: Forge decides what these questions would have settled` })
            }
            const left = page.questions.length - given
            return barButton('primary', left ? `Generate with ${given} answer${given === 1 ? '' : 's'}` : 'Generate with your answers', () => {
              submitClarify(currentStageId)
              void runStage(currentStageId)
            }, { disabled: awaitingAcceptance, title: awaitingAcceptance ? 'Accept the answers taken from your description first' : `${generateOf(stage)} with your answers${left ? `; Forge decides the other ${left}` : ''}` })
          })()}
        </>
      )
    }
    if (stageReports[currentStageId]) {
      if (wireframesAsking) {
        return (
          <>
            {barButton('secondary', 'Skip the wireframes', () => setWireframesDeclined(true), { title: 'Go on without drawing them; the Mockups card can still draw them later' })}
            {barButton('primary', `Draw ${mockupStats.missing} wireframe${mockupStats.missing === 1 ? '' : 's'}`, () => void generateMissingWireframes(), { disabled: !!unavailableReason, title: 'A low-fi sketch of each screen, drawn on the mockup: one AI call a screen' })}
          </>
        )
      }
      // A stage stopped at its round limit: keep generating it, or generate
      // it again; going on with what it made is in the ⋯ menu.
      if (stoppedStages[currentStageId]) {
        return (
          <>
            {barButton('secondary', `${generateOf(stage)} again`, () => void runStage(currentStageId), { disabled: !!unavailableReason || layingOut, title: 'Take out what the stage made and generate it again' })}
            {barButton('primary', keepGoingOf(stage), () => void runStage(currentStageId, undefined, 'continue'), { disabled: !!unavailableReason || layingOut, title: `Go on from where it stopped, with what it made, for up to ${STAGE_ROUND_LIMIT} more rounds` })}
          </>
        )
      }
      const on = goOnFrom(currentStageId)
      return barButton('primary', on.label, on.run, { disabled: layingOut || on.waiting, ...(on.title ? { title: on.title } : {}) })
    }
    return barButton('primary', generateOf(stage), () => void runStage(currentStageId), {
      disabled: clarifyStatus !== 'done' || !!unavailableReason,
      title: clarifyStatus !== 'done' ? 'Checking for clarifying questions…' : undefined,
    })
  })()

  if (!open) return null

  const currentStage = FORGE_STAGES.find((s) => s.id === step)
  const backTitle = step === 'export' && finishedAt ? stepTitle(finishedAt) : stepIndex > 0 ? stepTitle(STEP_ORDER[stepIndex - 1]) : ''
  /** The ⋯ menu of the header: what a run rarely does, out of the action bar. */
  const menuItems: Array<{ label: string; onClick: () => void; disabled?: boolean; title: string; danger?: boolean }> = [
    ...(currentStage && stageReports[currentStage.id] && stoppedStages[currentStage.id] && !busy
      ? [{ label: 'Go on with what it made', onClick: () => goOnFrom(currentStage.id).run(), disabled: layingOut, title: `The stage keeps what it made; ${goOnFrom(currentStage.id).label.replace(' →', '')}` }]
      : []),
    ...(currentStage && stageReports[currentStage.id] && !busy && !stoppedStages[currentStage.id]
      ? [{ label: `${generateOf(currentStage)} again`, onClick: () => void runStage(currentStage.id), disabled: !!unavailableReason || layingOut, title: 'Take out what this stage made and generate it again' }]
      : []),
    ...(currentStage && !(isLastStage && stageReports[currentStage.id])
      ? [{ label: 'Finish here', onClick: finishHere, disabled: busy, title: busy ? 'Stop the running step first' : 'End the run here: what it made stays in the model, the stages after it are left out' }]
      : []),
    ...(step !== 'input'
      ? [{ label: 'New run…', onClick: resetRun, disabled: busy, title: 'Leave this run and start another from a new description; what it made stays in the model', danger: true }]
      : []),
  ]

  return createPortal(
    <div
      className={`forge-panel${docked ? ' docked' : ''}`}
      ref={panelRef}
      role="dialog"
      aria-label="Radical Forge"
    >
        {docked && (
          <div className="forge-dock-handle" role="separator" aria-orientation="vertical" aria-label="Width of Radical Forge" title="Drag to make Radical Forge wider or narrower" onPointerDown={startDockResize} />
        )}
        {menuItems.length > 0 && (
          <div className="forge-menu" ref={menuRef}>
            <button
              type="button"
              className="forge-menu-toggle"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="More: generate the stage again, finish here, a new run"
              title="More"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden><circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" /></svg>
            </button>
            {menuOpen && (
              <div className="forge-menu-list" role="menu">
                {menuItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    className={`forge-menu-item${item.danger ? ' danger' : ''}`}
                    disabled={item.disabled}
                    title={item.title}
                    onClick={() => { setMenuOpen(false); item.onClick() }}
                  >{item.label}</button>
                ))}
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          className="forge-dock-toggle"
          onClick={toggleDock}
          aria-pressed={docked}
          aria-label={docked ? 'Float over the model' : 'Dock to the right'}
          title={docked ? 'Float over the model, in the middle' : 'Dock to the right: a column beside the model, which keeps the rest of the window'}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth={1.4} aria-hidden>
            <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
            {docked ? <rect x="5" y="5.5" width="6" height="5" rx="0.8" /> : <path d="M10 2.5v11" />}
          </svg>
        </button>
        <button
          type="button"
          className="ai-settings-close"
          onClick={onClose}
          aria-label="Close"
          title="Close (Esc): the run goes on, and comes back where it was"
        >
          ✕
        </button>
        <div className="forge-title-row">
          <span className="forge-title-icon" aria-hidden>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9.5 1.5 3 8l1.5 1.5L11 3z" />
              <path d="M9 3l4 4" />
              <path d="M2 14l2.5-2.5" />
              <circle cx="12.5" cy="3.5" r="1.5" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <h3 className="milestone-modal-title" style={{ margin: 0 }}>Radical Forge</h3>
          {sessionUsage && (
            <span
              className="forge-session-usage"
              title={`${sessionUsage.inputTokens.toLocaleString()} input + ${sessionUsage.outputTokens.toLocaleString()} output tokens this session${sessionUsage.cachedInputTokens ? ` (${sessionUsage.cachedInputTokens.toLocaleString()} served from cache)` : ''}`}
            >
              {formatTokenCount(sessionUsage.inputTokens + sessionUsage.outputTokens)} tokens
            </span>
          )}
        </div>
        {step === 'input' && (
          <p className="milestone-modal-text forge-intro">
            Turn a free-text system description into requirements, a domain model, fitness functions,
            Gherkin scenarios, state machines, processes, UI mockups and a C4 model — one reviewable stage at a time,
            each filling gaps in the ones before, and a review of the whole model at the end.
          </p>
        )}

        <ForgeStepper
          onPick={(id) => goTo(id as WizardStep)}
          steps={STEP_ORDER.map((s, i): StepItem => {
            const isStage = s !== 'input' && s !== 'export'
            const done = s === 'input' ? stepIndex > 0 : isStage && !!stageReports[s as ForgeStageId]
            // Only meaningful once the run has ended: a stage that never
            // produced anything was skipped by finishing early.
            const skipped = step === 'export' && isStage && !done
            // Ran into the round limit: made something, but did not finish.
            const stopped = done && isStage && !!stoppedStages[s as ForgeStageId]
            // What the stage refined in earlier stages; amber while a proposal waits for the answer.
            const refined = isStage ? refinementsByStage[s as ForgeStageId] : undefined
            const refinedCount = refined?.items.length ?? 0
            const undecided = pendingProposal?.stageId === s
            const refinedTip = [
              refinedCount ? ` — refined ${refinedCount} element${refinedCount === 1 ? '' : 's'} of earlier stages (${refinedSummary(refined!.items)})` : '',
              undecided ? `${refinedCount ? ',' : ' —'} waiting for your answer to a proposed refinement` : '',
            ].join('')
            return {
              id: s,
              label: STEP_LABELS[s],
              ...(isStage ? { num: FORGE_STAGES.findIndex((st) => st.id === s) + 1 } : {}),
              state: step === s ? 'active' : done ? 'done' : 'todo',
              complete: done,
              stopped,
              skipped,
              refined: refinedCount,
              pending: undecided,
              disabled: busy || (i > reachedIndex && step !== s),
              title: skipped ? `${STEP_LABELS[s]} — skipped` : `${STEP_LABELS[s]}${stopped ? ` — stopped after ${STAGE_ROUND_LIMIT} rounds without finishing: keep generating it, generate it again, or go on` : ''}${refinedTip}`,
            }
          })}
        />

        {unavailableReason && (
          <div className="forge-warning">
            {unavailableReason}{' '}
            <button type="button" className="forge-btn forge-btn-secondary forge-btn-sm" onClick={openAISettings}>Configure…</button>
          </div>
        )}

        <div className="forge-body">
          {step === 'input' && (
            <>
              {hasNeedType && needs.length > 0 && (
                <label className="forge-need-picker">
                  <span>Start from</span>
                  <select
                    value={needId ?? ''}
                    onChange={(e) => pickNeed(e.target.value || null)}
                  >
                    <option value="">A new description</option>
                    {needs.map((n) => (
                      <option key={n.id} value={n.id}>{n.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="forge-brief">
                <div className="forge-card-head">
                  <span className="forge-card-title">What should the system do?</span>
                  <button type="button" className="forge-link forge-card-meta" onClick={handleUpload}>Upload .txt / .md file…</button>
                </div>
                <textarea
                  className="forge-textarea"
                  placeholder="Describe the system in plain language — who uses it, what it does, the main flows and constraints…"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={customising ? 6 : 11}
                  autoFocus
                />
                {hasNeedType && (
                  <p className="forge-need-hint">
                    {needId
                      ? 'Edits are saved back to this need, and the generated requirements are linked to it.'
                      : 'Saved in the model as a Need when you start, so every generated requirement traces back to it.'}
                  </p>
                )}
              </div>
              {viewpointChoices.length > 0 && (
                <fieldset className="forge-structure" disabled={reachedIndex > 0}>
                  <legend>Views</legend>
                  <label className="forge-structure-option">
                    <input type="radio" name="forge-structure" checked={structureKind === 'radical'} onChange={() => setStructureKind('radical')} />
                    <span>
                      <strong>Radical structure</strong> — a view of each viewpoint, in the folders {[...new Set(viewpointChoices.filter((c) => chosenViewpoints.includes(c.id)).map((c) => c.folder.split('/')[0]))].join(', ') || 'you pick'}, made once something lands in it
                    </span>
                  </label>
                  {structureKind === 'radical' && (
                    <div className="forge-structure-custom">
                      <button type="button" className="forge-link" aria-expanded={customising} onClick={() => setCustomising((c) => !c)}>
                        {customising ? 'Hide the viewpoints' : `Customise… (${chosenViewpoints.length} of ${viewpointChoices.length} viewpoints)`}
                      </button>
                      {customising && (
                        <div className="forge-structure-folders">
                          {[...new Set(viewpointChoices.map((c) => c.folder))].map((folder) => (
                            <div key={folder} className="forge-structure-folder" role="group" aria-label={folder}>
                              <div className="forge-structure-folder-name">{folder}</div>
                              {viewpointChoices.filter((c) => c.folder === folder).map((c) => (
                                <label key={c.id} className="forge-structure-viewpoint">
                                  <input
                                    type="checkbox"
                                    checked={chosenViewpoints.includes(c.id)}
                                    onChange={(e) => setChosenViewpoints((v) => (e.target.checked
                                      ? viewpointChoices.map((x) => x.id).filter((id) => id === c.id || v.includes(id))
                                      : v.filter((id) => id !== c.id)))}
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
                  <label className="forge-structure-option">
                    <input type="radio" name="forge-structure" checked={structureKind === 'layers'} onChange={() => setStructureKind('layers')} />
                    <span>
                      <strong>Layer canvases</strong> — {Object.values(FORGE_VIEW_NAMES).join(', ')}, listing what each stage adds
                    </span>
                  </label>
                </fieldset>
              )}
            </>
          )}

          {currentStage && (() => {
            const stageId = currentStage.id
            const stageNo = FORGE_STAGES.findIndex((st) => st.id === stageId) + 1
            const report = stageReports[stageId]
            const prog = progressByStage[stageId]
            const added = addedByStage[stageId]
            const fromPacks = new Set(added?.fromPacks ?? [])
            // What the stage made: not what the packs brought in, nor what an
            // accepted proposal added to an earlier stage (Refined lists that).
            const refinedIds = new Set((refinementsByStage[stageId]?.items ?? []).map((r) => r.id))
            const madeNodes = (added?.nodes ?? []).filter((id) => !fromPacks.has(id) && !refinedIds.has(id)).map((id) => nodes[id]).filter((n): n is C4Node => !!n)
            const packNodes = [...fromPacks].map((id) => nodes[id]).filter((n): n is C4Node => !!n)
            const packCounts = [...packNodes.reduce((m, n) => m.set(n.type, (m.get(n.type) ?? 0) + 1), new Map<string, number>())]
            const refined = refinementsByStage[stageId]
            const gaps = gapsByStage[stageId] ?? []
            // What Forge asks stands first: the Hub check on top, the stage's result folded above it (requirement What Forge asks stands first).
            const hubAsking = hubByStage[stageId]?.status === 'form' || hubByStage[stageId]?.status === 'asking'
            return (
              <div className="forge-stage-card">
                <div className="forge-stage-head">
                  <span className="forge-stage-num">Stage {stageNo} of {FORGE_STAGES.length}{report && !busy ? (stoppedStages[stageId] ? ' · stopped' : ' · done') : ''}</span>
                  <span className="forge-stage-title">{currentStage.title}</span>
                </div>
                {!report && <p className="forge-stage-blurb">{currentStage.blurb}</p>}
                {interruptedStage === stageId && !busy && (
                  <div className="forge-stage-stopped" role="status" data-testid="forge-interrupted">
                    The page was reloaded while this stage was being generated. What it made so far is in the model; Generate takes it out and makes the stage again.
                  </div>
                )}

                {stageId === 'mockups' && !hubAsking && stageReports.mockups && mockupStats.total > 0 && (wireframeRun?.running || !busy) && (() => {
                  const mockups = Object.values(nodes).filter((n) => n.type === 'mockup')
                  const drawn = mockups.filter((n) => (n as unknown as Record<string, unknown>).wireframe)
                  const asking = !wireframeRun?.running && mockupStats.missing > 0 && !wireframesDeclined
                  return (
                    <ForgeCard
                      className={`forge-wireframes${asking ? ' forge-ask' : ''}`}
                      testId="forge-wireframes"
                      title={wireframeRun?.running
                        ? `Drawing wireframes ${Math.min(wireframeRun.done + 1, wireframeRun.total)} of ${wireframeRun.total}`
                        : asking ? `Draw the wireframes of ${mockupStats.missing === mockupStats.total ? 'the' : `the ${mockupStats.missing} undrawn of the`} ${mockupStats.total} screen${mockupStats.total === 1 ? '' : 's'}?`
                          : 'Wireframes'}
                      meta={wireframeRun?.running ? wireframeRun.current : asking ? undefined : `${drawn.length} of ${mockupStats.total} drawn`}
                    >
                      {wireframeRun?.running ? (
                        <div className="forge-live"><span className="forge-progress-pulse" aria-hidden />One AI call a screen; Stop drawing stops after the one being drawn.</div>
                      ) : asking ? (
                        <p className="forge-hint">A low-fi sketch of each screen, drawn on the mockup: one AI call a screen. Draw them, or skip them, in the bar below.</p>
                      ) : (
                        <div className="forge-row">
                          {drawn.length > 0 && <div className="forge-pills">{drawn.map((n) => <ElementPill key={n.id} el={{ id: n.id, type: n.type, label: n.label }} />)}</div>}
                          {wireframeRun && wireframeRun.failed > 0 && <span className="forge-hint">{wireframeRun.failed} failed.</span>}
                          {mockupStats.missing > 0 && (
                            <button type="button" className="forge-btn forge-btn-secondary forge-btn-sm" onClick={() => void generateMissingWireframes()} disabled={!!unavailableReason}>
                              Draw {mockupStats.missing} wireframe{mockupStats.missing === 1 ? '' : 's'}
                            </button>
                          )}
                        </div>
                      )}
                    </ForgeCard>
                  )
                })()}

                {(clarifyStatusByStage[stageId] === 'asking' || !clarifyStatusByStage[stageId]) && (
                  <div className="forge-live"><span className="forge-typing" aria-hidden><i /><i /><i /></span>Checking for clarifying questions…</div>
                )}

                {clarifyStatusByStage[stageId] === 'form' && (() => {
                  const pages = clarifyPages(stageId)
                  const index = pageIndexOf(stageId, pages)
                  const page = pages[index]
                  const goPage = (i: number): void => setPackPageByStage((pg) => ({ ...pg, [stageId]: i }))
                  const accepted = !!proposalsAcceptedByStage[stageId]?.[page.key]
                  const proposed = page.questions.filter((q) => q.fromDescription !== undefined)
                  const choice = page.questions.find((q) => q.id === CONCERNS_QUESTION_ID)
                  const own = page.questions.filter((q) => q.id !== CONCERNS_QUESTION_ID)
                  const kept = (clarifyAnswersByStage[stageId]?.[CONCERNS_QUESTION_ID] as string[] | undefined) ?? []
                  const questionOf = (q: ClarifyStageQuestion): string => (page.pack && q.question.startsWith(`${page.pack.name} — `) ? q.question.slice(page.pack.name.length + 3) : q.question)
                  return (
                    <>
                      {choice && (
                        <ForgeCard className="forge-clarify forge-packs" title="Concern packs to bring in" meta={`${kept.length} of ${choice.options?.length ?? 0} checked · click one to add or drop it`}>
                          <div className="forge-clarify-q" data-question={choice.id}>
                            <span className="forge-clarify-question forge-sr">{choice.question}</span>
                            <div className="forge-chips">
                              {(choice.options ?? []).map((opt) => (
                                <label key={opt} className={`forge-chip${kept.includes(opt) ? ' on' : ''}`}>
                                  <input type="checkbox" checked={kept.includes(opt)} onChange={() => toggleClarifyOption(stageId, choice.id, opt)} />
                                  {kept.includes(opt) && <span className="forge-chip-check" aria-hidden>✓</span>}
                                  {opt}
                                </label>
                              ))}
                            </div>
                          </div>
                          <p className="forge-hint">{choice.defaultOptions?.length ? 'Checked: those your description calls for.' : 'Your description calls for none of them.'} Check what else the system needs; {pages.length > 1 ? 'next come the questions of each pack checked, one pack at a time.' : 'each one checked asks its questions next.'}</p>
                        </ForgeCard>
                      )}
                      {own.length > 0 && (
                        <ForgeCard
                          className="forge-clarify"
                          title={page.pack ? page.pack.name : 'A few quick questions before generating'}
                          meta={page.pack ? `pack ${index} of ${pages.length - 1}` : undefined}
                          testId={page.pack ? 'forge-pack-page' : undefined}
                        >
                          {proposed.length > 0 && (
                            <div className="forge-clarify-proposed" role="group" aria-label="Answered from your description">
                              <span className="forge-hint">Forge read {proposed.length === 1 ? 'one answer' : `${proposed.length} answers`} in your description. Check {proposed.length === 1 ? 'it' : 'them'} and accept, or change any first.</span>
                              <button
                                type="button"
                                className={`forge-btn forge-btn-sm ${accepted ? 'forge-btn-success' : 'forge-btn-primary'}`}
                                aria-pressed={accepted}
                                onClick={() => setProposalsAcceptedByStage((a) => ({ ...a, [stageId]: { ...(a[stageId] ?? {}), [page.key]: !accepted } }))}
                              >{accepted ? 'Accepted ✓' : 'Accept these answers'}</button>
                            </div>
                          )}
                          {own.map((q) => (
                            <div key={q.id} className={`forge-clarify-q${q.fromDescription !== undefined ? ' forge-clarify-proposal' : ''}`} data-question={q.id}>
                              <label className="forge-clarify-question">{questionOf(q)}</label>
                              {clarifyAnswerInput(stageId, q)}
                              {q.fromDescription && <div className="forge-from-desc"><b>From your description:</b> <q className="forge-clarify-quote">{q.fromDescription}</q></div>}
                            </div>
                          ))}
                          {pages.length > 1 && index > 0 && (
                            <div className="forge-pager">
                              <button type="button" className="forge-link" onClick={() => goPage(index - 1)}>← {pages[index - 1].pack?.name ?? 'The packs'}</button>
                              <span className="forge-pager-bar" aria-hidden><i style={{ width: `${(index / (pages.length - 1)) * 100}%` }} /></span>
                              {index < pages.length - 1 ? <button type="button" className="forge-link" onClick={() => goPage(index + 1)}>{pages[index + 1].pack!.name} →</button> : <span className="forge-hint">last pack</span>}
                            </div>
                          )}
                        </ForgeCard>
                      )}
                    </>
                  )
                })()}

                {clarifyStatusByStage[stageId] === 'done' && !!clarifyQuestionsByStage[stageId]?.length && !report && !busy && (
                  <div className="forge-clarify-summary">
                    <span className="forge-ok">✓</span> Questions answered
                    <button type="button" className="forge-btn forge-btn-ghost forge-btn-sm" onClick={() => editClarify(stageId)}>
                      Edit answers
                    </button>
                  </div>
                )}

                {pendingProposal?.stageId === stageId && (
                  <div className="forge-proposal" data-testid="forge-proposal" role="group" aria-label="Proposed refinement">
                    <div className="forge-card-head">
                      <span className="forge-card-title">Add this to an earlier stage?</span>
                      <span className="forge-card-meta">answer in the bar below</span>
                    </div>
                    <div className="forge-proposal-reason"><MarkdownText text={pendingProposal.proposal.reason} /></div>
                    <ProposalDiff lines={pendingProposal.lines} />
                    <input
                      type="text"
                      className="forge-clarify-input"
                      placeholder="Reply (optional): another name, what to leave out, why not…"
                      aria-label="Reply to the proposal"
                      value={pendingProposal.reply}
                      onChange={(e) => { const reply = e.target.value; setPendingProposal((p) => (p ? { ...p, reply } : p)) }}
                    />
                  </div>
                )}

                {busy && !wireframeRun?.running && (() => {
                  const p = prog ?? { round: 0, entries: [] }
                  const createdCount = p.entries.filter((e) => e.kind === 'action' && e.ok && e.detail?.op === 'add').length
                  const failedCount = p.entries.filter((e) => e.kind === 'action' && e.ok === false).length
                  const visible = p.entries.slice(-PROGRESS_VISIBLE_COUNT)
                  return (
                    <ForgeCard
                      className="forge-progress"
                      icon={<span className="forge-progress-pulse" aria-hidden />}
                      title={pendingProposal ? 'Waiting for your answer' : 'Generating'}
                      meta={[`round ${p.round || 1}`, createdCount ? `+${createdCount} element${createdCount === 1 ? '' : 's'}` : '', failedCount ? `${failedCount} failed` : '', p.usage ? `${formatTokenCount(p.usage.inputTokens + p.usage.outputTokens)} tokens` : ''].filter(Boolean).join(' · ')}
                    >
                      <div className="forge-progress-list" ref={progressListRef}>
                        {visible.map((entry) => entry.kind === 'text'
                          ? <AiNote key={entry.id} text={entry.text} className="forge-progress-entry forge-progress-entry-text" />
                          : <ProgressEvent key={entry.id} entry={entry} />)}
                        {!pendingProposal && <div className="forge-live"><span className="forge-typing" aria-hidden><i /><i /><i /></span>Thinking…</div>}
                      </div>
                    </ForgeCard>
                  )
                })()}

                {error && (
                  <ForgeAlert
                    message={error}
                    onRetry={busy ? undefined : () => { setError(null); void runStage(stageId) }}
                    onProviders={/context window|refused the key|HTTP 40[13]/.test(error) ? openAISettings : undefined}
                  />
                )}

                {hubAsking ? (
                  <>
                    {report && !busy && (
                      <details className="forge-card forge-folded" data-testid="forge-folded-result">
                        <summary>
                          <span className="forge-folded-line"><b>{currentStage.title}</b> · {stoppedStages[stageId] ? `stopped after ${STAGE_ROUND_LIMIT} rounds` : 'done'} · +{report.added.nodes} element{report.added.nodes === 1 ? '' : 's'} · {gaps.length} gap{gaps.length === 1 ? '' : 's'}</span>
                          <span className="forge-folded-show">Show</span>
                        </summary>
                {clarifyStatusByStage[stageId] !== 'form' && report && !busy && (
                  <div className="forge-stage-result">
                    {stoppedStages[stageId] && (
                      <div className="forge-stage-stopped" role="status" data-testid="forge-stage-stopped">
                        This stage stopped after {STAGE_ROUND_LIMIT} rounds without finishing. Keep generating it, generate it again, or go on with what it made (⋯).
                      </div>
                    )}
                    <StatTiles tiles={[
                      { value: `+${report.added.nodes}`, label: report.added.nodes === 1 ? 'element' : 'elements', tone: report.added.nodes ? 'good' : undefined },
                      { value: `+${report.added.relations}`, label: report.added.relations === 1 ? 'relation' : 'relations', tone: report.added.relations ? 'good' : undefined },
                      { value: String(refined?.items.length ?? 0), label: 'refined earlier' },
                      { value: String(gaps.length), label: gaps.length === 1 ? 'open gap' : 'open gaps', tone: gaps.length ? 'warn' : 'good' },
                    ]} />
                    {madeNodes.length > 0 && (
                      <ForgeCard title="Made in this stage" meta="click one to show it" testId="forge-made">
                        {stageId === 'requirements' ? (
                          // Each requirement with the words of the need it rests on.
                          <ul className="forge-quotes">
                            {madeNodes.slice(0, 24).map((n) => {
                              const quote = Object.values(relations).filter((r) => r.sourceId === n.id && r.relationType === 'derives' && nodes[r.targetId]?.type === 'need')
                                .map((r) => String((r as unknown as Record<string, unknown>).quote ?? '').trim()).filter(Boolean).join(' … ')
                              return (
                                <li key={n.id}>
                                  <ElementPill el={{ id: n.id, type: n.type, label: n.label }} />
                                  {quote ? <q className="forge-quote">{quote}</q> : <span className="forge-quote-none">quotes nothing of the description</span>}
                                </li>
                              )
                            })}
                          </ul>
                        ) : (
                          <div className="forge-pills">
                            {madeNodes.slice(0, 24).map((n) => <ElementPill key={n.id} el={{ id: n.id, type: n.type, label: n.label }} />)}
                            {madeNodes.length > 24 && <span className="forge-hint">and {madeNodes.length - 24} more</span>}
                          </div>
                        )}
                      </ForgeCard>
                    )}
                    {packNodes.length > 0 && (
                      <ForgeCard title="Brought in by the concern packs" meta={`${packNodes.length} elements, decided by your answers`} testId="forge-from-packs">
                        <div className="forge-pills">
                          {packCounts.map(([type, count]) => <ElementPill key={type} el={{ type, label: `× ${count}` }} title={`${count} × ${type}`} />)}
                        </div>
                      </ForgeCard>
                    )}
                    {stageSummaries[stageId] && !/^(Done|Stopped)\.?$/.test(stageSummaries[stageId]!.trim()) && (
                      <div className="forge-notes" data-testid="forge-notes">
                        <AiNote text={stageSummaries[stageId]!} />
                      </div>
                    )}
                    {report.errors.filter((e) => !e.startsWith('Stopped after')).map((e, i) => (
                      <div key={`${i}-${e}`} className="forge-progress-entry-error forge-hint">⚠ {e}</div>
                    ))}
                    {stageId === 'review' && !!oneByOneByStage.review?.length && (
                      <OneByOneCard outcomes={oneByOneByStage.review} what={oneByOneByStage.review.length === 1 ? 'gap' : 'gaps'} testId="forge-review-outcomes" />
                    )}
                    {stageId === 'review' && modelCheck && (
                      <ForgeCheckCard check={modelCheck} onSettle={(f) => openConcern(f.code!, f.nodeId)} onDecline={(f) => { void declineConcern(f) }} />
                    )}
                  </div>
                )}

                {!!refined?.items.length && (
                  <details className="forge-card forge-gaps forge-refinements" data-testid="forge-refinements">
                    <summary>
                      <span className="forge-card-title">Refined {refined.items.length} element{refined.items.length === 1 ? '' : 's'} of earlier stages, as you accepted</span>
                      {refined.declined ? <span className="forge-card-meta">{refined.declined} proposal{refined.declined === 1 ? '' : 's'} declined</span> : null}
                    </summary>
                    <ul>{refined.items.map((r) => <li key={r.id}>{describeRefinement(r)}</li>)}</ul>
                  </details>
                )}

                {gaps.length > 0 && (
                  <details className="forge-card forge-gaps" data-testid="forge-gaps">
                    <summary>
                      <span className="forge-card-title">{gaps.length} open gap{gaps.length === 1 ? '' : 's'} in the model</span>
                      <span className="forge-card-meta">{isLastStage ? 'what the review left open' : 'the next stage gets them'}</span>
                    </summary>
                    <ul className="forge-gap-list">
                      {gaps.slice(0, FORGE_GAP_LIMIT).map((g, i) => (
                        <li key={`${g.rule}-${g.nodeId ?? ''}-${i}`}>
                          <span className="forge-gap-icon" aria-hidden>◆</span>
                          <GapText text={g.message} />
                          {g.nodeId && nodes[g.nodeId] && <button type="button" className="forge-link forge-gap-show" onClick={() => showElement(g.nodeId!)}>Show →</button>}
                        </li>
                      ))}
                      {gaps.length > FORGE_GAP_LIMIT && <li className="forge-hint">and {gaps.length - FORGE_GAP_LIMIT} more</li>}
                    </ul>
                  </details>
                )}

                {report && !!arrangeByStage[stageId]?.groups.length && (() => {
                  const arrange = arrangeByStage[stageId]!
                  const alignable = arrange.groups.filter((g) => g.nodeIds.length >= 2)
                  const viewNames = [...new Set(arrange.groups.map((g) => g.viewName))].join(' and ')
                  return (
                    <ForgeCard className="forge-arrange" title="Arrange">
                      {alignable.length > 0 && (
                        <div className="forge-arrange-row">
                          <span>Keep the {alignable.map((g) => `${g.nodeIds.length} new elements on ${g.viewName}`).join(' and ')} in a</span>
                          <span className="forge-seg" role="group" aria-label="Arrangement">
                            {FORGE_ARRANGEMENTS.map((arrangement) => (
                              <button
                                key={arrangement}
                                type="button"
                                className={`forge-seg-btn${arrange.arranged === arrangement ? ' on' : ''}`}
                                disabled={busy || layingOut || !!arrange.arranged}
                                onClick={() => arrangeStage(stageId, arrangement)}
                              >
                                {arrange.arranged === arrangement ? `✓ ${ARRANGEMENT_LABELS[arrangement]}` : ARRANGEMENT_LABELS[arrangement]}
                              </button>
                            ))}
                          </span>
                          <span>?</span>
                        </div>
                      )}
                      <div className="forge-arrange-row">
                        <span>Run Smart Layout on {viewNames}?</span>
                        <button
                          type="button"
                          className={`forge-btn forge-btn-sm ${arrange.laidOut ? 'forge-btn-success' : 'forge-btn-secondary'}`}
                          disabled={busy || layingOut}
                          onClick={() => void layoutStage(stageId)}
                        >
                          {layingOut ? 'Laying out…' : arrange.laidOut ? '✓ Smart Layout' : 'Smart Layout'}
                        </button>
                      </div>
                      {arrange.message && (
                        <div className={`forge-arrange-message${arrange.failed ? ' forge-arrange-message-error' : ''}`}>{arrange.message}</div>
                      )}
                    </ForgeCard>
                  )
                })()}

                {prog?.usage && (() => {
                  const u = prog.usage
                  const cachedPct = u.cachedInputTokens && u.inputTokens ? Math.round((u.cachedInputTokens / u.inputTokens) * 100) : null
                  return (
                    <div className="forge-usage-line">
                      {formatTokenCount(u.inputTokens)} in · {formatTokenCount(u.outputTokens)} out
                      {cachedPct !== null && cachedPct > 0 && ` · ${cachedPct}% cached`}
                    </div>
                  )
                })()}
                      </details>
                    )}
                {(() => {
                  const hub = hubByStage[stageId]
                  if (!hub) return null
                  if (hub.status === 'asking') {
                    return <div className="forge-live" data-testid="forge-hub-asking"><span className="forge-typing" aria-hidden><i /><i /><i /></span>Checking what the model needs from the Hub…</div>
                  }
                  if (hub.status === 'done') {
                    return hub.note ? <div className="forge-notes forge-hub-note" data-testid="forge-hub-note"><AiNote text={hub.note} /></div> : null
                  }
                  const candidates = hubCandidatesOf(hub)
                  const pages = hubPages(hub)
                  const index = Math.min(hub.page, pages.length - 1)
                  const page = pages[index]
                  const kept = (hub.answers[CONCERNS_QUESTION_ID] as string[] | undefined) ?? []
                  const choice = hub.questions.find((q) => q.id === CONCERNS_QUESTION_ID)
                  const pick = (q: ClarifyStageQuestion, label: string): React.ReactNode => (
                    <div key={q.id} className={`forge-clarify-q${q.fromDescription !== undefined ? ' forge-clarify-proposal' : ''}`} data-question={q.id}>
                      <label className="forge-clarify-question">{label}</label>
                      <div className="forge-clarify-options">
                        {(q.options ?? []).map((opt) => (
                          <label key={opt} className="forge-clarify-option">
                            <input type="radio" checked={hub.answers[q.id] === opt} onChange={() => setHubAnswer(stageId, q.id, opt)} />
                            {opt}
                          </label>
                        ))}
                      </div>
                      {q.fromDescription && <div className="forge-from-desc"><b>From your description:</b> <q className="forge-clarify-quote">{q.fromDescription}</q></div>}
                      {q.guess && <div className="forge-from-desc forge-guess"><b>A guess, not in your description:</b> {q.guess}</div>}
                    </div>
                  )
                  const scopeQuestions = page.questions.filter((q) => q.id.startsWith(SCOPE_QUESTION_PREFIX))
                  return (
                    <ForgeCard
                      className="forge-clarify forge-hub forge-ask"
                      title={page.pack ? `From the Hub — ${page.pack.name}` : 'From the Hub'}
                      meta={page.pack ? (
                        <span className="forge-pack-nav">
                          <button type="button" className="forge-pack-step" aria-label={`Back to ${index > 1 ? pages[index - 1].pack!.name : 'the packs'}`} onClick={() => setHubByStage((h) => ({ ...h, [stageId]: { ...hub, page: index - 1 } }))}>‹</button>
                          pack {index} of {pages.length - 1}
                          {index < pages.length - 1 && <button type="button" className="forge-pack-step" aria-label={`On to ${pages[index + 1].pack!.name}`} onClick={() => setHubByStage((h) => ({ ...h, [stageId]: { ...hub, page: index + 1 } }))}>›</button>}
                        </span>
                      ) : `${kept.length} of ${candidates.length} checked`}
                      testId="forge-hub"
                    >
                      {index === 0 ? (
                        <>
                          <p className="forge-hint">The concern packs the model needs before the next stage: those its elements raise, and those the AI proposes. Each group's answers check the packs a system like this needs; what you leave unchecked that the model raises is recorded as not needed.</p>
                          {scopeQuestions.map((q) => pick(q, q.question))}
                          {choice && (
                            <div className="forge-clarify-q" data-question={choice.id}>
                              <span className="forge-clarify-question forge-sr">{choice.question}</span>
                              <ul className="forge-hub-packs">
                                {candidates.map((c) => {
                                  const on = kept.includes(c.pack.name)
                                  const why = c.openFor.length
                                    ? `open for ${c.openFor.map((id) => nodes[id]?.label ?? id).slice(0, 4).join(', ')}${c.openFor.length > 4 ? ', …' : ''}`
                                    : c.because ? `proposed: ${c.because}` : ''
                                  return (
                                    <li key={c.pack.id} data-pack={c.pack.id}>
                                      <label className={`forge-chip${on ? ' on' : ''}`}>
                                        <input type="checkbox" checked={on} onChange={() => toggleHubPack(stageId, c.pack.name)} />
                                        {on && <span className="forge-chip-check" aria-hidden>✓</span>}
                                        {c.pack.name}
                                      </label>
                                      {why && <span className="forge-hint forge-hub-why">{why}</span>}
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          )}
                        </>
                      ) : (
                        page.questions.map((q) => pick(q, page.pack && q.question.startsWith(`${page.pack.name} — `) ? q.question.slice(page.pack.name.length + 3) : q.question))
                      )}
                    </ForgeCard>
                  )
                })()}

                  </>
                ) : (
                  <>
                {clarifyStatusByStage[stageId] !== 'form' && report && !busy && (
                  <div className="forge-stage-result">
                    {stoppedStages[stageId] && (
                      <div className="forge-stage-stopped" role="status" data-testid="forge-stage-stopped">
                        This stage stopped after {STAGE_ROUND_LIMIT} rounds without finishing. Keep generating it, generate it again, or go on with what it made (⋯).
                      </div>
                    )}
                    <StatTiles tiles={[
                      { value: `+${report.added.nodes}`, label: report.added.nodes === 1 ? 'element' : 'elements', tone: report.added.nodes ? 'good' : undefined },
                      { value: `+${report.added.relations}`, label: report.added.relations === 1 ? 'relation' : 'relations', tone: report.added.relations ? 'good' : undefined },
                      { value: String(refined?.items.length ?? 0), label: 'refined earlier' },
                      { value: String(gaps.length), label: gaps.length === 1 ? 'open gap' : 'open gaps', tone: gaps.length ? 'warn' : 'good' },
                    ]} />
                    {madeNodes.length > 0 && (
                      <ForgeCard title="Made in this stage" meta="click one to show it" testId="forge-made">
                        {stageId === 'requirements' ? (
                          // Each requirement with the words of the need it rests on.
                          <ul className="forge-quotes">
                            {madeNodes.slice(0, 24).map((n) => {
                              const quote = Object.values(relations).filter((r) => r.sourceId === n.id && r.relationType === 'derives' && nodes[r.targetId]?.type === 'need')
                                .map((r) => String((r as unknown as Record<string, unknown>).quote ?? '').trim()).filter(Boolean).join(' … ')
                              return (
                                <li key={n.id}>
                                  <ElementPill el={{ id: n.id, type: n.type, label: n.label }} />
                                  {quote ? <q className="forge-quote">{quote}</q> : <span className="forge-quote-none">quotes nothing of the description</span>}
                                </li>
                              )
                            })}
                          </ul>
                        ) : (
                          <div className="forge-pills">
                            {madeNodes.slice(0, 24).map((n) => <ElementPill key={n.id} el={{ id: n.id, type: n.type, label: n.label }} />)}
                            {madeNodes.length > 24 && <span className="forge-hint">and {madeNodes.length - 24} more</span>}
                          </div>
                        )}
                      </ForgeCard>
                    )}
                    {packNodes.length > 0 && (
                      <ForgeCard title="Brought in by the concern packs" meta={`${packNodes.length} elements, decided by your answers`} testId="forge-from-packs">
                        <div className="forge-pills">
                          {packCounts.map(([type, count]) => <ElementPill key={type} el={{ type, label: `× ${count}` }} title={`${count} × ${type}`} />)}
                        </div>
                      </ForgeCard>
                    )}
                    {stageSummaries[stageId] && !/^(Done|Stopped)\.?$/.test(stageSummaries[stageId]!.trim()) && (
                      <div className="forge-notes" data-testid="forge-notes">
                        <AiNote text={stageSummaries[stageId]!} />
                      </div>
                    )}
                    {report.errors.filter((e) => !e.startsWith('Stopped after')).map((e, i) => (
                      <div key={`${i}-${e}`} className="forge-progress-entry-error forge-hint">⚠ {e}</div>
                    ))}
                    {stageId === 'review' && !!oneByOneByStage.review?.length && (
                      <OneByOneCard outcomes={oneByOneByStage.review} what={oneByOneByStage.review.length === 1 ? 'gap' : 'gaps'} testId="forge-review-outcomes" />
                    )}
                    {stageId === 'review' && modelCheck && (
                      <ForgeCheckCard check={modelCheck} onSettle={(f) => openConcern(f.code!, f.nodeId)} onDecline={(f) => { void declineConcern(f) }} />
                    )}
                  </div>
                )}

                {(() => {
                  const hub = hubByStage[stageId]
                  if (!hub) return null
                  if (hub.status === 'asking') {
                    return <div className="forge-live" data-testid="forge-hub-asking"><span className="forge-typing" aria-hidden><i /><i /><i /></span>Checking what the model needs from the Hub…</div>
                  }
                  if (hub.status === 'done') {
                    return hub.note ? <div className="forge-notes forge-hub-note" data-testid="forge-hub-note"><AiNote text={hub.note} /></div> : null
                  }
                  const candidates = hubCandidatesOf(hub)
                  const pages = hubPages(hub)
                  const index = Math.min(hub.page, pages.length - 1)
                  const page = pages[index]
                  const kept = (hub.answers[CONCERNS_QUESTION_ID] as string[] | undefined) ?? []
                  const choice = hub.questions.find((q) => q.id === CONCERNS_QUESTION_ID)
                  const pick = (q: ClarifyStageQuestion, label: string): React.ReactNode => (
                    <div key={q.id} className={`forge-clarify-q${q.fromDescription !== undefined ? ' forge-clarify-proposal' : ''}`} data-question={q.id}>
                      <label className="forge-clarify-question">{label}</label>
                      <div className="forge-clarify-options">
                        {(q.options ?? []).map((opt) => (
                          <label key={opt} className="forge-clarify-option">
                            <input type="radio" checked={hub.answers[q.id] === opt} onChange={() => setHubAnswer(stageId, q.id, opt)} />
                            {opt}
                          </label>
                        ))}
                      </div>
                      {q.fromDescription && <div className="forge-from-desc"><b>From your description:</b> <q className="forge-clarify-quote">{q.fromDescription}</q></div>}
                    </div>
                  )
                  const scopeQuestions = page.questions.filter((q) => q.id.startsWith(SCOPE_QUESTION_PREFIX))
                  return (
                    <ForgeCard
                      className="forge-clarify forge-hub forge-ask"
                      title={page.pack ? `From the Hub — ${page.pack.name}` : 'From the Hub'}
                      meta={page.pack ? (
                        <span className="forge-pack-nav">
                          <button type="button" className="forge-pack-step" aria-label={`Back to ${index > 1 ? pages[index - 1].pack!.name : 'the packs'}`} onClick={() => setHubByStage((h) => ({ ...h, [stageId]: { ...hub, page: index - 1 } }))}>‹</button>
                          pack {index} of {pages.length - 1}
                          {index < pages.length - 1 && <button type="button" className="forge-pack-step" aria-label={`On to ${pages[index + 1].pack!.name}`} onClick={() => setHubByStage((h) => ({ ...h, [stageId]: { ...hub, page: index + 1 } }))}>›</button>}
                        </span>
                      ) : `${kept.length} of ${candidates.length} checked`}
                      testId="forge-hub"
                    >
                      {index === 0 ? (
                        <>
                          <p className="forge-hint">The concern packs the model needs before the next stage: those its elements raise, and those the AI proposes. Each group's answers check the packs a system like this needs; what you leave unchecked that the model raises is recorded as not needed.</p>
                          {scopeQuestions.map((q) => pick(q, q.question))}
                          {choice && (
                            <div className="forge-clarify-q" data-question={choice.id}>
                              <span className="forge-clarify-question forge-sr">{choice.question}</span>
                              <ul className="forge-hub-packs">
                                {candidates.map((c) => {
                                  const on = kept.includes(c.pack.name)
                                  const why = c.openFor.length
                                    ? `open for ${c.openFor.map((id) => nodes[id]?.label ?? id).slice(0, 4).join(', ')}${c.openFor.length > 4 ? ', …' : ''}`
                                    : c.because ? `proposed: ${c.because}` : ''
                                  return (
                                    <li key={c.pack.id} data-pack={c.pack.id}>
                                      <label className={`forge-chip${on ? ' on' : ''}`}>
                                        <input type="checkbox" checked={on} onChange={() => toggleHubPack(stageId, c.pack.name)} />
                                        {on && <span className="forge-chip-check" aria-hidden>✓</span>}
                                        {c.pack.name}
                                      </label>
                                      {why && <span className="forge-hint forge-hub-why">{why}</span>}
                                    </li>
                                  )
                                })}
                              </ul>
                            </div>
                          )}
                        </>
                      ) : (
                        page.questions.map((q) => pick(q, page.pack && q.question.startsWith(`${page.pack.name} — `) ? q.question.slice(page.pack.name.length + 3) : q.question))
                      )}
                    </ForgeCard>
                  )
                })()}

                {report && !busy && !!refined?.items.length && (
                  <details className="forge-card forge-gaps forge-refinements" data-testid="forge-refinements">
                    <summary>
                      <span className="forge-card-title">Refined {refined.items.length} element{refined.items.length === 1 ? '' : 's'} of earlier stages, as you accepted</span>
                      {refined.declined ? <span className="forge-card-meta">{refined.declined} proposal{refined.declined === 1 ? '' : 's'} declined</span> : null}
                    </summary>
                    <ul>{refined.items.map((r) => <li key={r.id}>{describeRefinement(r)}</li>)}</ul>
                  </details>
                )}

                {report && !busy && gaps.length > 0 && (
                  <details className="forge-card forge-gaps" data-testid="forge-gaps">
                    <summary>
                      <span className="forge-card-title">{gaps.length} open gap{gaps.length === 1 ? '' : 's'} in the model</span>
                      <span className="forge-card-meta">{isLastStage ? 'what the review left open' : 'the next stage gets them'}</span>
                    </summary>
                    <ul className="forge-gap-list">
                      {gaps.slice(0, FORGE_GAP_LIMIT).map((g, i) => (
                        <li key={`${g.rule}-${g.nodeId ?? ''}-${i}`}>
                          <span className="forge-gap-icon" aria-hidden>◆</span>
                          <GapText text={g.message} />
                          {g.nodeId && nodes[g.nodeId] && <button type="button" className="forge-link forge-gap-show" onClick={() => showElement(g.nodeId!)}>Show →</button>}
                        </li>
                      ))}
                      {gaps.length > FORGE_GAP_LIMIT && <li className="forge-hint">and {gaps.length - FORGE_GAP_LIMIT} more</li>}
                    </ul>
                  </details>
                )}

                {report && !!arrangeByStage[stageId]?.groups.length && (() => {
                  const arrange = arrangeByStage[stageId]!
                  const alignable = arrange.groups.filter((g) => g.nodeIds.length >= 2)
                  const viewNames = [...new Set(arrange.groups.map((g) => g.viewName))].join(' and ')
                  return (
                    <ForgeCard className="forge-arrange" title="Arrange">
                      {alignable.length > 0 && (
                        <div className="forge-arrange-row">
                          <span>Keep the {alignable.map((g) => `${g.nodeIds.length} new elements on ${g.viewName}`).join(' and ')} in a</span>
                          <span className="forge-seg" role="group" aria-label="Arrangement">
                            {FORGE_ARRANGEMENTS.map((arrangement) => (
                              <button
                                key={arrangement}
                                type="button"
                                className={`forge-seg-btn${arrange.arranged === arrangement ? ' on' : ''}`}
                                disabled={busy || layingOut || !!arrange.arranged}
                                onClick={() => arrangeStage(stageId, arrangement)}
                              >
                                {arrange.arranged === arrangement ? `✓ ${ARRANGEMENT_LABELS[arrangement]}` : ARRANGEMENT_LABELS[arrangement]}
                              </button>
                            ))}
                          </span>
                          <span>?</span>
                        </div>
                      )}
                      <div className="forge-arrange-row">
                        <span>Run Smart Layout on {viewNames}?</span>
                        <button
                          type="button"
                          className={`forge-btn forge-btn-sm ${arrange.laidOut ? 'forge-btn-success' : 'forge-btn-secondary'}`}
                          disabled={busy || layingOut}
                          onClick={() => void layoutStage(stageId)}
                        >
                          {layingOut ? 'Laying out…' : arrange.laidOut ? '✓ Smart Layout' : 'Smart Layout'}
                        </button>
                      </div>
                      {arrange.message && (
                        <div className={`forge-arrange-message${arrange.failed ? ' forge-arrange-message-error' : ''}`}>{arrange.message}</div>
                      )}
                    </ForgeCard>
                  )
                })()}

                {report && !busy && prog?.usage && (() => {
                  const u = prog.usage
                  const cachedPct = u.cachedInputTokens && u.inputTokens ? Math.round((u.cachedInputTokens / u.inputTokens) * 100) : null
                  return (
                    <div className="forge-usage-line">
                      {formatTokenCount(u.inputTokens)} in · {formatTokenCount(u.outputTokens)} out
                      {cachedPct !== null && cachedPct > 0 && ` · ${cachedPct}% cached`}
                    </div>
                  )
                })()}
                  </>
                )}
              </div>
            )
          })()}

          {step === 'export' && (() => {
            const ran = FORGE_STAGES.filter((st) => stageReports[st.id])
            const sum = (pick: (r: ApplyReport) => number): number => ran.reduce((n, st) => n + pick(stageReports[st.id]!), 0)
            const refinedAll = FORGE_STAGES.reduce((n, st) => n + (refinementsByStage[st.id]?.items.length ?? 0), 0)
            const lastRan = [...ran].reverse()[0]
            const gapsLeft = lastRan ? (gapsByStage[lastRan.id]?.length ?? 0) : 0
            return (
              <div className="forge-stage-card forge-finish">
                <div className="forge-stage-head">
                  <span className="forge-stage-title">{finishedAt ? 'Run finished early' : 'Run finished'}</span>
                  <span className="forge-hint">
                    {finishedAt
                      ? `at ${FORGE_STAGES.find((st) => st.id === finishedAt)!.title.toLowerCase()} — what it made stays in the model; ← Back resumes it`
                      : '— everything it made is in the model'}
                  </span>
                </div>
                <StatTiles tiles={[
                  { value: `+${sum((r) => r.added.nodes)}`, label: 'elements', tone: 'good' },
                  { value: `+${sum((r) => r.added.relations)}`, label: 'relations', tone: 'good' },
                  { value: String(refinedAll), label: 'refined earlier' },
                  { value: String(gapsLeft), label: gapsLeft === 1 ? 'gap left' : 'gaps left', tone: gapsLeft ? 'warn' : 'good' },
                ]} />
                <ul className="forge-finish-summary">
                  {FORGE_STAGES.map((st) => {
                    const report = stageReports[st.id]
                    const stopped = !!report && !!stoppedStages[st.id]
                    const refinedHere = refinementsByStage[st.id]?.items.length ?? 0
                    return (
                      <li key={st.id} className={report ? (stopped ? 'forge-finish-stopped' : '') : 'forge-finish-skipped'}>
                        <span className={`forge-finish-mark${report ? (stopped ? ' stopped' : ' done') : ''}`} aria-hidden>{report ? (stopped ? '!' : '✓') : ''}</span>
                        <span className="forge-finish-stage">{st.title}</span>
                        <span className="forge-finish-result">
                          {report
                            ? [stopped ? `stopped after ${STAGE_ROUND_LIMIT} rounds` : '', `+${report.added.nodes} node${report.added.nodes === 1 ? '' : 's'} · +${report.added.relations} relation${report.added.relations === 1 ? '' : 's'}`, refinedHere ? `✎${refinedHere} refined` : ''].filter(Boolean).join(' · ')
                            : 'skipped'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
                {modelCheck && (
                  <ForgeCheckCard
                    check={modelCheck}
                    busy={checkFixing}
                    now={checkNow}
                    onFix={unavailableReason ? undefined : () => { void fixModelCheck() }}
                    onSettle={(f) => openConcern(f.code!, f.nodeId)}
                    onDecline={(f) => { void declineConcern(f) }}
                  />
                )}
                <ForgeCard
                  className="forge-export"
                  title={gherkinFiles.length ? `${gherkinFiles.length} Gherkin .feature file${gherkinFiles.length === 1 ? '' : 's'}` : 'No Gherkin scenarios yet'}
                >
                  <div className="forge-row">
                    <span className="forge-hint">
                      {gherkinFiles.length
                        ? 'Built from the scenarios in this model, to run with your tests.'
                        : 'Go back to the Scenarios stage to generate some, or add them on the canvas.'}
                    </span>
                    {gherkinFiles.length > 0 && (
                      <button type="button" className="forge-btn forge-btn-secondary forge-btn-sm" onClick={() => downloadGherkinFiles(gherkinFiles)}>
                        Export .feature files
                      </button>
                    )}
                  </div>
                </ForgeCard>
              </div>
            )
          })()}
        </div>

        <div className="milestone-modal-footer forge-bar" data-testid="forge-bar">
          {pendingProposal ? (
            <span className="forge-bar-note">The stage waits for your answer</span>
          ) : stepIndex > 0 ? (
            <button type="button" className="forge-btn forge-btn-ghost forge-bar-back" onClick={goBack} disabled={busy} title={`Back to ${backTitle}`} aria-label={`← ${backTitle}`}>
              <span aria-hidden>←</span><span className="forge-bar-back-label" aria-hidden> {backTitle}</span>
            </button>
          ) : <span />}
          <div className="forge-bar-actions">
            {step === 'export'
              ? barButton('primary', 'Close Forge', () => { if (docId) void removeForgeRun(docId); resetRun(); onFinish() }, { title: 'Close Forge; everything the run made stays in the model' })
              : !currentStage
                ? barButton('primary', `Start with ${FORGE_STAGES[0].title} →`, () => void startRun(), { disabled: !description.trim() })
                : stageAction}
          </div>
        </div>
    </div>,
    document.body,
  )
}
