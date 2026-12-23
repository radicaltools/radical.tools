// ─── radical check → Studio's Inspector ──────────────────────────────────────
//
// The Inspector shows what `radical check` says about the open model. The
// rules about the model run here, on the model as it is edited (checkModel
// from @radical/common, the code the CLI runs). What the tests say comes
// from the last `radical check --report`: the CLI keeps the test cases in
// the model folder's .state/test-results.json, and the project's rule
// settings are the folder's check.json. The reviews of its manual fitness
// functions (reviews.json, `radical sense review`) are measurements too.
// They are polled for the active
// md-folder document, as agentForge.ts polls the Forge run status. The
// only write is saveCheckConfig, when the Inspector's Settings are saved.

import { findingsByElement, useCardVerification } from '@radical/ui/store/verification'
import { isReadOnlyDocument, READ_ONLY_NOTICE, useReadOnlyDocument } from './readOnly'
import { create } from 'zustand'
import { useMemo } from 'react'
import { parseCiFetch, type CiFetch, checkModel, compareCheckConfig, defaultSeverity, onlyProfile, strictCheckConfig, parseCheckConfig, readsHub, parseBaselineStore, parseMeasurementStore, parseReviewsFile, parseTestResults, reviewMeasurements, testsRanAt, type CheckConfig, type CheckResult, type Measurement, type TestResults, withRepositorySettings, withoutRepositorySettings, type RepositoryMapping } from '@radical/common/check'
import { forgeModelCheck, type ForgeCheck } from '@radical/common/ai/forge'
import { REPOSITORY_FILE, parseRepositoryFile, serializeRepositoryFile, type RepositoryFile } from '@radical/common/repositoryMapping'
import { historyMark, useDiagramStore } from '@radical/ui/store/diagramStore'
import { useHubStore } from '@radical/ui/store/hubStore'
import '../hub/projectHub'
import type { CheckedHub } from '@radical/common/hubReader'
import { concernPacks, type ConcernPack } from '@radical/common/concerns'
import { documentMetamodel, samePlacesAside, sameViewsPlacesAside } from '@radical/common/model'
import { documents, useDocumentsStore, type DocumentMeta } from '../store/documentStore'
import { fullScopeAnswers, knownAnswers, type ScopeAnswers, type ScopeQuestion } from '@radical/common/concernScope'
import { loadingDocumentId, onDocumentLoaded } from './autosave'
import { useBranchStore } from './branchChanges'
import { notChecked, type NotChecked } from '../components/inspector/notChecked'

const POLL_MS = 3000
/** After the last change of the model, so a drag does not check every frame. */
const RECHECK_MS = 400

interface InspectorState {
  /** The test results kept beside the model, when there are any. */
  results: TestResults | null
  /** What `radical sense` measured, kept beside the model, and the reviews
   *  in the model's reviews.json, when there is either. */
  measurements: Measurement[] | null
  /** Earlier measurements, for conditions against a baseline. */
  baseline: Measurement[]
  /** What the last fetch from CI found (radical check --from-ci), when
   *  one ran: the hooks run it with their output closed. */
  ciFetch: CiFetch | null
  config: CheckConfig
  /** Why check.json could not be read, when it could not. */
  configError: string | null
  /** The check of the model as it is now. */
  check: CheckResult | null
  /** The scenarios and fitness functions whose checks nothing ran: with
   *  any, the Inspector is not green. */
  waiting: NotChecked | null
  /** check.json as read, so Settings can tell a change of its own from the
   *  file; empty when there is none. */
  configText: string
  /** Settings edited and not saved yet, by document: kept when the user goes
   *  to another tab, perspective or model, and back. */
  settingsDrafts: Record<string, CheckConfig>
  /** The Settings each draft was made from (settingsOf): Save writes what
   *  the draft changed from them over the files as they are then. */
  settingsBases: Record<string, CheckConfig>
  /** When the model was last edited in Studio since it was opened (epoch
   *  ms): evidence read before then may not hold for it. */
  editedAt: number | null
  /** The document whose files beside the model (results, measurements,
   *  check.json) were read: until then the Inspector cannot tell what it has. */
  readFor: string | null
}

