// ─── The parts Radical Forge's panel is drawn with ──────────────────────────
// What the run makes is drawn, not written out: an element as a pill with
// its type's badge in the metamodel's colour (a click shows it), what the AI
// says as a note in Markdown, numbers as tiles, a proposed refinement as a
// diff, an error as a card that says what to do. The panel (RadicalForgeModal)
// and the agent's run (AgentForgeModal) share the step bar.

import { HubStatus } from './HubSource'
import React from 'react'
import { MarkdownText } from '@radical/ui/components/MarkdownText'
import { QuotedText } from '@radical/ui/components/FindingText'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { openCard, showNodeInView } from '@radical/ui/store/showInView'
import { oneCounts, type OneOutcome, type ProposalLine } from '@radical/common/ai/forge'
import type { ToolCallDetail } from '../ai/runner'

/** An element as a pill shows it: its id when it is in the model (a click
 *  shows it), its type and label. */
export interface PillElement { id?: string; type: string; label: string }

const SHORT: Record<string, string> = {
  requirement: 'REQ', need: 'NEED', scenario: 'SCEN', 'fitness-fn': 'FF', adr: 'ADR', domain: 'DOM', entity: 'ENT',
  'state-machine': 'SM', state: 'STATE', pseudostate: 'PS', event: 'EVT', process: 'PROC', step: 'STEP', mockup: 'UI',
  person: 'ACTOR', system: 'SYS', container: 'CONT', component: 'COMP', database: 'DB', webapp: 'WEB', queue: 'QUEUE', group: 'GROUP',
}

/** A type's badge: a short name for the known types, else the first letters. */
export function typeShort(type: string, label?: string): string {
  if (SHORT[type]) return SHORT[type]
  const words = (label ?? type).split(/[\s_-]+/).filter(Boolean)
  return (words.length > 1 ? words.map((w) => w[0]).join('') : words[0]?.slice(0, 4) ?? '?').toUpperCase()
}

/** Shows `id` on the view on screen, selected, with its card open. */
export function showElement(id: string): void {
  showNodeInView(id, useDiagramStore.getState().activeViewId ?? null)
  openCard()
}

/** An element: its type's badge in the metamodel's colour, and its label. */
export function ElementPill({ el, title }: { el: PillElement; title?: string }): React.ReactElement {
  const def = useDiagramStore((s) => s.metamodel?.nodeTypes[el.type])
  const exists = useDiagramStore((s) => !!(el.id && s.c4Nodes[el.id]))
  const badge = (
    <span className="forge-pill-type" style={{ background: def?.color ?? '#475569', color: def?.fg ?? '#fff' }}>
      {typeShort(el.type, def?.label)}
    </span>
  )
  const tip = title ?? `${def?.label ?? el.type} "${el.label}"${exists ? ' — show it on the canvas' : ''}`
  return exists ? (
    <button type="button" className="forge-pill forge-pill-link" title={tip} onClick={() => showElement(el.id!)}>
      {badge}<span className="forge-pill-label">{el.label}</span>
    </button>
  ) : (
    <span className="forge-pill" title={tip}>{badge}<span className="forge-pill-label">{el.label}</span></span>
  )
}

/** The mark of the AI beside what it says. */
export function AiMark(): React.ReactElement {
  return <span className="forge-ai-mark" aria-hidden>✦</span>
}

/** What the AI said, in Markdown, as a note beside its mark. */
export function AiNote({ text, className = '' }: { text: string; className?: string }): React.ReactElement {
  return (
    <div className={`forge-ai-note ${className}`}>
      <AiMark />
      <div className="forge-ai-bubble"><MarkdownText text={text} /></div>
    </div>
  )
}

