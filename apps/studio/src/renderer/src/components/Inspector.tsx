// ─── Inspector ───────────────────────────────────────────────────────────────
//
// What `radical check` says about the open model, as a place of the
// activity rail, as the Views section is (ADR Inspector is a panel): its
// button on the rail, above Settings, shows its tabs in the left panel and
// the tab picked in place of the view, in Designer, Viewer and Presenter.
// A section's tab on the rail, the button again or ⌘J goes back to the
// view. Its tabs: Overview (a score for each dimension, then what is to
// fix), Model (the model on its own: consistency, completeness,
// traceability, decisions), Implementation (what the tests say:
// requirements and ADRs verified, tests the model does not name),
// Measurements (what the sensors measured), Paths (the verification path
// of any element, found by its name: PathsTab), Debt (what the check finds
// that does not fail it) and This branch (what changed since the base, with
// what the tests say of it). Each finding is in one place: what fails the
// check in To fix, the rest in Debt. What it counts, on the rail, in its
// head and in its verdict, is what has to be settled for the check to pass
// (toFix.ts), not every error radical check reports; with nothing to fix,
// how many checks nothing ran (notChecked.ts), and green only with none.
// A bar over it says how old the test results, measurements and reviews
// are, and gives the verdict.
// Each element a tab names is a link: it shows the element in the
// perspective open, selected with its properties card (showElement). What
// it may change is what the perspective may: its fixes edit the model in
// Designer, and from Viewer or Presenter they are made in Designer. The
// check runs on the live model as it is (persistence/inspector.ts). The
// check.json settings are Inspector settings… in the Settings menu.

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { changeWork } from '@radical/common/branchChanges'
import { testsRanAt, withBoundTests } from '@radical/common/check'
import { hubNotRead } from './inspector/notChecked'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { showElement, toggleInspector, useInspectorNav, usePlaceHold, type InspectorTab } from '../navigation'
import { refreshPacks, useEvidenceRead, useInspectorStore } from '../persistence/inspector'
import { useBranchStore } from '../persistence/branchChanges'
import { NoBase, ThisBranch } from './inspector/ThisChange'
import { useDocumentsStore } from '../store/documentStore'
import { changeTotal } from './BranchChanges'
import { TabBadge, dimensionsOf, type Ctx } from './inspector/shared'
import { OverviewTab } from './inspector/OverviewTab'
import { ModelTab } from './inspector/ModelTab'
import { ImplementationTab } from './inspector/ImplementationTab'
import { DebtTab } from './inspector/DebtTab'
import { clearRuleFocus, showRule } from './inspector/ruleFocus'
import { debtCount, settleCount, toFix } from './inspector/toFix'
import { MeasurementsTab, measurementsBadge } from './inspector/MeasurementsTab'
import { FreshnessChips } from './inspector/Freshness'
import { modelChangedAt, waitingForMeasurement } from './inspector/attention'
import { PathsTab } from './inspector/PathsTab'
import { HubStatus } from './HubSource'
import { openCheckSettings } from './inspector/checkSettingsOpen'

type Tab = InspectorTab

/** The shortcut that opens and closes the panel, as VS Code's ⌘J. */
export const INSPECTOR_KEYS = typeof navigator !== 'undefined' && navigator.platform?.includes('Mac') ? '⌘J' : 'Ctrl+J'

/** The branch's changes and what the tests say of them (This branch). */
function useBranchWork(): { branch: ReturnType<typeof useBranchStore.getState>; work: ReturnType<typeof changeWork> | null } {
  const branch = useBranchStore()
  const results = useInspectorStore((s) => s.results)
  const measurements = useInspectorStore((s) => s.measurements)
  const metamodel = useDiagramStore((s) => s.metamodel)
  // The tests the repository's .radical/radical.json binds are each one's.
  const verifies = useDiagramStore((s) => s.repository?.verifies)
  const work = useMemo(() => branch.changes && branch.baseModel && branch.model
    ? changeWork(branch.changes, branch.baseModel, { ...branch.model, nodes: Object.fromEntries(withBoundTests(Object.values(branch.model.nodes), verifies).map((n) => [n.id, n])) }, metamodel, results?.cases, measurements ?? undefined)
    : null, [branch.changes, branch.baseModel, branch.model, metamodel, results, measurements, verifies])
  return { branch, work }
}