export const useInspectorStore = create<InspectorState>(() => ({ results: null, measurements: null, baseline: [], ciFetch: null, config: {}, configError: null, check: null, waiting: null, configText: '', settingsDrafts: {}, settingsBases: {}, editedAt: null, readFor: null }))

/** The Settings as the Inspector shows them: check.json, with the test files
 *  and CI artifacts the repository's .radical/radical.json names over its
 *  own. Settings edit both. */
export function settingsOf(config: CheckConfig, repository: RepositoryFile | null): CheckConfig {
  return { ...config, rules: withRepositorySettings(config.rules ?? {}, repository?.tests), ...(repository?.ci ? { ci: repository.ci } : {}) }
}

/** The unsaved Settings of the active document, or null. */
export function useSettingsDraft(): CheckConfig | null {
  const id = useDocumentsStore((s) => s.activeId)
  return useInspectorStore((s) => (id && s.settingsDrafts[id]) || null)
}

/** Whether the Inspector has anything to show: a check report or
 *  measurements beside the model, or a base (This branch lists the
 *  branch's changes). Without, its button is greyed out and its panel stays
 *  away. */
export function inspectorAvailable(): boolean {
  const { results, measurements } = useInspectorStore.getState()
  return results !== null || measurements !== null || useBranchStore.getState().base !== null || isReadOnlyDocument()
}

/** Whether the files beside the open model have been read and checked with. */
export function useEvidenceRead(): boolean {
  const id = useDocumentsStore((s) => s.activeId)
  return useInspectorStore((s) => !!id && s.readFor === id)
}

/** Whether the Inspector, open, is drawn: it has something to show, or a
 *  folder's files are not read yet and it may (a link, a reload). Drawn
 *  only once they were read, the view painted first and the Inspector
 *  replaced it a moment later. */
export function inspectorMayShow(): boolean {
  if (inspectorAvailable()) return true
  const { activeId, docs } = useDocumentsStore.getState()
  return !!activeId && docs.find((d) => d.id === activeId)?.source === 'md' && useInspectorStore.getState().readFor !== activeId
}

export function useInspectorMayShow(): boolean {
  const available = useInspectorAvailable()
  const folder = useDocumentsStore((s) => !!s.activeId && s.docs.find((d) => d.id === s.activeId)?.source === 'md')
  const unread = useInspectorStore((s) => s.readFor) !== useDocumentsStore((s) => s.activeId)
  return available || (folder && unread)
}

export function useInspectorAvailable(): boolean {
  const report = useInspectorStore((s) => s.results !== null || s.measurements !== null)
  const base = useBranchStore((s) => s.base !== null)
  // A model opened from GitHub is opened for its Inspector: it is there with or without test results.
  const fromGitHub = useReadOnlyDocument()
  return report || base || fromGitHub
}

/** Whether the active document's Inspector settings hold changes not saved yet. */
export function useSettingsUnsaved(): boolean {
  const draft = useSettingsDraft()
  const config = useInspectorStore((s) => s.config)
  return useMemo(() => !!draft && compareCheckConfig(config, draft, defaultSeverity).length > 0, [config, draft])
}

/** `map` with `value` under `id`, or without `id` for null. */
const withEntry = <T>(map: Record<string, T>, id: string, value: T | null): Record<string, T> =>
  Object.fromEntries([...Object.entries(map).filter(([key]) => key !== id), ...(value === null ? [] : [[id, value] as const])])

/** Sets (or with null, drops) the unsaved Settings of the active document;
 *  a function gets the draft as it is now. */