/** Numbers at a glance. */
export function StatTiles({ tiles }: { tiles: Array<{ value: string; label: string; tone?: 'good' | 'warn' }> }): React.ReactElement {
  return (
    <div className="forge-tiles">
      {tiles.map((t) => (
        <div key={t.label} className={`forge-tile${t.tone ? ` forge-tile-${t.tone}` : ''}`}>
          <div className="forge-tile-value">{t.value}</div>
          <div className="forge-tile-label">{t.label}</div>
        </div>
      ))}
    </div>
  )
}

/** A section of the panel: a head (its title, what it says beside it) and a body. */
export function ForgeCard({ title, meta, icon, children, className = '', testId }: {
  title?: React.ReactNode; meta?: React.ReactNode; icon?: React.ReactNode; children?: React.ReactNode; className?: string; testId?: string
}): React.ReactElement {
  return (
    <div className={`forge-card ${className}`} data-testid={testId}>
      {(title || meta) && (
        <div className="forge-card-head">
          {icon}
          {title && <span className="forge-card-title">{title}</span>}
          {meta && <span className="forge-card-meta">{meta}</span>}
        </div>
      )}
      {children}
    </div>
  )
}

/** An error as the user can act on it: what happened, what to do, the
 *  provider's own words, and the actions. */
export function ForgeAlert({ message, onRetry, onProviders }: { message: string; onRetry?: () => void; onProviders?: () => void }): React.ReactElement {
  const tooLong = /^The request no longer fits the AI model's context window\. (.*?) The provider said: (.*)$/s.exec(message)
  const http = /^(Anthropic|OpenAI|Gemini|Ollama) HTTP (\d+): (.*)$/s.exec(message)
  let title = 'Something went wrong'
  let detail = ''
  let raw = message
  if (tooLong) { title = 'The request no longer fits the AI model\'s context window'; detail = tooLong[1]; raw = tooLong[2] }
  else if (/aborted/i.test(message)) { title = 'Stopped'; detail = 'The stage was cancelled; generate it again when you are ready.'; raw = '' }
  else if (/failed to fetch|network/i.test(message)) { title = 'The AI provider could not be reached'; detail = 'Check the connection and the provider\'s address, then try again.' }
  else if (http) {
    const status = Number(http[2])
    let said = http[3]
    try { const body = JSON.parse(said) as { error?: { message?: string } | string }; said = (typeof body.error === 'string' ? body.error : body.error?.message) ?? said } catch { /* as it is */ }
    raw = said
    title = status === 401 || status === 403 ? `${http[1]} refused the key` : status === 429 || status === 529 ? `${http[1]} is busy` : `${http[1]} answered with an error (${status})`
    detail = status === 401 || status === 403 ? 'Check the key in AI providers.' : status === 429 || status === 529 ? 'Wait a moment and try again.' : ''
  }
  return (
    <div className="forge-alert" role="alert" data-testid="forge-alert">
      <span className="forge-alert-icon" aria-hidden>⚠</span>
      <div className="forge-alert-body">
        <div className="forge-alert-title">{title}</div>
        {detail && <div className="forge-alert-detail">{detail}</div>}
        {raw && <div className="forge-alert-raw">{raw}</div>}
        {(onRetry || onProviders) && (
          <div className="forge-row">
            {onRetry && <button type="button" className="forge-btn forge-btn-secondary forge-btn-sm" onClick={onRetry}>Try again</button>}
            {onProviders && <button type="button" className="forge-btn forge-btn-ghost forge-btn-sm" onClick={onProviders}>AI providers…</button>}
          </div>
        )}
      </div>
    </div>
  )
}

const OP_LABEL: Record<ProposalLine['change'], string> = { add: '+ add', link: '+ link', change: '~ change', move: '↳ move' }

/** A proposed refinement as a diff: each change with its element, and each
 *  field with its old value struck through beside the new. */
