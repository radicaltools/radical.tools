// ─── The Crucible place of the activity rail ────────────────────────────────
// ADR "Crucible findings are a place of the rail": the findings counted by
// status and by source in the left panel, each a filter; in place of the
// view, the findings the filters let through in a table and the one picked
// whole, with its status and notes set here and the commands that replay
// and harden it.

import React, { useEffect, useMemo, useState } from 'react'
import { findingFromMarkdown, type Finding, type FindingStatus } from '@radical/crucible/format'
import type { C4Node } from '@radical/common/c4'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { SOURCES, STATUSES, STUDIO_STATUSES, closeCrucible, filtered, replayCommand, saveFinding, toLookAt, useCrucibleStore, type SuiteEntry } from './crucibleStore'
import type { SuiteSpec } from '@radical/crucible/spec'
import { showElement, usePlaceHold } from '../navigation'
import { switchPerspective } from '../presentationsPlace'
import { useReadOnlyDocument } from '../persistence/readOnly'

const STATUS_INFO: Record<FindingStatus, { label: string; about: string; tone: string }> = {
  open: { label: 'Open', about: 'Found, not settled', tone: 'bad' },
  question: { label: 'Question', about: 'A person decides whether it is a bug', tone: 'warn' },
  hardened: { label: 'Hardened', about: 'A test fails while it is there', tone: 'new' },
  fixed: { label: 'Fixed', about: 'Its test passes', tone: 'ok' },
  intended: { label: 'Intended', about: 'Meant so, a decision says why', tone: 'none' },
}
const SOURCE_INFO: Record<Finding['source'], { label: string; about: string }> = {
  fuzz: { label: 'Fuzz', about: 'radical fuzz broke a rule' },
  explore: { label: 'Explore', about: 'An exploratory run, re-run' },
  sense: { label: 'Sense', about: 'A measurement off its condition' },
}

/** Why the place has nothing to show, and what makes it show something. */
export function noneText(none: 'no-settings' | 'unreachable' | null): string {
  if (none === 'unreachable') return 'Studio shows the findings of a model kept in a folder of its repository: on the desktop, or in a browser with the repository\'s folder opened.'
  return 'This repository has no Crucible settings yet. Run radical crucible init in it, then radical fuzz --survey: the findings it records show here.'
}

