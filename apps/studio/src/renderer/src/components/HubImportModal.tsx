import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useHubStore, type HubConcept, type HubConceptSummary } from '@radical/ui/store/hubStore'
import { designerEditModel, editAsDesigner } from '@radical/ui/store/designerEdit'
import { useInspectorNav } from '../navigation'
import { editsModel, useDiagramStore } from '@radical/ui/store/diagramStore'
import { useDialogFocus } from './dialogKeys'
import { conceptMatches } from '@radical/common/hubFormat'
import { CONCERN_GROUPS, decisionMade, goneFromHub, isConcernPack, linkedPacks, metamodelProblem, packIsOn } from '@radical/common/concerns'
import type { ScopeAnswers } from '@radical/common/concernScope'
import { categoryTheme, hubGroupOf } from '@radical/ui/types/hubTheme'
import { NODE_COLORS, NODE_FG, TYPE_ICON_PATHS } from '@radical/common/c4'
import { ConcernWizard } from './ConcernWizard'
import { HubPackList } from './HubPackList'
import { HubPackRow } from './HubPackRow'
import { HubName, HubStatus } from './HubSource'
import { ProjectProfile } from './ProjectProfile'
import { adoptProfile, saveProjectProfile, useProjectProfile } from '../persistence/inspector'
import { isReadOnlyDocument, READ_ONLY_NOTICE } from '../persistence/readOnly'
import { importConcernPackIntoDiagram, importConcernPacksIntoDiagram, placesFor, type PackToAdd } from '../hub/importConcept'
import { keysOnTop } from '@radical/ui/components/keysHere'

// ─── Props ──────────────────────────────────────────────────────────────────

interface Props {
  open: boolean
  onClose: () => void
  /** When provided, the modal shows only these hub concept IDs (from ?hub= URL param). */
  preselectedIds?: string[]
  /** The element a concern pack is bound to by default (the Inspector's
   *  concern finding opens the modal with it). */
  bindTo?: string
  /** The project profile a Hub link brought with its packs: kept with a
   *  model that has none (adoptProfile). */
  linkProfile?: ScopeAnswers
}

// ─── Component ──────────────────────────────────────────────────────────────