export function setSettingsDraft(next: CheckConfig | null | ((draft: CheckConfig | null) => CheckConfig | null)): void {
  const id = documents.getActiveId()
  if (!id) return
  useInspectorStore.setState((s) => {
    const draft = typeof next === 'function' ? next(s.settingsDrafts[id] ?? null) : next
    return {
      settingsDrafts: withEntry(s.settingsDrafts, id, draft),
      settingsBases: withEntry(s.settingsBases, id, draft ? s.settingsBases[id] ?? settingsOf(s.config, useDiagramStore.getState().repository) : null),
    }
  })
}

/** The measurements the Inspector evaluates: the store `radical sense`
 *  keeps beside the model and the reviews of reviews.json, each as its text
 *  (empty when there is none); null when there is neither. A reviews.json
 *  that does not parse is left out, as `radical check` would refuse it. */
export function inspectorMeasurements(storeText: string, reviewsText: string): Measurement[] | null {
  let reviews: Measurement[] = []
  if (reviewsText) {
    try { reviews = reviewMeasurements(parseReviewsFile(reviewsText)) } catch { reviews = [] }
  }
  const stored = storeText ? parseMeasurementStore(storeText) : null
  if (!stored && !reviews.length) return null
  return [...(stored ?? []), ...reviews]
}

/** check.json as Settings write it. */
export const serializeCheckConfig = (config: CheckConfig): string => JSON.stringify(config, null, 2) + '\n'

/** The gate a model Forge builds starts with, written when the active
 *  model is a folder without check.json (ADR Strict gate for new models):
 *  every rule an error, every goal at 100%. False when nothing was written. */
export async function saveForgeGate(): Promise<boolean> {
  const id = documents.getActiveId()
  if (!id) return false
  const files = await documents.readCheckFiles(id).catch(() => null)
  if (!files) return false
  let kept: CheckConfig = {}
  if (files.config !== null) {
    // A project profile saved before the run is no gate: the gate joins it.
    try { kept = parseCheckConfig(files.config) } catch { return false }
    if (!onlyProfile(kept)) return false
  }
  try {
    await documents.writeCheckConfig(id, serializeCheckConfig({ ...strictCheckConfig(), ...kept }))
  } catch {
    // A model kept in the browser has no check.json.
    return false
  }
  if (documents.getActiveId() === id) recheck()
  return true
}

/** The active document's project profile: its check.json's, or for a model
 *  without one, what the documents' index keeps. */
const profileOf = (config: CheckConfig, docs: DocumentMeta[], id: string | null): ScopeAnswers | undefined =>
  config.profile ?? docs.find((d) => d.id === id)?.profile
export function useProjectProfile(): ScopeAnswers | undefined {
  const config = useInspectorStore((s) => s.config)
  return useDocumentsStore((s) => profileOf(config, s.docs, s.activeId))
}

/** Keeps answers of the project profile with the active model, over those it
 *  has, and checks it again at once: in the folder's check.json, the rest of
 *  the file as it is, or for a model in the browser or a single file, in the
 *  documents' index. With the profile's `questions`, those not answered take
 *  their defaults. One save after another: of two answers given at once the
 *  second was written over the first. */
let savingProfile: Promise<unknown> = Promise.resolve()
export function saveProjectProfile(answers: ScopeAnswers, questions: ScopeQuestion[] = []): Promise<void> {
  const id = documents.getActiveId()
  const saved = savingProfile.then(() => writeProjectProfile(id, answers, questions))
  savingProfile = saved.catch(() => {})
  return saved
}

async function writeProjectProfile(id: string | null, answers: ScopeAnswers, questions: ScopeQuestion[]): Promise<void> {
  const doc = useDocumentsStore.getState().docs.find((d) => d.id === id)
  if (!id || !doc) throw new Error('No model is open.')
  if (doc.source === 'gh') throw new Error(READ_ONLY_NOTICE)
  const over = (kept: ScopeAnswers | undefined): ScopeAnswers => {
    const merged = { ...kept, ...answers }
    return questions.length ? fullScopeAnswers(questions, merged) : merged
  }
  if (doc.source === 'md') {
    const files = await documents.readCheckFiles(id)
    if (!files) throw new Error('The folder is not connected; open it again to save.')
    const kept: CheckConfig = files.config ? parseCheckConfig(files.config) : {}
    const config: CheckConfig = { ...kept, profile: over(profileOf(kept, [doc], id)) }
    const text = serializeCheckConfig(config)
    if (text !== files.config) await documents.writeCheckConfig(id, text)
    if (documents.getActiveId() !== id) return
    lastConfig = text
    useInspectorStore.setState({ config, configError: null, configText: text })
  } else documents.keepProfile(id, over(doc.profile))
  if (documents.getActiveId() === id) recheck()
}