/** The filters in the left panel, as the Inspector's tabs are drawn there. */
export function CrucibleSection(): React.ReactElement {
  const findings = useCrucibleStore((s) => s.findings)
  const statuses = useCrucibleStore((s) => s.statuses)
  const sources = useCrucibleStore((s) => s.sources)
  const query = useCrucibleStore((s) => s.query)
  const folder = useCrucibleStore((s) => s.folder)
  const count = toLookAt(findings)
  const by = <K extends string>(key: (f: Finding) => K): Record<string, number> => {
    const out: Record<string, number> = {}
    for (const f of findings) out[key(f)] = (out[key(f)] ?? 0) + 1
    return out
  }
  const byStatus = by((f) => f.status)
  const bySource = by((f) => f.source)
  return (
    <div className="insp-side lp-section crucible-side" style={{ ['--sec-color' as string]: count ? 'var(--danger)' : 'var(--success)' }}>
      <div className="lp-section-head">
        <span className="lp-section-title">Crucible</span>
        <span className="lp-section-count" title="Findings open or in question">{count}</span>
      </div>
      <div className="lp-section-body">
        <div className="lp-section-body-pad">
          <input className="crucible-search" type="search" placeholder="Find a finding…" aria-label="Find a finding"
            value={query} onChange={(e) => useCrucibleStore.setState({ query: e.target.value })} />
          <div className="crucible-filter-head">Status</div>
          <div className="insp-side-list" role="group" aria-label="Status">
            {STATUSES.map((st) => (
              <button key={st} type="button" aria-pressed={statuses[st]} className={`lp-card insp-side-card crucible-filter${statuses[st] ? ' active' : ''}`}
                onClick={() => useCrucibleStore.setState((s) => ({ statuses: { ...s.statuses, [st]: !s.statuses[st] } }))}>
                <span className="lp-card-body">
                  <span className="lp-card-title">{STATUS_INFO[st].label}</span>
                  <span className="lp-card-meta"><span>{STATUS_INFO[st].about}</span></span>
                </span>
                <span className={`insp-pill ${STATUS_INFO[st].tone}`}>{byStatus[st] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="crucible-filter-head">Source</div>
          <div className="insp-side-list" role="group" aria-label="Source">
            {SOURCES.map((src) => (
              <button key={src} type="button" aria-pressed={sources[src]} className={`lp-card insp-side-card crucible-filter${sources[src] ? ' active' : ''}`}
                onClick={() => useCrucibleStore.setState((s) => ({ sources: { ...s.sources, [src]: !s.sources[src] } }))}>
                <span className="lp-card-body">
                  <span className="lp-card-title">{SOURCE_INFO[src].label}</span>
                  <span className="lp-card-meta"><span>{SOURCE_INFO[src].about}</span></span>
                </span>
                <span className="insp-pill none">{bySource[src] ?? 0}</span>
              </button>
            ))}
          </div>
          {folder && <p className="crucible-folder" title="The findings folder, from the repository's root">{folder}</p>}
        </div>
      </div>
    </div>
  )
}

/** The findings' table and the finding picked, in place of the view. */
export function CrucibleMain(): React.ReactElement {
  const state = useCrucibleStore()
  const shown = useMemo(() => filtered(state), [state.findings, state.statuses, state.sources, state.query])
  const picked = state.findings.find((f) => f.id === state.picked) ?? null
  const pick = (id: string): void => useCrucibleStore.setState({ picked: id, notice: null })
  const onKeyDown = (e: React.KeyboardEvent<HTMLTableSectionElement>): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const at = shown.findIndex((f) => f.id === state.picked)
    const next = shown[Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) {
      pick(next.id)
      e.currentTarget.querySelector<HTMLElement>(`[data-finding="${next.id}"]`)?.focus()
    }
  }
  let body: React.ReactNode
  if (!state.readFor) body = <p className="insp-muted">Reading the findings…</p>
  else if (state.none) body = <p className="insp-muted crucible-none">{noneText(state.none)}</p>
  else if (!state.findings.length) body = <p className="insp-muted crucible-none">No findings yet in {state.folder}. radical fuzz --survey and radical explore record them there.</p>
  else body = (
    <div className="crucible-split">
      <div className="crucible-table-wrap">
        <table className="crucible-table" aria-label="Findings">
          <thead><tr><th>Id</th><th>Title</th><th>Status</th><th>Source</th><th>Rule</th><th>Found</th></tr></thead>
          <tbody onKeyDown={onKeyDown}>
            {shown.map((f) => (
              <tr key={f.id} data-finding={f.id} tabIndex={0} aria-selected={f.id === state.picked} className={f.id === state.picked ? 'active' : undefined}
                onClick={() => pick(f.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(f.id) } }}>
                <td className="crucible-id">{f.id}</td>
                <td>{f.title}</td>
                <td><span className={`insp-pill ${STATUS_INFO[f.status]?.tone ?? 'none'}`}>{STATUS_INFO[f.status]?.label ?? f.status}</span></td>
                <td>{SOURCE_INFO[f.source].label}</td>
                <td className="crucible-rule">{f.rule}</td>
                <td className="crucible-found">{f.found}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="insp-muted">No finding passes the filters.</p>}
        {state.unreadable.length > 0 && <p className="insp-muted">Not read as findings: {state.unreadable.join(', ')}.</p>}
      </div>
      {picked
        ? <FindingDetail key={picked.id} finding={picked} text={state.texts[picked.id] ?? ''} folder={state.folder} />
        : <div className="crucible-detail crucible-detail-empty"><p className="insp-muted">Pick a finding to see it whole.</p></div>}
    </div>
  )
  const tab = state.tab
  const setTab = (t: 'findings' | 'suites'): void => useCrucibleStore.setState({ tab: t })
  const tabs: Array<['findings' | 'suites', string, number]> = [['findings', 'Findings', state.findings.length], ['suites', 'Suites', state.suites.length]]
  return (
    <section id="crucible-dock" className="insp insp-area crucible" aria-label="Crucible">
      <div className="insp-body"><div className="insp-main crucible-main">
        <div className="insp-tabs crucible-tabs" role="tablist" aria-label="Crucible">
          {tabs.map(([t, label, n]) => (
            <button key={t} type="button" role="tab" id={`crucible-tab-${t}`} aria-selected={tab === t} aria-controls={`crucible-panel-${t}`}
              className={`insp-tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}
              onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const next = t === 'findings' ? 'suites' : 'findings'; setTab(next); document.getElementById(`crucible-tab-${next}`)?.focus() } }}>
              {label} <span className="insp-pill none">{n}</span>
            </button>
          ))}
        </div>
        <div className="crucible-panel" role="tabpanel" id={`crucible-panel-${tab}`} aria-labelledby={`crucible-tab-${tab}`}>
          {tab === 'findings' ? body : <SuitesView />}
        </div>
      </div></div>
    </section>
  )
}

// ─── The suites: each spec's worlds, actions and rules ──────────────────────
// ADR "Fuzz suite spec in .radical/crucible": a suite's spec says what it runs
// on, does and checks; Studio shows it as it is, each rule's element a link.

function SuitesView(): React.ReactElement {
  const state = useCrucibleStore()
  if (!state.readFor) return <p className="insp-muted">Reading the suites…</p>
  if (state.none) return <p className="insp-muted crucible-none">{noneText(state.none)}</p>
  if (!state.suites.length) return <p className="insp-muted crucible-none">No suite specs in .radical/crucible/suites. radical crucible init writes one, with the fuzz file that implements it.</p>
  const picked = state.suites.find((s) => s.path === state.pickedSuite) ?? state.suites[0]
  return (
    <div className="crucible-split crucible-suites">
      <div className="crucible-suite-list" role="listbox" aria-label="Suites">
        {state.suites.map((s) => (
          <button key={s.path} type="button" role="option" aria-selected={s === picked} className={`crucible-suite-card${s === picked ? ' active' : ''}`}
            onClick={() => useCrucibleStore.setState({ pickedSuite: s.path })}>
            <span className="crucible-suite-name">{s.spec?.suite ?? s.path.split('/').pop()}</span>
            {s.spec
              ? <span className="crucible-suite-counts">{count(s.spec.worlds.length, 'world')} · {count(s.spec.actions.length, 'action')} · {count(s.spec.rules.length, 'rule')}</span>
              : <span className="crucible-suite-counts bad">cannot be read</span>}
          </button>
        ))}
      </div>
      <SuiteDetail key={picked.path} entry={picked} findings={state.findings} />
    </div>
  )
}

const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

function SuiteDetail({ entry, findings }: { entry: SuiteEntry; findings: readonly Finding[] }): React.ReactElement {
  const spec = entry.spec
  if (!spec) {
    return (
      <article className="crucible-detail" aria-label={entry.path}>
        <header><div className="crucible-detail-id">{entry.path}</div><h2>This spec cannot be read</h2></header>
        <ul className="crucible-problems">{entry.problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
      </article>
    )
  }
  const maxWeight = Math.max(1, ...spec.actions.map((a) => a.weight))
  const total = spec.actions.reduce((n, a) => n + a.weight, 0)
  const byRule = new Map<string, number>()
  for (const f of findings) if (f.file === spec.implementation && (f.status === 'open' || f.status === 'question')) byRule.set(f.rule, (byRule.get(f.rule) ?? 0) + 1)
  return (
    <article className="crucible-detail crucible-suite" aria-label={`Suite ${spec.suite}`}>
      <header>
        <div className="crucible-detail-id">{entry.path}</div>
        <h2>{spec.suite}</h2>
        {spec.description && <p className="crucible-suite-about">{spec.description}</p>}
        <dl className="crucible-fields"><dt>Implemented by</dt><dd><code>{spec.implementation}</code></dd></dl>
      </header>
      <h3>Worlds</h3>
      <table className="crucible-table crucible-spec-table" aria-label="Worlds">
        <thead><tr><th>World</th><th>Seed</th><th>Runs</th><th>Longest</th><th>What it is</th></tr></thead>
        <tbody>{spec.worlds.map((w) => (
          <tr key={w.name}><td className="crucible-id">{w.name}</td><td className="crucible-num">{w.seed}</td><td className="crucible-num">{w.runs}</td><td className="crucible-num">{w.length}</td><td>{w.description ?? ''}</td></tr>
        ))}</tbody>
      </table>
      <h3>Actions</h3>
      <table className="crucible-table crucible-spec-table" aria-label="Actions">
        <thead><tr><th>Action</th><th>Weight</th><th>Takes</th><th>What it does</th></tr></thead>
        <tbody>{spec.actions.map((a) => (
          <tr key={a.name}>
            <td className="crucible-id">{a.name}</td>
            <td className="crucible-weight" title={`${a.weight} of ${total}: drawn ${Math.round((a.weight / total) * 100)} % of the time`}>
              <span className="crucible-weight-bar" style={{ width: `${Math.round((a.weight / maxWeight) * 48)}px` }} /><span className="crucible-num">{a.weight}</span>
            </td>
            <td className="crucible-params">{a.parameters ? Object.entries(a.parameters).map(([k, v]) => <span key={k} title={v}>{k}</span>) : <span className="insp-muted">—</span>}</td>
            <td>{a.description ?? ''}</td>
          </tr>
        ))}</tbody>
      </table>
      <h3>Rules</h3>
      <table className="crucible-table crucible-spec-table" aria-label="Rules">
        <thead><tr><th>Rule</th><th>What must hold after every step</th><th>Verifies</th><th>Open</th></tr></thead>
        <tbody>{spec.rules.map((r) => (
          <tr key={r.name}>
            <td className="crucible-id">{r.name}</td>
            <td>{r.description ?? ''}</td>
            <td><RuleTarget id={r.verifies} /></td>
            <td className="crucible-num">{byRule.get(r.name) ? <span className="insp-pill bad">{byRule.get(r.name)}</span> : <span className="insp-muted">0</span>}</td>
          </tr>
        ))}</tbody>
      </table>
    </article>
  )
}

/** The model element a rule verifies, a link that shows it. */
function RuleTarget({ id }: { id: SuiteSpec['rules'][number]['verifies'] }): React.ReactElement {
  const node = useDiagramStore((s) => {
    if (!id) return null
    const nodes = s.activeSnapshotId && s.liveBackup ? s.liveBackup.nodes : s.c4Nodes
    return (nodes[id] as C4Node | undefined) ?? null
  })
  if (!id) return <span className="insp-muted">—</span>
  if (!node) return <span className="insp-muted" title={id}>not in this model</span>
  const show = (): void => {
    usePlaceHold.setState((h) => ({ held: h.held + 1 }))
    try { closeCrucible(); showElement(node.id) } finally { usePlaceHold.setState((h) => ({ held: Math.max(0, h.held - 1) })) }
  }
  return <button type="button" className="crucible-link" onClick={show} title="Show it in the model">{node.label}</button>
}

/** A finding's status and notes as the text `base` holds them; `or` when it does not read. */
function findingStatusOf(base: string, or: FindingStatus): FindingStatus {
  try { return findingFromMarkdown(base).status } catch { return or }
}
function findingNotesOf(base: string, or: string | undefined): string | undefined {
  try { return findingFromMarkdown(base).notes } catch { return or }
}

/** A command, with Copy. */
function Command({ label, text }: { label: string; text: string }): React.ReactElement {
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t) }, [copied])
  return (
    <div className="crucible-command">
      <span className="crucible-label">{label}</span>
      <code>{text}</code>
      <button type="button" className="insp-btn crucible-copy" aria-label={`Copy ${label.toLowerCase()} command`}
        onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined) }}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  )
}

/** The scenario of the model a finding's test is bound to, by id or name. */
function useScenario(name: string | undefined): C4Node | null {
  return useDiagramStore((s) => {
    if (!name) return null
    const nodes = s.activeSnapshotId && s.liveBackup ? s.liveBackup.nodes : s.c4Nodes
    return (nodes[name] as C4Node | undefined) ?? (Object.values(nodes) as C4Node[]).find((n) => n.type === 'scenario' && n.label === name) ?? null
  })
}

function FindingDetail({ finding: f, text, folder }: { finding: Finding; text: string; folder: string | null }): React.ReactElement {
  const notice = useCrucibleStore((s) => (s.notice?.id === f.id ? s.notice : null))
  // The draft, and the file's text it started from: a save writes only over
  // that text, so a change made elsewhere meanwhile is never undone.
  const [draft, setDraft] = useState<{ status: FindingStatus; notes: string; base: string }>({ status: f.status, notes: f.notes ?? '', base: text })
  const { status, notes } = draft
  const [saving, setSaving] = useState(false)
  const dirty = status !== findingStatusOf(draft.base, f.status) || notes.trim() !== (findingNotesOf(draft.base, f.notes) ?? '').trim()
  // The file read again with no edit under way: the draft follows it.
  useEffect(() => { if (!dirty && draft.base !== text) setDraft({ status: f.status, notes: f.notes ?? '', base: text }) }, [text, dirty])
  const setStatus = (st: FindingStatus): void => setDraft((d) => ({ ...d, status: st }))
  const setNotes = (n: string): void => setDraft((d) => ({ ...d, notes: n }))
  const reset = (): void => setDraft({ status: f.status, notes: f.notes ?? '', base: text })
  const settable = STUDIO_STATUSES.includes(f.status)
  // Status and notes are set in Designer only; Viewer shows them.
  const designer = useDiagramStore((s) => s.appMode === 'designer')
  const readOnlyDoc = useReadOnlyDocument()
  const scenario = useScenario(f.scenario)
  const replay = replayCommand(f, folder)
  const show = (id: string): void => {
    usePlaceHold.setState((h) => ({ held: h.held + 1 }))
    try { closeCrucible(); showElement(id) } finally { usePlaceHold.setState((h) => ({ held: Math.max(0, h.held - 1) })) }
  }
  const fields: Array<[string, React.ReactNode]> = [
    ['Rule', f.rule],
    ['Source', `${SOURCE_INFO[f.source].label}${f.round ? ` · ${f.round}${f.run !== undefined ? `, run ${f.run}` : ''}` : ''}`],
    ['Found', `${f.found}${f.commit ? ` at ${f.commit}` : ''}`],
    ...(f.file ? [['Fuzz file', <code key="v">{f.file}{f.suite ? ` › ${f.suite}` : ''}{f.world ? ` › ${f.world}` : ''}</code>] as [string, React.ReactNode]] : []),
    ...(f.seed !== undefined ? [['Seed', <code key="v">{f.seed}{f.path ? `, path ${f.path}` : ''}{f.length !== undefined ? `, ${f.length} steps` : ''}</code>] as [string, React.ReactNode]] : []),
    ...(f.test ? [['Test', <code key="v">{f.test}</code>] as [string, React.ReactNode]] : []),
    ...(f.scenario ? [['Scenario', scenario
      ? <button key="v" type="button" className="crucible-link" onClick={() => show(scenario.id)} title="Show it in the model">{scenario.label}</button>
      : <span key="v">{f.scenario} <span className="insp-muted">(not in this model)</span></span>] as [string, React.ReactNode]] : []),
  ]
  return (
    <article className="crucible-detail" aria-label={`Finding ${f.id}`}>
      <header>
        <div className="crucible-detail-id">{f.id} <span className={`insp-pill ${STATUS_INFO[f.status]?.tone ?? 'none'}`}>{STATUS_INFO[f.status]?.label ?? f.status}</span></div>
        <h2>{f.title}</h2>
      </header>
      <dl className="crucible-fields">
        {fields.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}
      </dl>
      <h3>Steps</h3>
      {f.steps.length ? <ol className="crucible-steps">{f.steps.map((s, i) => <li key={i}>{s}</li>)}</ol> : <p className="insp-muted">None recorded.</p>}
      <h3>What differs</h3>
      <pre className="crucible-differs">{f.detail || '—'}</pre>
      {(replay || settable) && <h3>Commands</h3>}
      {replay && <Command label="Replay" text={replay} />}
      {settable && <Command label="Harden" text={`radical harden --finding ${f.id}`} />}
      <h3>Status and notes</h3>
      {!designer ? (
        // Viewer only shows them, as the Inspector edits nothing of its own there.
        <div className="crucible-edit crucible-view-only">
          <dl className="crucible-fields">
            <dt>Status</dt><dd>{STATUS_INFO[f.status]?.label ?? f.status}</dd>
            <dt>Notes</dt><dd className="crucible-notes-text">{f.notes?.trim() || <span className="insp-muted">None</span>}</dd>
          </dl>
          {!readOnlyDoc && (
            <div className="crucible-actions">
              <button type="button" className="insp-btn" onClick={() => switchPerspective('designer')}>Edit in Designer</button>
            </div>
          )}
        </div>
      ) : (
      <div className="crucible-edit">
        {settable
          ? (
            <label className="crucible-status">
              <span className="crucible-label">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as FindingStatus)} aria-label="Status">
                {STUDIO_STATUSES.map((st) => <option key={st} value={st}>{STATUS_INFO[st].label}</option>)}
              </select>
            </label>
          )
          : <p className="insp-muted crucible-harden-only">{STATUS_INFO[f.status]?.label ?? f.status}: set by radical harden, once a test failed without the fix. Studio does not change it.</p>}
        {status === 'intended' && f.status !== 'intended' && <p className="insp-muted">Name in the notes the ADR or requirement that says the behaviour is meant.</p>}
        <label className="crucible-notes">
          <span className="crucible-label">Notes</span>
          <textarea value={notes} rows={4} onChange={(e) => setNotes(e.target.value)} aria-label="Notes" />
        </label>
        <div className="crucible-actions">
          <button type="button" className="insp-btn primary" disabled={!dirty || saving}
            onClick={() => {
              setSaving(true)
              void saveFinding(f.id, status, notes, draft.base).then((r) => {
                // Saved or refused: the draft starts again from the file as it is now.
                if (r !== 'failed') { const now = useCrucibleStore.getState(); const nf = now.findings.find((x) => x.id === f.id); setDraft({ status: nf?.status ?? f.status, notes: nf?.notes ?? '', base: now.texts[f.id] ?? '' }) }
              }).finally(() => setSaving(false))
            }}>Save</button>
          {dirty && <button type="button" className="insp-btn ghost" onClick={reset}>Discard</button>}
          {notice && <span role="status" className={`crucible-notice ${notice.tone}`}>{notice.text}</span>}
        </div>
      </div>
      )}
    </article>
  )
}