export function HubImportModal({ open, onClose, preselectedIds, bindTo, linkProfile }: Props): React.ReactElement | null {
  const {
    loading,
    error,
    activeCategory,
    setCategory,
    searchQuery,
    fetchConcepts,
    loadConcept,
    setSearch,
    resetFilters,
    filteredConcepts,
  } = useHubStore()

  // Fetch on open (respects cache).
  useEffect(() => {
    if (open) void fetchConcepts()
  }, [open, fetchConcepts])

  // The packs being chosen from one list (HubPackList), asked for here; a
  // Hub link with several opens on it.
  const [adding, setAdding] = useState<HubConceptSummary[] | null>(null)
  const allConcepts = useHubStore((s) => s.concepts)
  // An older pack's link is the pack that took its place; one nothing took
  // the place of is said, and alone it shows the catalogue.
  const { found: linked, gone } = useMemo(() => linkedPacks(preselectedIds ?? [], allConcepts.filter(isConcernPack)), [preselectedIds, allConcepts])
  const asked = !!preselectedIds?.length && (!allConcepts.length || linked.length > 0)
  const goneNote = allConcepts.length ? goneFromHub(gone) : ''
  // While the catalogue is on its way, how many of the link's packs it has is not known.
  const linkList = (preselectedIds?.length ?? 0) > 1 && !error && (linked.length > 1 || !allConcepts.length)
  const listing = adding ?? (linkList ? linked : null)

  // Esc to close; the list of several packs has its own.
  useEffect(() => {
    if (!open || listing) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && keysOnTop(dialogRef.current, e)) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, listing])

  // Reset filters when opening.
  useEffect(() => {
    if (open) resetFilters()
  }, [open, resetFilters])

  const concepts = useMemo(() => {
    if (!open) return []
    const all = filteredConcepts()
    return asked ? all.filter((c) => linked.some((l) => l.id === c.id)) : all
  }, [open, loading, filteredConcepts, activeCategory, searchQuery, asked, linked])

  // How many packs each group holds for the search typed (the side list's
  // counts): the store's search, every group.
  const groupCounts = useMemo(() => {
    const idSet = asked ? new Set(linked.map((c) => c.id)) : null
    const counts: Record<string, number> = { all: 0 }
    for (const c of useHubStore.getState().concepts) {
      if (idSet && !idSet.has(c.id)) continue
      if (!conceptMatches(c, searchQuery)) continue
      counts.all++
      const g = hubGroupOf(c)
      counts[g] = (counts[g] ?? 0) + 1
    }
    return counts
  }, [open, loading, searchQuery, asked, linked])

  // A concern pack being answered (ConcernWizard).
  const [concernConcept, setConcernConcept] = useState<HubConcept | null>(null)

  // Reset any in-flight picker/dialog state when the modal is opened fresh —
  // otherwise closing mid-flow (Esc, backdrop click) and reopening for an
  // unrelated concept resurrects the stale overlay for whatever was pending.
  useEffect(() => {
    if (!open) return
    setConcernConcept(null)
    setAdding(null)
  }, [open])

  // Concept ids whose .radical file is being fetched ("Add to Model" in flight).
  const [fetchingIds, setFetchingIds] = useState<Set<string>>(new Set())

  // The project profile: what switches each pack on or off. A Hub link names
  // its packs itself, so it asks nothing.
  const profile = useProjectProfile()
  const questions = useMemo(() => allConcepts.find((c) => c.concern?.scope)?.concern?.scope?.questions ?? [], [allConcepts])
  const asksProfile = !asked && questions.length > 0
  const saveProfile = useCallback((next: ScopeAnswers) => {
    saveProjectProfile(next, questions).catch((error: unknown) => {
      useDiagramStore.getState().pushNotification(`The project profile could not be saved: ${(error as Error).message}`, 'error')
    })
  }, [questions])

  // Said on the list of the link's packs, where a message in the corner
  // would lie over its buttons; beside a single pack's wizard, in a message.
  const [note, setNote] = useState('')
  const onList = !!listing
  const adopted = useRef(false)
  useEffect(() => {
    if (!open) { adopted.current = false; setNote('') }
    if (!open || !linkProfile || !questions.length || adopted.current || isReadOnlyDocument()) return
    adopted.current = true
    const { pushNotification } = useDiagramStore.getState()
    adoptProfile(linkProfile, questions).then(
      (kept) => {
        if (!kept) return
        const said = "The Hub's answers about the project are kept with this model as its project profile."
        if (onList) setNote(said)
        else pushNotification(said, 'info')
      },
      (error: unknown) => pushNotification(`The project profile could not be saved: ${(error as Error).message}`, 'error'),
    )
  }, [open, linkProfile, questions, onList])

  const activeMetamodelId = useDiagramStore((s) => s.metamodel?.id)
  const metamodel       = useDiagramStore((s) => s.metamodel)
  const selectedNodeId  = useDiagramStore((s) => s.selectedNodeId)
  // The elements of the model the import goes into (Designer's), not of a
  // milestone Viewer or Presenter shows.
  const c4Nodes         = useDiagramStore((s) => designerEditModel(s).nodes)

  // Opened in Viewer, Presenter or the Inspector, the imports are Designer's
  // edits (editAsDesigner) and list nothing in the view Designer has open,
  // which the user did not choose for them: each pack is in its own view.
  const offeredInDesigner = useRef(true)
  // Opened from the Inspector, which shows no view: the pack goes into a
  // view of its own, and the view under the Inspector stays as it was.
  const fromInspector = useRef(false)
  useEffect(() => {
    if (!open) return
    fromInspector.current = useInspectorNav.getState().open
    offeredInDesigner.current = editsModel(useDiagramStore.getState()) && !fromInspector.current
  }, [open])

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, open && !listing)

  // Clicking "Add to Model": fetch the pack's file and open its wizard.
  const handleImportClick = useCallback(
    async (summary: HubConceptSummary) => {
      setFetchingIds((prev) => new Set(prev).add(summary.id))
      let concept: HubConcept
      try {
        concept = await loadConcept(summary.id)
      } catch (err) {
        useDiagramStore.getState().pushNotification(
          `Failed to load "${summary.name}": ${err instanceof Error ? err.message : 'network error'}`,
          'error',
        )
        return
      } finally {
        setFetchingIds((prev) => { const next = new Set(prev); next.delete(summary.id); return next })
      }
      if (isConcernPack(concept)) setConcernConcept(concept)
    },
    [loadConcept],
  )

  // Beside the wizard of the link's one pack, too, in a message.
  const saidGone = useRef(false)
  useEffect(() => {
    if (!open) { saidGone.current = false; return }
    if (!goneNote || linked.length !== 1 || saidGone.current) return
    saidGone.current = true
    useDiagramStore.getState().pushNotification(goneNote, 'info')
  }, [open, goneNote, linked])

  // Opened for one concern pack (a Hub link, or the Inspector's concern
  // finding with its element): straight to its wizard once the catalogue is in.
  const autoOpened = useRef(false)
  useEffect(() => { if (!open) autoOpened.current = false }, [open])
  useEffect(() => {
    if (!open || linked.length !== 1 || autoOpened.current) return
    autoOpened.current = true
    void handleImportClick(linked[0])
  }, [open, linked, handleImportClick])

  const c4Relations = useDiagramStore((s) => designerEditModel(s).relations)
  const places = useMemo(
    () => (concernConcept ? placesFor(concernConcept, c4Nodes, c4Relations, metamodel, selectedNodeId) : null),
    [concernConcept, c4Nodes, c4Relations, metamodel, selectedNodeId],
  )

  // From Viewer or Presenter Studio stays in Designer: on the pack's view,
  // the one that lists it.
  const showView = (id: string | undefined): void => {
    const s = useDiagramStore.getState()
    if (!fromInspector.current && s.appMode === 'designer' && id && s.views[id]) s.setActiveView(id)
  }

  /** A model that is only read (from GitHub) takes nothing: the packs were
   *  drawn, said to be in the model, and gone after a reload. */
  const refusedReadOnly = (): boolean => {
    if (!isReadOnlyDocument()) return false
    useDiagramStore.getState().pushNotification(READ_ONLY_NOTICE, 'error')
    return true
  }

  const addSeveral = (packs: PackToAdd[]): void => {
    if (refusedReadOnly()) return
    const { pushNotification } = useDiagramStore.getState()
    try {
      const inserts = editAsDesigner(() => importConcernPacksIntoDiagram(packs))
      if (!inserts) return
      showView(inserts[0]?.views[0]?.id)
      // In a milestone their views wait for it to reach the model.
      const { activeSnapshotId, liveBackup, views } = useDiagramStore.getState()
      const waits = !!activeSnapshotId && !!liveBackup && !views[inserts[0]?.views[0]?.id]
      if (waits) pushNotification(`${packs.length === 1 ? `${packs[0].concept.name} is` : `${packs.length} packs are`} in this milestone. ${packs.length === 1 ? 'Its view comes' : 'Their views come'} into the folder Concerns when you propagate the milestone to the model.`, 'info')
      else pushNotification(packs.length === 1
        ? `${packs[0].concept.name} is in the model, with its view in the folder Concerns.`
        : `${packs.length} packs are in the model, each with its view in the folder Concerns.`, 'info')
      onClose()
    } catch (error) {
      pushNotification((error as Error).message, 'error')
    }
  }

  if (!open) return null

  if (listing) {
    return createPortal(
      <div className="nw-backdrop hi-backdrop">
        <HubPackList
          packs={listing}
          profile={profile ?? linkProfile}
          note={[note, goneNote].filter(Boolean).join(' ')}
          nodes={c4Nodes}
          relations={c4Relations}
          metamodel={metamodel}
          selectedNodeId={selectedNodeId}
          onAdd={addSeveral}
          onClose={() => { if (adding) setAdding(null); else onClose() }}
        />
      </div>,
      document.body,
    )
  }

  const group = CONCERN_GROUPS.find((g) => g.id === activeCategory)
  const preselected = asked
  const on = concepts.filter((c) => !isConcernPack(c) || packIsOn(c, profile))
  const made = (c: HubConceptSummary) => (isConcernPack(c) ? decisionMade(c, c4Nodes) : undefined)
  const toAdd = on.filter((c) => !made(c))
  const sections = asksProfile && profile
    ? [
        { id: 'on', title: 'On for this project', packs: on },
        { id: 'off', title: 'Off for this project', packs: concepts.filter((c) => !on.includes(c)) },
      ].filter((s) => s.packs.length)
    : [{ id: 'all', title: '', packs: concepts }]

  return createPortal(
    <div
      className="nw-backdrop hi-backdrop"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        const start = e.currentTarget
        const onUp = (ev: MouseEvent): void => {
          window.removeEventListener('mouseup', onUp, true)
          if (ev.target === start) onClose()
        }
        window.addEventListener('mouseup', onUp, true)
      }}
    >
      <div
        className="nw hi"
        ref={dialogRef}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Import from Hub"
      >
        <aside className="nw-side">
          <div className="nw-type">
            <span className="nw-type-icon" style={{ background: NODE_COLORS.adr, width: 36, height: 36 }} aria-hidden="true">
              <svg viewBox="0 0 16 16" width={18} height={18} fill={NODE_FG.adr}><path d={TYPE_ICON_PATHS.adr} /></svg>
            </span>
            <div className="nw-type-text">
              <div className="nw-type-label">Import from Hub</div>
              <div className="nw-title">Concern packs</div>
            </div>
          </div>

          <div className="hi-groups" role="group" aria-label="Concern groups">
            <button type="button" className="hi-group" aria-pressed={activeCategory === null} onClick={() => setCategory(null)}>
              <span className="hi-dot all" aria-hidden="true" />
              <span className="hi-group-label">All</span>
              <span className="hi-group-count">{groupCounts.all}</span>
            </button>
            {CONCERN_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="hi-group"
                aria-pressed={activeCategory === g.id}
                title={g.description}
                onClick={() => setCategory(activeCategory === g.id ? null : g.id)}
              >
                <span className="hi-dot" style={{ background: categoryTheme(g.id).color }} aria-hidden="true" />
                <span className="hi-group-label">{g.label}</span>
                <span className="hi-group-count">{groupCounts[g.id] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="nw-keys" aria-hidden="true">
            <span><kbd>Esc</kbd> close</span>
          </div>
        </aside>

        <section className="nw-main">
          <header className="nw-head">
            <div className="nw-eyebrow">
              {preselected
                ? 'From the Hub link'
                : `${concepts.length} concern pack${concepts.length === 1 ? '' : 's'}`}<HubName />
            </div>
            <h2 className="nw-heading">{group ? group.label : 'All concern packs'}</h2>
            <p className="nw-help">
              {group ? group.description : 'Each pack is one best practice: a decision, and a fitness function for each of its rules.'}
            </p>
            <button type="button" className="nw-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <div className="nw-search hi-search">
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
              <input
                className="nw-input"
                type="text"
                placeholder="Search concern packs…"
                value={searchQuery}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </header>

          <div className="nw-body hi-body">
            {goneNote && <p className="hi-pick-note" role="status">{goneNote}{linked.length ? '' : ' These are the packs it has.'}</p>}
            {asksProfile && <ProjectProfile questions={questions} profile={profile} onSave={saveProfile} />}
            {loading && !allConcepts.length && !error && <div className="nw-empty">Loading the Hub…</div>}
            <HubStatus />
            {!loading && !error && concepts.length === 0 && (
              <div className="nw-empty">No concern pack matches{searchQuery.trim() ? ` “${searchQuery.trim()}”` : ''}{group ? ` in ${group.label}` : ''}.</div>
            )}

            {concepts.length > 0 && sections.map((s) => (
                <section key={s.id} className="hi-section" aria-label={s.title || undefined}>
                  {s.title && (
                    <div className="hi-section-head">
                      <h3>{s.title} <span>{s.packs.length}</span></h3>
                      {s.id === 'on' && toAdd.length > 1 && (
                        <button type="button" className="nw-btn hi-add" onClick={() => setAdding(toAdd)}>Add all {toAdd.length}…</button>
                      )}
                    </div>
                  )}
                  <ul className="hi-list">{s.packs.map((c) => (
                    <HubPackRow
                      key={c.id}
                      pack={c}
                      profile={asksProfile ? profile : undefined}
                      metamodelId={activeMetamodelId}
                      made={made(c)}
                      fetching={fetchingIds.has(c.id)}
                      onAdd={() => void handleImportClick(c)}
                    />
                  ))}</ul>
                </section>
            ))}
          </div>
        </section>

        {/* ── Concern pack: a wizard over the dialog ───────────────────── */}
        {concernConcept && places && (
          <ConcernWizard
            concept={concernConcept}
            suggestions={places.suggestions}
            others={places.others}
            nodes={c4Nodes}
            profile={profile ?? linkProfile}
            problem={metamodelProblem(concernConcept, metamodel)}
            onCancel={() => {
              // Opened from the Inspector for this pack: back there, not to a list of one.
              if (bindTo) onClose()
              else setConcernConcept(null)
            }}
            onImport={(answers, elementIds) => {
              if (refusedReadOnly()) return
              // Viewer, Presenter and the Inspector show a model that is
              // never saved: the import is Designer's edit. From the
              // Inspector, which opened it, the user stays to see the
              // concern settled.
              const intoOpenView = offeredInDesigner.current
              try {
                const imported = editAsDesigner(() => importConcernPackIntoDiagram(concernConcept, answers, elementIds, intoOpenView))
                if (!imported) return
                if (!intoOpenView) showView(imported.insert.views[0]?.id)
              } catch (error) {
                useDiagramStore.getState().pushNotification((error as Error).message, 'error')
                return
              }
              setConcernConcept(null)
              onClose()
            }}
          />
        )}

      </div>
    </div>,
    document.body,
  )
}