/** Keeps the profile a Hub link brought, where the active model has none:
 *  one it has was decided for that model. Says whether it did; answers the
 *  profile's questions do not have are left out. None for a model that is
 *  only read. */
export async function adoptProfile(brought: ScopeAnswers, questions: ScopeQuestion[]): Promise<boolean> {
  const id = documents.getActiveId()
  const doc = useDocumentsStore.getState().docs.find((d) => d.id === id)
  const known = knownAnswers(questions, brought)
  if (!id || !doc || doc.source === 'gh' || !Object.keys(known).length) return false
  const text = doc.source === 'md' ? (await documents.readCheckFiles(id))?.config : null
  if (profileOf(text ? parseCheckConfig(text) : {}, [doc], id)) return false
  await saveProjectProfile(known, questions)
  return true
}

/** Saves `config` as the active document's check.json and checks the model
 *  with it at once, without waiting for the next poll to read it back. What
 *  the Settings changed from those the draft was made from is written over
 *  check.json and radical.json as they are now, not as the last poll read
 *  them: Save took an agent's binding written since out of radical.json
 *  again (F-0158). A file nothing changed in is not written. */
export async function saveCheckConfig(edited: CheckConfig): Promise<void> {
  const id = documents.getActiveId()
  if (!id) throw new Error('No model is open.')
  const files = await documents.readCheckFiles(id).catch(() => null)
  let repository = useDiagramStore.getState().repository
  let fileConfig = useInspectorStore.getState().config
  if (files) {
    try { repository = files.repository === null ? null : parseRepositoryFile(files.repository) } catch { /* the last one read */ }
    try { fileConfig = files.config ? parseCheckConfig(files.config) : {} } catch { /* the last one read */ }
  }
  const base = useInspectorStore.getState().settingsBases[id] ?? settingsOf(useInspectorStore.getState().config, useDiagramStore.getState().repository)
  edited = mergeSettings(base, edited, settingsOf(fileConfig, repository)) as CheckConfig
  // The repository's settings (test files, CI's artifacts) go to its
  // .radical/radical.json where Studio can write it; else they stay in
  // check.json, which is still read.
  let config = edited
  if (repository && await documents.canWriteRepositoryFile(id)) {
    const unbound = edited.rules?.['test-unbound']
    const lists = typeof unbound === 'object' ? { ...(unbound.include?.length ? { include: unbound.include } : {}), ...(unbound.exclude?.length ? { exclude: unbound.exclude } : {}) } : {}
    // What else the file says, and keys of its own that Settings do not edit, stay.
    const { tests: _tests, ci: _ci, ...rest } = repository
    const { include: _include, exclude: _exclude, ...testsRest } = repository.tests ?? {}
    const { artifacts: _artifacts, ...ciRest } = repository.ci ?? {}
    const tests = { ...testsRest, ...lists }
    const ci = { ...ciRest, ...(edited.ci?.artifacts?.length ? { artifacts: edited.ci.artifacts } : {}) }
    const next: RepositoryFile = { ...rest, ...(Object.keys(tests).length ? { tests } : {}), ...(Object.keys(ci).length ? { ci } : {}) }
    if (serializeRepositoryFile(next) !== serializeRepositoryFile(repository)) await documents.writeRepositoryFile(id, serializeRepositoryFile(next))
    useDiagramStore.setState({ repository: next })
    config = withoutRepositorySettings(edited)
  }
  const text = serializeCheckConfig(config)
  if (text !== files?.config) await documents.writeCheckConfig(id, text)
  if (documents.getActiveId() !== id) return
  lastConfig = text
  useInspectorStore.setState({ config, configError: null, configText: text })
  recheck()
}