export function ProposalDiff({ lines }: { lines: ProposalLine[] }): React.ReactElement {
  const metamodel = useDiagramStore((s) => s.metamodel)
  // A field by its label in the metamodel (EARS type), else its key in words.
  const labelOf = (type: string | undefined, key: string): string =>
    (type && metamodel?.nodeTypes[type]?.properties?.find((p) => p.key === key)?.label) ?? (key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' '))
  return (
    <ol className="forge-proposal-changes">
      {lines.map((line, i) => (
        <li key={i} className={`forge-proposal-change forge-proposal-${line.change}`} aria-label={line.text}>
          <div className="forge-diff-head">
            <span className={`forge-diff-op forge-diff-op-${line.change}`}>{OP_LABEL[line.change]}</span>
            {line.subject ? <ElementPill el={line.subject} /> : <span>{line.text}</span>}
            {line.target && (
              <>
                <span className="forge-diff-rel">{line.change === 'link' ? `${line.relationType ?? ''} →` : line.change === 'move' ? 'into' : 'in'}</span>
                <ElementPill el={line.target} />
              </>
            )}
          </div>
          {!!line.fields?.length && (
            <dl className="forge-diff-fields">
              {line.fields.map((f) => (
                <React.Fragment key={f.key}>
                  <dt>{labelOf(line.change === 'link' ? undefined : line.subject?.type, f.key)}</dt>
                  <dd>
                    {f.old !== undefined && <><span className="forge-diff-old">{f.old}</span><span className="forge-diff-arrow"> → </span></>}
                    <span className="forge-diff-new">{f.value}</span>
                  </dd>
                </React.Fragment>
              ))}
            </dl>
          )}
        </li>
      ))}
    </ol>
  )
}

/** A gap or finding's sentence, its quoted words in bold. */
export function GapText({ text }: { text: string }): React.ReactElement {
  return <span className="forge-gap-text"><QuotedText text={text} /></span>
}

/** One step of the step bar. */
export interface StepItem {
  id: string
  label: string
  /** The number in the dot: the stage's place; none for Description and Finish. */
  num?: number
  state: 'todo' | 'active' | 'done'
  /** Done, while it is the step on screen too: its dot carries ✓. */
  complete?: boolean
  stopped?: boolean
  skipped?: boolean
  refined?: number
  pending?: boolean
  title: string
  disabled: boolean
}

/** The run's steps on one line: a dot each (✓ done, ! stopped, its number
 *  to come), joined by a line that fills as the run goes, its name below. */
