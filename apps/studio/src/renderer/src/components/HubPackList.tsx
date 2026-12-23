// ─── Several packs, added at once ────────────────────────────────────────────
//
// The packs of a Hub link, or all that are on for the project, on one list:
// each with its decision as it would come in and the elements it binds to,
// ticked unless the model has decided on it already. Change opens the pack's
// wizard, which hands the choice back; Add brings in what is ticked, as one
// undo step (importConcernPacksIntoDiagram).

import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { NODE_COLORS, NODE_FG, TYPE_ICON_PATHS } from '@radical/common/c4'
import { answerTexts, decisionMade, isConcernPack, metamodelProblem, pickVariant, suggestedCover, unanswered } from '@radical/common/concerns'
import type { ScopeAnswers } from '@radical/common/concernScope'
import type { HubConcept, HubConceptSummary } from '@radical/common/hubFormat'
import { resolveParamValues } from '@radical/common/hubImport'
import type { Metamodel } from '@radical/common/metamodel'
import { keysOnTop } from '@radical/ui/components/keysHere'
import { MarkdownText } from '@radical/ui/components/MarkdownText'
import { useHubStore } from '@radical/ui/store/hubStore'
import { categoryTheme, hubGroupOf } from '@radical/ui/types/hubTheme'
import { openingAnswers, placesFor, type PackToAdd } from '../hub/importConcept'
import { ConcernWizard } from './ConcernWizard'
import { useDialogFocus } from './dialogKeys'

interface Props {
  /** The packs to choose from; empty while the catalogue is on its way. */
  packs: HubConceptSummary[]
  /** Whose proposed answers the packs come with. */
  profile: ScopeAnswers | undefined
  /** What to say over the list (the profile a link brought is kept). */
  note?: string
  /** The model they go into. */
  nodes: Record<string, C4Node>
  relations: Record<string, C4Relation>
  metamodel: Metamodel | undefined
  selectedNodeId: string | null
  onAdd: (packs: PackToAdd[]) => void
  onClose: () => void
}

interface Row {
  pack: HubConceptSummary
  /** Its file; none while it is fetched. */
  concept?: HubConcept
  answers: Record<string, string>
  elements: string[]
  /** The decision as it would come in. */
  decision: string
  /** Empty places that keep the decision proposed. */
  empty: number
  /** The model's decision on the same concern. */
  made?: C4Node
  /** Why the model cannot take it. */
  problem: string | null
}

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