/** The Inspector's tabs, in the left panel in place of its sections. */
export function InspectorSection(): React.ReactElement {
  // Its counts once the files beside the model are read, never a partial one.
  const read = useEvidenceRead()
  const check = useInspectorStore((s) => (read ? s.check : null))
  const { branch, work } = useBranchWork()
  const tab: Tab = useInspectorNav((s) => s.tab) ?? 'overview'
  return <SideNav tab={tab} onTab={(t) => useInspectorNav.setState({ tab: t })} check={check} branch={branch} work={work} />
}

/** The tab picked, in place of the view. */
export function InspectorMain(): React.ReactElement {
  const check = useInspectorStore((s) => s.check)
  const read = useEvidenceRead()
  const results = useInspectorStore((s) => s.results)
  const measurements = useInspectorStore((s) => s.measurements)
  const ciFetch = useInspectorStore((s) => s.ciFetch)
  const waiting = useInspectorStore((s) => s.waiting)
  const configError = useInspectorStore((s) => s.configError)
  const editedAt = useInspectorStore((s) => s.editedAt)
  // The live model, as the check and the changes read it, also while a
  // milestone is on screen (its elements are parked in liveBackup).
  const nodes = useDiagramStore((s) => s.activeSnapshotId && s.liveBackup ? s.liveBackup.nodes : s.c4Nodes) as Record<string, C4Node>
  const relations = useDiagramStore((s) => s.activeSnapshotId && s.liveBackup ? s.liveBackup.relations : s.c4Relations) as Record<string, C4Relation>
  const metamodel = useDiagramStore((s) => s.metamodel)
  const activeDoc = useDocumentsStore((s) => s.docs.find((d) => d.id === s.activeId) ?? null)
  // The verification path on screen is part of the place (the route), and
  // the panel's Back walks the paths opened from it.
  const traceId = useInspectorNav((s) => s.trace)
  const setTrace = (id: string | null): void => useInspectorNav.setState({ trace: id })
  const [traceStack, setTraceStack] = useState<string[]>([])
  useEffect(() => {
    setTraceStack((s) => !traceId ? [] : s[s.length - 1] === traceId ? s : s[s.length - 2] === traceId ? s.slice(0, -1) : [...s, traceId])
  }, [traceId])
  // The verdict asks the Overview to bring To fix into view.
  const [attention, setAttention] = useState(0)
  // Until the user picks one, the first tab: Overview.
  // In a store, not in the component: the route names the tab.
  const picked = useInspectorNav((s) => s.tab)
  const setTab = (tab: Tab): void => useInspectorNav.setState({ tab })
  const { branch, work } = useBranchWork()
  // A path is drawn in the Paths tab: asked for from a card or a finding, it opens there.
  useEffect(() => { if (traceId && picked !== 'paths') setTab('paths') }, [traceId, picked])
  const tab: Tab = traceId ? 'paths' : picked ?? 'overview'
  const branchIds = useMemo(() => branch.changes && branch.base ? new Set(Object.keys(branch.changes.nodes)) : null, [branch.changes, branch.base])

  // An element it names is shown on the view, which the Inspector gives
  // back: one move, so Back returns to the Inspector (usePlaceHold).
  const show = useCallback((id: string): void => {
    usePlaceHold.setState((h) => ({ held: h.held + 1 }))
    try {
      toggleInspector(false)
      showElement(id)
    } finally {
      usePlaceHold.setState((h) => ({ held: Math.max(0, h.held - 1) }))
    }
  }, [])

  // The packs the open decisions are of, as the Hub has them now.
  useEffect(refreshPacks, [])

  // The verdict leads to what is to fix, on the Overview.
  const onVerdict = (): void => { setTrace(null); clearRuleFocus(); setTab('overview'); setAttention((n) => n + 1) }
  const toSettle = useMemo(() => check ? settleCount(toFix(check)) : 0, [check])

  // The whole check, with what was read beside the model, or none: a check
  // without the test results said "no results" for a moment.
  if (!check || !read) {
    return (
      <Main>
        <div className="insp-body"><div className="insp-main"><p className="insp-muted">Checking the model…</p></div></div>
      </Main>
    )
  }

  const ctx: Ctx = { nodes, metamodel, evidence: check.evidence?.nodes, peek: show }
  // The folder as the commands that read the evidence again name it.
  const folder = activeDoc?.folderPath?.split(/[\\/]/).filter(Boolean).pop() ?? activeDoc?.name ?? '<folder>'
  const changedAt = modelChangedAt(editedAt, branch.base, branch.changes ? changeTotal(branch.changes.counts) : 0)
  const noBranch = 'No base beside this model, so Studio cannot tell what this branch changed: radical hooks install saves one.'
  const onRule = (rule: string): void => showRule(rule, check)

  return (
    <Main>
      {(
        <header className="insp-topbar">
          <FreshnessChips results={results} measurements={measurements} ciFetch={ciFetch} folder={folder} changedAt={changedAt}
            waiting={measurements ? [] : waitingForMeasurement(check.evidence?.nodes, nodes)} />
          <Verdict check={check} toSettle={toSettle} waiting={waiting?.count ?? 0} onClick={onVerdict} />
        </header>
      )}
      <div className="insp-body">
        {tab === 'paths' && (
          <PathsTab nodes={nodes} relations={relations} evidence={check.evidence} cases={results?.cases}
            ranAt={results ? testsRanAt(results) : undefined} folderPath={activeDoc?.folderPath} stack={traceStack}
            onTrace={setTrace} onBack={() => setTrace(traceStack[traceStack.length - 2] ?? null)} onDetails={show} />
        )}
        <div className="insp-main" hidden={tab === 'paths'}>
          <div id="insp-panel" role="tabpanel" aria-labelledby={`insp-tab-${tab}`} className="insp-tabpanel">
            <HubStatus />
            {configError && <p className="insp-notice warn">{configError}. The default rule settings apply.</p>}
            {tab === 'overview' && <OverviewTab check={check} ctx={ctx} branchIds={branchIds} waiting={waiting} folder={folder} debt={debtCount(check)}
              onTab={setTab} onDebt={() => setTab('debt')} focus={attention} />}
            {tab === 'model' && <ModelTab check={check} ctx={ctx} relations={relations} onSettings={openCheckSettings} onRule={onRule} />}
            {tab === 'implementation' && <ImplementationTab check={check} ctx={ctx} relations={relations} onSettings={openCheckSettings} />}
            {tab === 'debt' && <DebtTab check={check} ctx={ctx} relations={relations} branchIds={branchIds} noBranch={noBranch} folder={folder} onSettings={openCheckSettings} />}
            {tab === 'measurements' && <MeasurementsTab measurements={measurements} ctx={ctx} folder={folder} onTrace={setTrace} />}
            {tab === 'branch' && !branch.base && <NoBase />}
            {tab === 'branch' && branch.changes && branch.base && branch.baseModel && <ThisBranch work={work} changes={branch.changes} base={branch.base} baseModel={branch.baseModel} ctx={ctx} />}
          </div>
        </div>
      </div>
    </Main>
  )
}