export function ForgeStepper({ steps, onPick }: { steps: StepItem[]; onPick?: (id: string) => void }): React.ReactElement {
  return (
    <div className="forge-steps" role="tablist">
      {steps.map((st) => {
        const mark = st.stopped ? '!' : st.state === 'done' || st.complete ? '✓' : st.num !== undefined ? String(st.num) : st.id === 'export' ? '⚑' : '•'
        return (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={st.state === 'active'}
            className={`forge-step${st.state === 'active' ? ' active' : ''}${st.state === 'done' ? ' done' : ''}${st.skipped ? ' skipped' : ''}${st.stopped ? ' stopped' : ''}${st.pending ? ' waiting' : ''}${st.complete ? ' complete' : ''}`}
            disabled={st.disabled}
            onClick={() => onPick?.(st.id)}
            title={st.title}
          >
            {/* The mark is drawn from data-mark: the step's text is its name. */}
            <span className="forge-step-dot" data-mark={mark} aria-hidden />
            {st.stopped && <span className="forge-step-stopped" data-testid="forge-step-stopped" aria-label="stopped without finishing">!</span>}
            <span className="forge-step-name">{st.label}</span>
            {(!!st.refined || st.pending) && (
              <span className={`forge-step-refined${st.pending ? ' pending' : ''}`} data-testid="forge-step-refined" aria-label={`${st.refined ?? 0} refinements of earlier stages${st.pending ? ', one waiting for your answer' : ''}`}>
                ✎{st.refined || ''}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** One thing the AI did in a round, as the live list shows it. */
export interface ActivityEntry { text: string; ok?: boolean; detail?: ToolCallDetail; reason?: string }

const EVENT_ICON: Record<ToolCallDetail['op'], string> = { add: '+', link: '↗', change: '~', remove: '−', move: '↳', other: '•' }

/** A tool call of the round: the elements it is about as pills; a failed
 *  one in red with why; a write refused (to an earlier stage) in grey. */
export function ProgressEvent({ entry }: { entry: ActivityEntry }): React.ReactElement {
  const d = entry.detail
  if (entry.ok === false) {
    return (
      <div className="forge-progress-entry forge-progress-entry-error forge-event">
        <span className="forge-event-icon" aria-hidden>!</span>
        <span className="forge-progress-entry-text-inner">{entry.text}{entry.reason && <span className="forge-event-why"> — {entry.reason}</span>}</span>
      </div>
    )
  }
  if (entry.text.startsWith('↩')) {
    return (
      <div className="forge-progress-entry forge-progress-entry-refused forge-event">
        <span className="forge-event-icon" aria-hidden>↩</span>
        <span className="forge-progress-entry-text-inner">{entry.text.replace(/^↩\s*/, '')}</span>
      </div>
    )
  }
  return (
    <div className={`forge-progress-entry forge-progress-entry-action forge-event forge-event-${d?.op ?? 'other'}`} title={entry.text}>
      <span className="forge-event-icon" aria-hidden>{EVENT_ICON[d?.op ?? 'other']}</span>
      {d?.subject ? (
        <>
          {d.op === 'change' && <span className="forge-event-rel">changed</span>}
          {d.op === 'remove' && <span className="forge-event-rel">removed</span>}
          {d.op === 'link' && d.relationType && <span className="forge-event-rel">{d.relationType}</span>}
          <ElementPill el={d.subject} />
          {d.target && <><span className="forge-event-rel">{d.op === 'move' ? 'into' : '→'}</span><ElementPill el={d.target} /></>}
        </>
      ) : <span className="forge-progress-entry-text-inner">{entry.text}</span>}
    </div>
  )
}

/** A finding of the model's check, as the panel keeps it. */
export interface CheckItem { key: string; rule: string; code?: string; message: string; nodeId?: string }

/** What the model's check says after a run, as the panel keeps it. */
export interface CheckView {
  passes: boolean
  /** check.json, or the strict gate of a new model without one. */
  gate: 'check.json' | 'strict'
  toFix: CheckItem[]
  toSettle: CheckItem[]
  /** Fixed by the rounds of the check. */
  fixed?: number
  /** What came of each finding, gone through one by one. */
  outcomes?: OneOutcome[]
}

const OUTCOME_MARK: Record<OneOutcome['status'], string> = { fixed: '✓', 'not-applicable': '–', left: '✗' }

/** What came of the gaps or findings gone through one by one: how many were
 *  fixed, did not apply, or were left, and each with the AI's words. */
export function OneByOneCard({ outcomes, what, testId }: { outcomes: OneOutcome[]; what: string; testId: string }): React.ReactElement {
  const n = oneCounts(outcomes)
  return (
    <details className="forge-card forge-gaps forge-one-by-one" data-testid={testId} open={n.left > 0}>
      <summary>
        <span className="forge-card-title">{outcomes.length} {what}, one by one</span>
        <span className="forge-card-meta">{[`${n.fixed} fixed`, n.notApplicable ? `${n.notApplicable} not applicable` : '', n.left ? `${n.left} left` : ''].filter(Boolean).join(' · ')}</span>
      </summary>
      <ul className="forge-gap-list">
        {outcomes.map((o, i) => (
          <li key={`${o.rule}-${o.nodeId ?? ''}-${i}`} data-outcome={o.status}>
            <span className={`forge-one-mark ${o.status}`} aria-label={o.status.replace('-', ' ')}>{OUTCOME_MARK[o.status]}</span>
            <span><GapText text={o.message} />{o.reason && <span className="forge-hint forge-one-reason"> {o.reason}</span>}{!!o.broughtIn && <span className="forge-hint forge-one-brought"> Its change brought in {o.broughtIn} new finding{o.broughtIn === 1 ? '' : 's'}, gone through below.</span>}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

const CHECK_LIST_LIMIT = 20

/** Whether the model passes its check.json after the run, the implementation
 *  left out, and what still fails: each finding with Show →, a concern with
 *  Answer its questions → (the person's decision, in the Hub). */
export function ForgeCheckCard({ check, onFix, onSettle, onDecline, busy, now }: {
  check: CheckView
  /** The finding being fixed now, one by one. */
  now?: string | null
  onFix?: () => void
  onSettle?: (item: CheckItem) => void
  /** Records an open concern as not needed for this system. */
  onDecline?: (item: CheckItem) => void
  busy?: boolean
}): React.ReactElement {
  const nodes = useDiagramStore((s) => s.c4Nodes)
  const gate = check.gate === 'check.json' ? 'check.json' : 'strict gate (no check.json)'
  const fixed = check.fixed ? `fixed ${check.fixed} on the way` : ''
  const item = (f: CheckItem, action?: React.ReactNode): React.ReactElement => (
    <li key={`${f.key}-${f.nodeId ?? ''}-${f.message}`}>
      <span className="forge-check-rule">{f.key}</span>
      <GapText text={f.message} />
      {action}
    </li>
  )
  return (
    <ForgeCard
      className={`forge-check ${check.passes ? 'forge-check-pass' : 'forge-check-fail'}`}
      testId="forge-check"
      icon={<span className={`forge-check-mark${check.passes ? ' pass' : ''}`} aria-hidden>{check.passes ? '✓' : '!'}</span>}
      title={check.passes ? `The model passes its ${gate}` : `The model fails its ${gate} on ${check.toFix.length}`}
      meta={['the implementation left out', fixed].filter(Boolean).join(' · ')}
    >
      {check.toFix.length > 0 && (
        <>
          <ul className="forge-gap-list">
            {check.toFix.slice(0, CHECK_LIST_LIMIT).map((f) => item(f, f.nodeId && nodes[f.nodeId]
              ? <button type="button" className="forge-link forge-gap-show" onClick={() => showElement(f.nodeId!)}>Show →</button>
              : undefined))}
          </ul>
          {check.toFix.length > CHECK_LIST_LIMIT && <span className="forge-hint">and {check.toFix.length - CHECK_LIST_LIMIT} more, in the Inspector</span>}
        </>
      )}
      <HubStatus />
      {check.toSettle.length > 0 && (
        <>
          <span className="forge-hint">Open concerns, yours to decide: Answer its questions → opens one and brings in its pack; Not needed records that this system does not need it.</span>
          <ul className="forge-gap-list">
            {check.toSettle.slice(0, CHECK_LIST_LIMIT).map((f) => item(f, f.code && (onSettle || onDecline)
              ? (
                <span className="forge-gap-actions">
                  {onSettle && <button type="button" className="forge-link forge-gap-show" onClick={() => onSettle(f)}>Answer its questions →</button>}
                  {onDecline && <button type="button" className="forge-link forge-gap-show" onClick={() => onDecline(f)}>Not needed</button>}
                </span>
              )
              : undefined))}
          </ul>
        </>
      )}
      {onFix && !check.passes && (
        <div className="forge-row">
          <span className="forge-hint">{busy ? (now ? `Fixing ${now}` : 'The AI is fixing them one by one, deleting nothing you made…') : 'What is left after the AI went through them one by one; it tries again on request.'}</span>
          <button type="button" className="forge-btn forge-btn-secondary forge-btn-sm" onClick={onFix} disabled={busy}>{busy ? 'Fixing…' : 'Fix with AI'}</button>
        </div>
      )}
      {!!check.outcomes?.length && <OneByOneCard outcomes={check.outcomes} what={check.outcomes.length === 1 ? 'finding' : 'findings'} testId="forge-check-outcomes" />}
    </ForgeCard>
  )
}