/** What `ours` changed from `base`, over `theirs`, key by key: where both
 *  changed one value, ours (the Settings saved). */
function mergeSettings(base: unknown, ours: unknown, theirs: unknown): unknown {
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
  const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  if (same(ours, base)) return theirs
  if (same(theirs, base) || !plain(ours) || !plain(theirs)) return ours
  const b = plain(base) ? base : {}
  const out: Record<string, unknown> = {}
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const value = mergeSettings(b[key], ours[key], theirs[key])
    if (value !== undefined) out[key] = value
  }
  return out
}

let lastConfig = ''

/** The document whose project's Hub was asked for its packs (hub/projectHub.ts). */
let packsFor: string | null = null

/** Opens the Hub import dialog (Toolbar.tsx listens) on a concern pack,
 *  bound to an element: the Inspector's answer to a concern-unaddressed
 *  finding. */
export const OPEN_HUB_EVENT = 'radical:open-hub'
export interface OpenHubDetail { ids: string[]; bindTo?: string; profile?: ScopeAnswers }
export function openConcern(packId: string, elementId?: string): void {
  window.dispatchEvent(new CustomEvent<OpenHubDetail>(OPEN_HUB_EVENT, { detail: { ids: [packId], bindTo: elementId } }))
}

/** The document whose test results and check.json have been read: the
 *  check waits for them, or a link that opens the Inspector showed the
 *  model without its test results first and then again with them. */
let filesReadFor: string | null = null

/** The repository's .radical/radical.json as the check reads it. */
function repositoryOf(): RepositoryMapping | undefined {
  const repo = useDiagramStore.getState().repository
  return repo ? { file: REPOSITORY_FILE, implements: repo.implements.map((m) => ({ ...m, missing: [] })), verifies: repo.verifies, ...(repo.tests ? { tests: repo.tests } : {}), ...(repo.ci ? { ci: repo.ci } : {}) } : undefined
}

/** Asks the project's Hub for its packs (within five minutes of the last
 *  time, from memory) and checks the model with them. */
async function loadPacks(): Promise<void> {
  const id = documents.getActiveId()
  if (!id) return
  await useHubStore.getState().fetchConcepts()
  if (documents.getActiveId() !== id) return
  const first = packsFor !== id
  packsFor = id
  if (first) recheck()
}

/** The Hub's packs for a check of the active model; nothing while they are on their way. */
function packsNow(): { concerns?: ConcernPack[]; hub?: CheckedHub } {
  const { hub, concepts } = useHubStore.getState()
  return hub && packsFor === documents.getActiveId() ? { concerns: concernPacks(concepts), hub } : {}
}

/** Whether the check of the active model compares it with the Hub's packs. */
const asksHub = (config: CheckConfig): boolean => {
  const { metamodel, c4Nodes } = useDiagramStore.getState()
  return readsHub(documentMetamodel(metamodel, Object.values(c4Nodes)), config)
}

/** The Inspector was opened: its open decisions are the Hub's of now. */
export function refreshPacks(): void {
  if (packsFor && packsFor === documents.getActiveId()) void loadPacks()
}

/** The model checked as a Radical Forge run is to leave it: with the active
 *  model's check.json (without one, as a model kept in the browser, the
 *  strict gate a new model starts with), the Hub's concern packs and the
 *  repository's bindings, as the Inspector checks it, and with what reads
 *  the implementation left out (forgeModelCheck). */