/** The Inspector's box in place of the view. */
function Main({ children }: { children: React.ReactNode }): React.ReactElement {
  return <section id="insp-dock" className="insp insp-area" aria-label="Inspector">{children}</section>
}

const TAB_INFO: Record<Tab, { label: string; about: string; icon: React.ReactNode }> = {
  overview: { label: 'Overview', about: 'The scores, and what to fix', icon: <path d="M2.5 13.5h11M4 11V7m4 4V4m4 7V8.5" /> },
  model: { label: 'Model', about: 'The model on its own', icon: <><rect x="2" y="2.5" width="5" height="4" rx="1" /><rect x="9" y="9.5" width="5" height="4" rx="1" /><path d="M4.5 6.5v3.5a1.5 1.5 0 0 0 1.5 1.5h3" /></> },
  implementation: { label: 'Implementation', about: 'What the tests say', icon: <><path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" /></> },
  measurements: { label: 'Measurements', about: 'What the sensors measured', icon: <><path d="M2.5 12.5h11" /><path d="M3.5 10.5 6 7l2.5 2 4-5" /><circle cx="12.5" cy="4" r="1" /></> },
  paths: { label: 'Paths', about: 'From need or ADR to the tests', icon: <><circle cx="3.5" cy="4" r="1.5" /><circle cx="12.5" cy="12" r="1.5" /><path d="M5 4h3.5a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2" /></> },
  debt: { label: 'Debt', about: 'Found, and not failing the check', icon: <><path d="M3 4.5h10M3 8h10M3 11.5h6" /><circle cx="12.5" cy="11.5" r="1" /></> },
  branch: { label: 'This branch', about: 'Changed since the base', icon: <><circle cx="4.5" cy="3.5" r="1.5" /><circle cx="4.5" cy="12.5" r="1.5" /><circle cx="11.5" cy="5.5" r="1.5" /><path d="M4.5 5v6M11.5 7c0 2.5-2 3-7 4" /></> },
}

/** The Inspector's tabs, drawn as the Views section draws its views: the
 *  section's head (its name and the errors), then a card for each tab,
 *  ↑/↓ moving between them. */
function SideNav({ tab, onTab, check, branch, work }: {
  tab: Tab
  onTab: (tab: Tab) => void
  check: ReturnType<typeof useInspectorStore.getState>['check']
  branch: ReturnType<typeof useBranchStore.getState>
  work: ReturnType<typeof changeWork> | null
}): React.ReactElement {
  const hasBranch = !!(branch.changes && branch.base)
  const measurements = useInspectorStore((s) => s.measurements)
  const measured = check ? measurementsBadge(measurements, check.evidence?.nodes) : null
  const metricsOf = (perspective: 'model' | 'implementation') => {
    if (!check) return null
    const ids = new Set(dimensionsOf(perspective).map((d) => d.id))
    return check.metrics.filter((m) => ids.has(m.dimension))
  }
  const model = metricsOf('model')
  const impl = metricsOf('implementation')
  // What has to be settled for the check to pass, not every error it reports.
  const toSettle = useMemo(() => check ? settleCount(toFix(check)) : 0, [check])
  const waiting = useInspectorStore((s) => s.waiting?.count ?? 0)
  const debts = useMemo(() => check ? debtCount(check) : 0, [check])
  const tabs: Array<[Tab, React.ReactNode]> = [
    ['overview', !check ? null : toSettle ? <span key="b" className="insp-pill bad" title={settleTitle(toSettle, check.errors, waiting)}>✗ {toSettle} to fix</span>
      : waiting ? <span key="b" className="insp-pill warn" title={settleTitle(0, check.errors, waiting)}>◷ {waiting} not checked</span>
      : hubNotRead(check) ? <span key="b" className="insp-pill warn" title={settleTitle(0, check.errors, 0, true)}>◷ not checked</span>
      : <span key="b" className="insp-pill ok">✓ nothing to fix</span>],
    ['model', model ? <TabBadge key="b" metrics={model} /> : null],
    ['implementation', !check ? null : check.evidence && impl ? <TabBadge key="b" metrics={impl} /> : <span key="b" className="insp-pill none">no results</span>],
    ['measurements', !measured ? null : measured.count ? <React.Fragment key="b">
      <span className="insp-pill none" title="Measurements beside the model">{measured.count}</span>
      {measured.failed > 0 && <span className="insp-pill bad" title="Values off their condition">✗ {measured.failed}</span>}
      {measured.stale > 0 && <span className="insp-pill warn" title="Measurements too old for their condition">◷ {measured.stale}</span>}
    </React.Fragment> : <span key="b" className="insp-pill none">none</span>],
    ['paths', null],
    ['debt', !check ? null : debts ? <span key="b" className="insp-pill none" title="Findings that do not fail the check">{debts}</span> : <span key="b" className="insp-pill none">none</span>],
    // Changes on branch is here only: without a base, how to save one.
    ['branch', hasBranch ? <React.Fragment key="b">
      <span className="insp-pill none" title="Elements and relations changed since the base">{changeTotal(branch.changes!.counts)}</span>
      {work && work.newRequirements > 0 && <span className={`insp-pill ${work.newVerified === work.newRequirements ? 'ok' : 'warn'}`} title="New requirements of this branch verified">{work.newVerified} / {work.newRequirements} verified</span>}
      {branch.on && <span className="insp-pill new" title="Marked on the canvas">on the canvas</span>}
    </React.Fragment> : <span key="b" className="insp-pill none">no base</span>],
  ]
  // The Paths tab keeps the path picked; any other leaves it.
  const pick = (id: Tab): void => { if (id !== 'paths') useInspectorNav.setState({ trace: null }); clearRuleFocus(); onTab(id) }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const at = tabs.findIndex(([id]) => id === tab)
    const next = tabs[(at + (e.key === 'ArrowDown' ? 1 : tabs.length - 1)) % tabs.length][0]
    pick(next)
    e.currentTarget.querySelector<HTMLElement>(`#insp-tab-${next}`)?.focus()
  }
  return (
    <div className="insp-side lp-section" style={{ ['--sec-color' as string]: toSettle ? 'var(--danger)' : waiting ? 'var(--warning)' : 'var(--success)' }}>
      <div className="lp-section-head">
        <span className="lp-section-title">Inspector</span>
        {check && <span className="lp-section-count" title={settleTitle(toSettle, check.errors, waiting)}>{toSettle || waiting}</span>}
      </div>
      <div className="lp-section-body">
        <div className="lp-section-body-pad">
          <div className="insp-side-list" role="tablist" aria-orientation="vertical" aria-label="Inspector" onKeyDown={onKeyDown}>
            {tabs.map(([id, badge]) => (
              <button key={id} type="button" role="tab" id={`insp-tab-${id}`} aria-selected={tab === id} aria-controls="insp-panel"
                tabIndex={tab === id ? 0 : -1} className={`lp-card insp-side-card${tab === id ? ' active' : ''}`} onClick={() => pick(id)}>
                <span className="lp-view-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{TAB_INFO[id].icon}</svg>
                </span>
                <span className="lp-card-body">
                  <span className="lp-card-title">{TAB_INFO[id].label}</span>
                  <span className="lp-card-meta"><span>{TAB_INFO[id].about}</span></span>
                  {badge && <span className="insp-side-badges">{badge}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** What a count of findings to settle stands for, with the count of
 *  errors radical check reports when that differs (a rule over its baseline
 *  counts every finding it has as an error), and how many scenarios and
 *  fitness functions nothing checked (`waiting`), or that the Hub was not
 *  read (`noHub`). */
export function settleTitle(toSettle: number, errors: number, waiting = 0, noHub = false): string {
  if (!toSettle && !waiting && noHub) return 'Nothing to fix so far; open decisions were not checked: the Hub was not read'
  if (!toSettle) return waiting ? `Nothing to fix so far; not checked yet: ${waiting} of the scenarios and fitness functions` : 'Nothing to fix: the check passes'
  const settle = `${toSettle} to fix for the check to pass`
  return errors === toSettle ? settle : `${settle}; radical check counts ${errors} errors, every finding of a rule over its baseline among them`
}

/** The check's verdict, which leads to what is to fix. It names no
 *  warnings: they are the Debt tab's. The tab's name is in the left panel's
 *  list, so the report has no head of its own. */
function Verdict({ check, toSettle, waiting, onClick }: { check: NonNullable<ReturnType<typeof useInspectorStore.getState>['check']>; toSettle: number; waiting: number; onClick: () => void }): React.ReactElement {
  const noHub = hubNotRead(check)
  return (
    <button type="button" className={`insp-verdict ${toSettle ? 'bad' : waiting || noHub ? 'wait' : 'ok'}`} title={`${settleTitle(toSettle, check.errors, waiting, noHub)}. Show what is to ${toSettle || !waiting ? 'fix' : 'run'}`} onClick={onClick}>
      {toSettle ? `✖ ${toSettle} to fix` : waiting ? `◷ ${waiting} not checked` : noHub ? '◷ Open decisions not checked' : '✓ Nothing to fix'}
    </button>
  )
}