export function HubPackList({ packs, profile, note, nodes, relations, metamodel, selectedNodeId, onAdd, onClose }: Props): React.ReactElement {
  const loaded = useHubStore((s) => s.loaded)
  const loadConcept = useHubStore((s) => s.loadConcept)
  const [failed, setFailed] = useState<Record<string, string>>({})
  // What the user changed: whether a pack is wanted, and its answers and elements.
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [chosen, setChosen] = useState<Record<string, { answers: Record<string, string>; elements: string[] }>>({})
  const [changing, setChanging] = useState<string | null>(null)
  const changeButton = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    for (const { id } of packs) {
      loadConcept(id).catch((e: unknown) => setFailed((f) => ({ ...f, [id]: e instanceof Error ? e.message : 'network error' })))
    }
  }, [packs, loadConcept])

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && keysOnTop(dialogRef.current, e)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const rows = useMemo(() => packs.map((pack): Row => {
    const concept = loaded[pack.id]
    const made = isConcernPack(pack) ? decisionMade(pack, nodes) : undefined
    if (!concept) return { pack, made, answers: {}, elements: [], decision: '', empty: 0, problem: null }
    const answers = chosen[pack.id]?.answers ?? openingAnswers(concept, profile)
    const elements = (chosen[pack.id]?.elements ?? suggestedCover(placesFor(concept, nodes, relations, metamodel, null).suggestions)).filter((id) => nodes[id])
    const values = resolveParamValues(concept.templateParams ?? [], answers)
    const texts = answerTexts(concept.templateParams, values)
    const adr = pickVariant(concept, values).nodes.find((n) => n.type === 'adr')
    return {
      pack, concept, made, answers, elements,
      decision: String(adr?.decision ?? pack.description).replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k: string) => texts[k] ?? ''),
      empty: unanswered(concept.templateParams, values).length,
      problem: metamodelProblem(concept, metamodel),
    }
  }), [packs, loaded, chosen, profile, nodes, relations, metamodel])

  const canAdd = (r: Row): boolean => !failed[r.pack.id] && !r.problem
  const wanted = (r: Row): boolean => canAdd(r) && (ticked[r.pack.id] ?? !r.made)
  const picked = rows.filter(wanted)
  // A metamodel that holds no decisions refuses them all: said once.
  const refused = rows.length > 0 && rows.every((r) => r.problem && r.problem === rows[0].problem) ? rows[0].problem : null
  const waiting = picked.some((r) => !r.concept)
  // Ticking a pack the model has decided on is a choice of its own.
  const tickable = rows.some((r) => canAdd(r) && !r.made)
  const tickAll = (on: boolean): void => setTicked(Object.fromEntries(rows.map((r) => [r.pack.id, on && !r.made])))
  const add = (): void => onAdd(picked.flatMap((r) => (r.concept ? [{ concept: r.concept, answers: r.answers, elements: r.elements }] : [])))

  const open = rows.find((r) => r.pack.id === changing && r.concept)
  const closeWizard = (): void => {
    setChanging(null)
    changeButton.current?.focus()
  }

  return (
    <div className="nw hi" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Add packs from the Hub" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <aside className="nw-side">
        <div className="nw-type">
          <span className="nw-type-icon" style={{ background: NODE_COLORS.adr, width: 36, height: 36 }} aria-hidden="true">
            <svg viewBox="0 0 16 16" width={18} height={18} fill={NODE_FG.adr}><path d={TYPE_ICON_PATHS.adr} /></svg>
          </span>
          <div className="nw-type-text">
            <div className="nw-type-label">Import from Hub</div>
            <div className="nw-title">{packs.length ? count(packs.length, 'pack') : 'Concern packs'}</div>
          </div>
        </div>
        <div className="nw-keys" aria-hidden="true">
          <span><kbd>Esc</kbd> close</span>
        </div>
      </aside>

      <section className="nw-main">
        <header className="nw-head">
          <h2 className="nw-heading">Which of these come into the model?</h2>
          <p className="nw-help">
            Each comes with the answers {profile ? 'your project profile proposes' : 'most projects give'}. Untick what you do not want, or change its answers.
          </p>
          <button type="button" className="nw-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="nw-body hi-body">
          {!packs.length && <div className="nw-empty">Loading the Hub…</div>}
          {note && <p className="hi-pick-note" role="status">{note}</p>}
          {refused && <div className="nw-empty hi-error" role="alert">This model cannot take the packs: {refused}.</div>}
          <ul className="hi-list">
            {rows.map((r) => {
              const { id, name } = r.pack
              const on = wanted(r)
              const theme = categoryTheme(hubGroupOf(r.pack))
              return (
                <li key={id} className={`hi-pack hi-pick${on ? '' : ' off'}`}>
                  <input
                    type="checkbox" className="nw-check" id={`pick-${id}`} aria-describedby={`pick-${id}-text`}
                    checked={on} disabled={!canAdd(r)}
                    onChange={() => setTicked((t) => ({ ...t, [id]: !on }))}
                  />
                  <div className="hi-pack-text">
                    <label className="hi-pack-name" htmlFor={`pick-${id}`}>{name}</label>
                    <div className="hi-pick-decision" id={`pick-${id}-text`}>
                      {failed[id] ? `Could not be loaded: ${failed[id]}` : r.concept ? <MarkdownText text={r.decision} /> : 'Loading…'}
                    </div>
                    <div className="hi-pack-meta">
                      <span className="hi-pack-group">
                        <span className="hi-dot" style={{ background: theme.color }} aria-hidden="true" />
                        {theme.label}
                      </span>
                      {r.made && <span className="hi-pick-made">{(r.made as { status?: string }).status === 'accepted' ? 'Decided' : 'Proposed'} in the model already: {r.made.label}</span>}
                      {r.concept && !r.problem && (r.elements.length
                        ? <span>For {r.elements.map((e) => nodes[e].label).join(', ')}</span>
                        : <span className="hi-warn">For nothing in the model yet</span>)}
                      {r.empty > 0 && <span>Proposed until {count(r.empty, 'empty place')} {r.empty === 1 ? 'is' : 'are'} filled in</span>}
                      {r.problem && !refused && <span className="hi-warn">Cannot be added: {r.problem}</span>}
                    </div>
                  </div>
                  <button
                    type="button" className="nw-btn hi-add" disabled={!r.concept || !!r.problem} aria-label={`Change ${name}`}
                    onClick={(e) => { changeButton.current = e.currentTarget; setChanging(id) }}
                  >
                    Change
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        <footer className="nw-foot">
          <button type="button" className="nw-btn ghost" disabled={!picked.length && !tickable} onClick={() => tickAll(picked.length === 0)}>{picked.length ? 'Untick all' : 'Tick all'}</button>
          <span className="nw-spacer" />
          <button type="button" className="nw-btn ghost" onClick={onClose}>Cancel</button>
          <button type="button" className="nw-btn primary" onClick={add} disabled={!picked.length || waiting}>Add {count(picked.length, 'pack')}</button>
        </footer>
      </section>

      {open?.concept && (
        <ConcernWizard
          concept={open.concept}
          {...placesFor(open.concept, nodes, relations, metamodel, selectedNodeId)}
          nodes={nodes}
          chosen={{ answers: open.answers, elements: open.elements }}
          onCancel={closeWizard}
          onImport={(answers, elements) => {
            setChosen((c) => ({ ...c, [open.pack.id]: { answers, elements } }))
            setTicked((t) => ({ ...t, [open.pack.id]: true }))
            closeWizard()
          }}
        />
      )}
    </div>
  )
}