export async function forgeCheckNow(): Promise<ForgeCheck | null> {
  const id = documents.getActiveId()
  if (!id) return null
  const files = await documents.readCheckFiles(id).catch(() => null)
  let config: CheckConfig | null = null
  if (files?.config) {
    try { config = parseCheckConfig(files.config) } catch { config = useInspectorStore.getState().config }
  }
  await loadPacks()
  if (documents.getActiveId() !== id) return null
  const profile = profileOf(config ?? {}, useDocumentsStore.getState().docs, id)
  if (profile) config = { ...config, profile }
  const repository = repositoryOf()
  const baseNodes = useBranchStore.getState().base?.nodes
  return forgeModelCheck(useDiagramStore.getState().saveDiagram(), config, { ...packsNow(), ...(repository ? { repository } : {}), ...(baseNodes ? { baseNodes } : {}) })
}

function recheck(): void {
  const id = documents.getActiveId()
  // Until the model and the files beside it are in, there is nothing whole
  // to show; the Inspector says it is checking.
  if (!id || filesReadFor !== id || loadingDocumentId() === id) return
  const { results, measurements, baseline, config: kept } = useInspectorStore.getState()
  const profile = profileOf(kept, useDocumentsStore.getState().docs, id)
  const config = profile ? { ...kept, profile } : kept
  // saveDiagram gives the live model also while a milestone is on screen.
  // The kept results are a run of the past: a test they lack may have been
  // added since, so it and the goals they leave unmet are warnings.
  // The tests the repository's .radical/radical.json binds count as each
  // scenario's and fitness function's.
  const repository = repositoryOf()
  // The branch's base, for need-answer-changed: a person's words are only added to.
  const baseNodes = useBranchStore.getState().base?.nodes
  const diagram = useDiagramStore.getState().saveDiagram()
  const check = checkModel(diagram, config, { ...(results ? { tests: results.cases, testsReadAt: testsRanAt(results) } : {}), ...(measurements ? { measurements } : {}), ...(baseline.length ? { baseline } : {}), ...packsNow(), ...(repository ? { repository } : {}), ...(baseNodes ? { baseNodes } : {}) })
  useInspectorStore.setState({ check, waiting: notChecked(check, Object.fromEntries(diagram.nodes.map((n) => [n.id, n]))) })
  // Each one's tests with their outcomes, for the element's card.
  const testOutcomes = check.evidence
    ? Object.fromEntries(Object.entries(check.evidence.nodes).filter(([, e]) => e.tests?.length).map(([id, e]) => [id, e.tests!.map((t) => ({ id: t.id, outcome: t.outcome }))]))
    : null
  useDiagramStore.setState({ testOutcomes })
  // What the check says of each element, for the card's Verification.
  useCardVerification.setState({ evidence: check.evidence?.nodes ?? null, findings: findingsByElement(check.findings) })
}

if (typeof window !== 'undefined') {
  let polledFor: string | null = null
  let lastResults = ''
  let lastMeasurements = ''
  let lastReviews = ''
  let lastCiFetch = ''
  let lastRepository: string | null = null

  const poll = async (): Promise<void> => {
    const id = documents.getActiveId()
    if (id !== polledFor) {
      polledFor = id
      filesReadFor = null
      lastResults = lastConfig = lastMeasurements = lastReviews = lastCiFetch = ''
      lastRepository = null
      useDiagramStore.setState({ repository: null, testOutcomes: null })
      useCardVerification.setState({ evidence: null, findings: {} })
      useInspectorStore.setState({ results: null, measurements: null, baseline: [], ciFetch: null, config: {}, configError: null, check: null, waiting: null, configText: '', editedAt: null, readFor: null })
    }
    if (!id) return
    const files = await documents.readCheckFiles(id).catch(() => null)
    // Not readable yet (a browser folder waits for its access): try again
    // on the next poll rather than check without them.
    if (documents.getActiveId() !== id || !files) return
    const resultsText = files.results ?? ''
    const configText = files.config ?? ''
    const measurementsText = files.measurements ?? ''
    const reviewsText = files.reviews ?? ''
    // The record of the last fetch from CI says nothing to the check: only
    // the chips read it.
    const ciFetchText = files.ciFetch ?? ''
    if (ciFetchText !== lastCiFetch) {
      lastCiFetch = ciFetchText
      useInspectorStore.setState({ ciFetch: ciFetchText ? parseCiFetch(ciFetchText) : null })
    }
    // Where the repository builds the model's elements, for the card; none
    // shown while the file does not read.
    const repositoryChanged = files.repository !== lastRepository
    if (repositoryChanged) {
      lastRepository = files.repository
      let repository = null
      try { repository = files.repository === null ? null : parseRepositoryFile(files.repository) } catch { repository = null }
      useDiagramStore.setState({ repository })
      // The tests it binds are evidence: check again with them. The Hub it
      // names may be another one.
      if (filesReadFor === id) recheck()
      if (packsFor === id) void loadPacks()
    }
    if (filesReadFor === id && resultsText === lastResults && configText === lastConfig && measurementsText === lastMeasurements && reviewsText === lastReviews) return
    filesReadFor = id
    lastResults = resultsText
    lastConfig = configText
    lastMeasurements = measurementsText
    lastReviews = reviewsText
    let config: CheckConfig = {}
    let configError: string | null = null
    if (configText) {
      try { config = parseCheckConfig(configText) } catch (error) { configError = `check.json: ${(error as Error).message}` }
    }
    useInspectorStore.setState({ results: resultsText ? parseTestResults(resultsText) : null, measurements: inspectorMeasurements(measurementsText, reviewsText), baseline: parseBaselineStore(measurementsText), config, configError, configText })
    // The Hub's concern packs, for a model that has a check report or
    // settings beside it: the one the Inspector is for.
    if ((resultsText || configText || measurementsText || reviewsText) && packsFor !== id && asksHub(config)) void loadPacks()
    recheck()
    // Read, and checked with what was read: the Inspector may now tell.
    if (useInspectorStore.getState().readFor !== id) useInspectorStore.setState({ readFor: id })
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  /** The user's steps when the active model came in (historyMark). */
  let markAtLoad = historyMark()
  useDiagramStore.subscribe((s, prev) => {
    // Elements moved (the live layout, every frame), or placed in a view as it
    // opens, change nothing it checks.
    if (samePlacesAside(prev.c4Nodes, s.c4Nodes) && s.c4Relations === prev.c4Relations && sameViewsPlacesAside(prev.views, s.views)
      && s.sequences === prev.sequences && s.presentations === prev.presentations && s.metamodel === prev.metamodel
      && s.liveBackup === prev.liveBackup) return
    // The model changed after an edit since it came in, not as it came in.
    const id = documents.getActiveId()
    if (historyMark() !== markAtLoad && id && loadingDocumentId() !== id && (s.c4Nodes !== prev.c4Nodes || s.c4Relations !== prev.c4Relations)) {
      useInspectorStore.setState({ editedAt: Date.now() })
    }
    clearTimeout(timer)
    timer = setTimeout(recheck, RECHECK_MS)
  })
  // The model of the active document is in, and its folder can be read:
  // read the files beside it now rather than at the next poll.
  // The check waits a moment, as after an edit: a model of 21,000 elements
  // took 0.8 s to check, and the model opened that much later.
  onDocumentLoaded((id) => {
    if (id !== documents.getActiveId()) return
    markAtLoad = historyMark()
    clearTimeout(timer)
    timer = setTimeout(recheck, RECHECK_MS)
    void poll()
  })

  // The branch's base came in or changed: answers held there are checked against it.
  useBranchStore.subscribe((s, prev) => { if (s.base !== prev.base) { clearTimeout(timer); timer = setTimeout(recheck, RECHECK_MS) } })

  // The Hub was read again, or the person accepted it.
  useHubStore.subscribe((s, prev) => { if (s.hub !== prev.hub && packsFor && packsFor === documents.getActiveId()) recheck() })

  // Back online: a Hub that was out of reach may answer now.
  window.addEventListener('online', refreshPacks)

  setInterval(() => { void poll() }, POLL_MS)
  useDocumentsStore.subscribe((s) => { if (s.activeId !== polledFor) void poll() })
  void poll()
}
