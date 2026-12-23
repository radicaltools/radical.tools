// ─── Radical Hub — embedded viewer ───────────────────────────────────────────
//
// The catalogue of architecture concepts (hub/v2/index.json + one .radical file
// per concept) rendered by the real
// studio: pick a concept on the left, explore it on the right with the same
// Canvas / Wiki / Table views and the same node components the editor uses.
// The store runs under the 'viewer' runtime profile (see runtime.ts): nothing
// is persisted, and the app mode is pinned to the read-only explore sandbox.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from 'reactflow'
import type { HubConceptSummary } from '@radical/common/hubFormat'
import { formatProfile, fullScopeAnswers, parseProfile, ruleInWords, whyOn, type ScopeAnswers } from '@radical/common/concernScope'
import { PROFILE } from '@radical/hub-catalogue/profile'
import { conceptMatches } from '@radical/common/hubFormat'
import { goneFromHub, linkedPacks, packIsOn } from '@radical/common/concerns'
import {
  Canvas,
  HUB_GROUPS,
  hubGroupOf,
  NotificationHost,
  RightPanel,
  TableView,
  WikiView,
  buildConnectionCounts,
  categoryTheme,
  toggleInSet,
  useDiagramStore,
  useHubStore,
  type HubSortKey,
} from '@radical/ui/viewer'
import {
  answeredConcept,
  conceptToDiagramData,
  defaultAnswers,
  defaultViewKind,
  packQuestions,
  kindForViewId,
  isSyntheticViewId,
  viewIdForKind,
  viewKindsOf,
  type HubViewKind,
} from './conceptToDiagram'
import { parseHubHash, formatHubHash, studioImportUrl } from './hubRoute'
import { HubLanding } from './HubLanding'
import { AnswersPanel } from './AnswersPanel'
import { PackPage } from './PackPage'
import { profileLine } from './HubProfile'
import { SiteNav } from './SiteNav'

const STUDIO_URL = import.meta.env.DEV ? '/' : 'https://studio.radical.tools'
const LS_THEME = 'radical-theme'
const TOP_TAGS_SHOWN = 16
const SORT_LABELS: Record<HubSortKey, string> = { name: 'Name', category: 'Category', connections: 'Connections' }
const VIEW_LABELS: Record<HubViewKind, string> = { read: 'Read', canvas: 'Canvas', wiki: 'Wiki', table: 'Table' }
/** The section of the packs the project profile leaves off. */
const OFF_GROUP = 'off'

// ─── Icons ───────────────────────────────────────────────────────────────────

const TypeIcon = ({ path, size = 14, color }: { path: string; size?: number; color?: string }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill={color ?? 'currentColor'} aria-hidden="true">
    <path d={path} />
  </svg>
)

const IconPlus = () => (
  <svg viewBox="0 0 16 16" fill="currentColor"><path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z" /></svg>
)

const IconCheck = () => (
  <svg viewBox="0 0 16 16" fill="currentColor"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.75.75 0 0 1 1.06-1.06L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z" /></svg>
)

const IconStudio = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 3H3.5A1.5 1.5 0 0 0 2 4.5v8A1.5 1.5 0 0 0 3.5 14h8a1.5 1.5 0 0 0 1.5-1.5V10" />
    <path d="M9 2h5v5M14 2 7.5 8.5" />
  </svg>
)

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Comma-separated URL segment ↔ filter Set. */
function csvToSet(csv: string | undefined): Set<string> {
  return new Set(csv ? csv.split(',').map((s) => s.trim()).filter(Boolean) : [])
}
function setToCsv(set: Set<string>): string | undefined {
  return set.size ? [...set].join(',') : undefined
}

/** Fit once React Flow has measured the nodes, and again after the live
 *  layout's initial settle so the whole diagram ends up in view. */
function scheduleFit(fit: () => void): () => void {
  const timers = [80, 600].map((ms) => setTimeout(fit, ms))
  return () => timers.forEach(clearTimeout)
}

function metaBadges(concept: HubConceptSummary): Array<{ label: string; value: string }> {
  const node = concept.preview
  const out: Array<{ label: string; value: string }> = []
  const push = (label: string, v: unknown) => { if (v !== undefined && v !== null && v !== '') out.push({ label, value: String(v) }) }
  switch (concept.category) {
    case 'requirement':
      push('EARS', node.ears_type); break
    case 'fitness-function':
      push('Characteristic', node.characteristic); break
    case 'adr':
      push('Status', node.status); break
    case 'pattern':
    case 'blueprint':
      push('Elements', concept.nodeCount); push('Relations', concept.relationCount); break
  }
  return out
}

// ─── Catalogue ───────────────────────────────────────────────────────────────

function ConceptCard({
  concept, active, selected, connections, showGroup, profile, onOpen, onToggleSelect, onTag,
}: {
  concept: HubConceptSummary
  active: boolean
  selected: boolean
  connections: number
  /** Say its group: no heading over it does. */
  showGroup: boolean
  /** The project profile the list goes by, if any. */
  profile: ScopeAnswers | undefined
  onOpen: () => void
  onToggleSelect: () => void
  onTag: (tag: string) => void
}) {
  const theme = categoryTheme(hubGroupOf(concept))
  const badges = metaBadges(concept)
  const scope = concept.concern?.scope
  const onBecause = profile ? whyOn(scope, profile) : ''
  return (
    // The whole card opens the concept for the mouse; the keyboard and
    // assistive technology reach it by its title, a real link (one tab stop).
    <article
      className={`hub-card${active ? ' active' : ''}${selected ? ' selected' : ''}`}
      style={{ ['--cat-color' as string]: theme.color }}
      onClick={onOpen}
    >
      <div className="hub-card-head">
        <span className="hub-card-icon"><TypeIcon path={theme.iconPath} size={14} color={theme.fg} /></span>
        <a
          className="hub-card-name"
          href={formatHubHash({ browse: true, concept: concept.id, profile })}
          onClick={(e) => {
            e.stopPropagation()
            // A new tab or window gets the link itself; here the filters stay.
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
            e.preventDefault()
            onOpen()
          }}
        >
          {concept.name}
        </a>
        <button
          type="button"
          className={`hub-card-select${selected ? ' on' : ''}`}
          title={selected ? 'Remove from selection' : 'Select for import into Studio'}
          onClick={(e) => { e.stopPropagation(); onToggleSelect() }}
        >
          {selected ? <IconCheck /> : <IconPlus />}
        </button>
      </div>
      <p className="hub-card-desc">{concept.description}</p>
      {scope && (onBecause
        ? <p className="hub-card-when"><span>{scope.when ? 'On because' : 'On for'}</span> {onBecause}</p>
        : <p className="hub-card-when"><span>{scope.when ? 'On when' : 'On for'}</span> {ruleInWords(scope)}</p>)}
      {(badges.length > 0 || showGroup || connections > 0 || (concept.templateParams?.length && !concept.concern)) ? (
        <div className="hub-card-meta">
          {(showGroup || !concept.concern) && <span className="hub-badge hub-badge-cat">{theme.label}</span>}
          {badges.map((b) => (
            <span className="hub-badge" key={b.label}><span className="hub-badge-k">{b.label}</span>{b.value}</span>
          ))}
          {connections > 0 && (
            <span className="hub-badge" title={`${connections} related pack${connections === 1 ? '' : 's'}`}>
              🔗 {connections}
            </span>
          )}
          {concept.templateParams?.length && !concept.concern ? (
            <span className="hub-badge" title={concept.templateParams.map((p) => p.key).join(', ')}>
              <span className="hub-badge-k">params</span>{concept.templateParams.length}
            </span>
          ) : null}
        </div>
      ) : null}
      {concept.tags.length > 0 && (
        <div className="hub-card-tags">
          {concept.tags.map((t) => (
            <button type="button" className="hub-tag" key={t} onClick={(e) => { e.stopPropagation(); onTag(t) }}>{t}</button>
          ))}
        </div>
      )}
    </article>
  )
}

/** One filter facet (Tags, Status, …): a "clear" toggle and a row of
 *  toggleable value chips with counts. Shared so the facets can't drift
 *  visually/behaviourally from each other as more of them are added. */
function FacetGroup({ label, items, active, onToggle, onClear, extra }: {
  label: string
  items: Array<{ value: string; count: number }>
  active: Set<string>
  onToggle: (value: string) => void
  onClear: () => void
  extra?: React.ReactNode
}) {
  return (
    <div className="hub-facet">
      <div className="hub-facet-head">
        <span>{label}</span>
        {active.size > 0 && (
          <button type="button" className="hub-link" onClick={onClear}>clear ({active.size})</button>
        )}
      </div>
      <div className="hub-facet-chips">
        {items.map(({ value, count }) => (
          <button
            type="button"
            key={value}
            className={`hub-tag${active.has(value) ? ' on' : ''}`}
            onClick={() => onToggle(value)}
          >
            {value} <span className="hub-tag-count">{count}</span>
          </button>
        ))}
        {extra}
      </div>
    </div>
  )
}

// ─── App ─────────────────────────────────────────────────────────────────────

function HubAppInner(): React.ReactElement {
  const concepts = useHubStore((s) => s.concepts)
  const loaded = useHubStore((s) => s.loaded)
  const loading = useHubStore((s) => s.loading)
  const error = useHubStore((s) => s.error)
  const fetchConcepts = useHubStore((s) => s.fetchConcepts)
  const loadConcept = useHubStore((s) => s.loadConcept)
  const activeCategory = useHubStore((s) => s.activeCategory)
  const activeTags = useHubStore((s) => s.activeTags)
  const activeStatuses = useHubStore((s) => s.activeStatuses)
  const sortBy = useHubStore((s) => s.sortBy)
  const searchQuery = useHubStore((s) => s.searchQuery)
  const setCategory = useHubStore((s) => s.setCategory)
  const toggleTag = useHubStore((s) => s.toggleTag)
  const setTags = useHubStore((s) => s.setTags)
  const toggleStatus = useHubStore((s) => s.toggleStatus)
  const setStatuses = useHubStore((s) => s.setStatuses)
  const setSortBy = useHubStore((s) => s.setSortBy)
  const setSearch = useHubStore((s) => s.setSearch)
  const filtered = useHubStore((s) => s.filteredConcepts)
  const allTags = useHubStore((s) => s.allTags)
  const allStatuses = useHubStore((s) => s.allStatuses)

  const activeViewId = useDiagramStore((s) => s.activeViewId)
  const loadDiagram = useDiagramStore((s) => s.loadDiagram)
  const setActiveView = useDiagramStore((s) => s.setActiveView)
  const fitAll = useDiagramStore((s) => s.fitAll)

  const [conceptId, setConceptId] = useState<string | undefined>(() => parseHubHash(window.location.hash).concept)
  // Landing page vs catalogue. Any concept / filter implies the catalogue.
  const [browsing, setBrowsing] = useState<boolean>(() => !!parseHubHash(window.location.hash).browse)
  // The answers to the project profile's questions, kept in the page's link
  // alone; undefined while nobody answered them.
  const [linkProfile, setLinkProfile] = useState<ScopeAnswers | undefined>(() => parseHubHash(window.location.hash).profile)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem(LS_THEME) as 'dark' | 'light') || 'dark')
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const [tagsExpanded, setTagsExpanded] = useState(false)
  // Pending view kind (and named view) from a deep link, applied once the concept is loaded.
  const pendingView = useRef<HubViewKind | undefined>(parseHubHash(window.location.hash).view)
  const pendingNamedView = useRef<string | undefined>(parseHubHash(window.location.hash).namedView)
  const views = useDiagramStore((s) => s.views)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(LS_THEME, theme)
  }, [theme])

  useEffect(() => { void fetchConcepts() }, [fetchConcepts])

  // Initial filters from the URL.
  useEffect(() => {
    const r = parseHubHash(window.location.hash)
    if (r.category) setCategory(r.category)
    if (r.tag) setTags(csvToSet(r.tag))
    if (r.status) setStatuses(csvToSet(r.status))
    if (r.sort) setSortBy(r.sort)
  }, [setCategory, setTags, setStatuses, setSortBy])

  // The catalogue's questions; until it is here those it was built from, so
  // that the first page has them from the start.
  const profileQuestions = useMemo(() => concepts.find((c) => c.concern?.scope)?.concern?.scope?.questions ?? PROFILE, [concepts])
  // An answer the questions do not have (an old link) is the default's. The
  // same answers are the same object: the address read again (Back, Forward)
  // opened the pack anew, on its page and with its answers gone.
  const profileKey = linkProfile ? formatProfile(fullScopeAnswers(profileQuestions, linkProfile)) : ''
  const profile = useMemo(() => parseProfile(profileKey), [profileKey])
  const profileOr = useMemo(() => profile ?? fullScopeAnswers(profileQuestions, undefined), [profile, profileQuestions])
  const packsOn = useMemo(() => concepts.filter((c) => c.concern && packIsOn({ concern: c.concern }, profileOr)).sort((a, b) => a.name.localeCompare(b.name)), [concepts, profileOr])

  const summary = useMemo(() => concepts.find((c) => c.id === conceptId), [concepts, conceptId])
  // What the address named that the Hub no longer has, said over the catalogue.
  const [gone, setGone] = useState('')
  // Until the reader goes on (before the effect that says it, in one pass with it).
  useEffect(() => { if (summary || activeCategory || !browsing) setGone('') }, [summary, activeCategory, browsing])
  // An older pack's link opens the pack that took its place; one nothing
  // took the place of, or an older group, shows the catalogue.
  useEffect(() => {
    if (!concepts.length) return
    if (conceptId && !summary) {
      const linked = linkedPacks([conceptId], concepts)
      setConceptId(linked.found[0]?.id)
      if (linked.gone.length) { setGone(goneFromHub(linked.gone)); setBrowsing(true) }
    }
    if (activeCategory && !HUB_GROUPS.includes(activeCategory) && !concepts.some((c) => hubGroupOf(c) === activeCategory)) {
      setGone(goneFromHub([activeCategory.replace(/-/g, ' ')]))
      setCategory(null)
    }
  }, [concepts, conceptId, summary, activeCategory, setCategory])
  const concept = conceptId ? loaded[conceptId] : undefined
  const related = useMemo(
    () => (concept?.hubRefs ?? []).map((id) => concepts.find((c) => c.id === id)).filter((c): c is HubConceptSummary => !!c),
    [concept, concepts],
  )
  const [conceptError, setConceptError] = useState<string | null>(null)
  // A concern pack's answers (null: every variant at once), and what the
  // last answer changed, lit on the canvas for a moment.
  // Kept per pack, so a pack opens on its defaults from the first frame.
  const [picked, setPicked] = useState<{ conceptId: string; answers: Record<string, string> | null } | null>(null)
  const [lastChange, setLastChange] = useState<{ added: number; removed: number } | null>(null)
  const litTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const questions = useMemo(() => (concept ? packQuestions(concept) : []), [concept])
  // Its questions and what it rests on, beside the preview.
  const hasAside = questions.length > 0 || !!concept?.sources?.length
  const answers = useMemo(
    () => (!concept ? null : picked?.conceptId === concept.id ? picked.answers : questions.length ? defaultAnswers(concept, profile) : null),
    [concept, picked, questions, profile],
  )
  const setAnswers = useCallback((next: Record<string, string> | null) => {
    if (concept) setPicked({ conceptId: concept.id, answers: next })
  }, [concept])
  const shown = useMemo(() => (concept && answers ? answeredConcept(concept, answers).nodes.length : concept?.nodes.length ?? 0), [concept, answers])
  const viewKind = kindForViewId(activeViewId, views)
  // The concept's own named views for the current mode ("Containers" or a
  // screen flow on the canvas, "Governance" in the wiki, …); `null` = all
  // elements (the default canvas / the synthetic wiki and table views).
  const namedViews = useMemo(
    () => Object.values(views).filter((v) => !isSyntheticViewId(v.id) && kindForViewId(v.id, views) === viewKind),
    [views, viewKind],
  )
  const namedViewId = activeViewId && !isSyntheticViewId(activeViewId) ? activeViewId : null

  // Fetch the selected concept's .radical file once the index knows about it.
  useEffect(() => {
    setConceptError(null)
    if (!summary || concept) return
    let cancelled = false
    loadConcept(summary.id).catch((err: unknown) => {
      if (!cancelled) setConceptError(err instanceof Error ? err.message : 'Failed to load concept')
    })
    return () => { cancelled = true }
  }, [summary, concept, loadConcept])

  // Load the selected concept into the (sandboxed) diagram store.
  useEffect(() => {
    if (!concept) return
    const opening = packQuestions(concept).length ? defaultAnswers(concept, profile) : null
    setPicked({ conceptId: concept.id, answers: opening })
    setLastChange(null)
    loadDiagram(conceptToDiagramData(concept, { answers: opening }))
    const named = pendingNamedView.current
    const namedDef = named ? (concept.views ?? []).find((v) => v.id === named) : undefined
    const namedKind: HubViewKind | undefined = namedDef
      ? namedDef.kind === 'wiki' ? 'wiki' : namedDef.kind === 'table' ? 'table' : 'canvas'
      : undefined
    const kind = namedKind ?? pendingView.current ?? defaultViewKind(concept)
    pendingView.current = undefined
    pendingNamedView.current = undefined
    if (namedKind === 'canvas') loadDiagram(conceptToDiagramData(concept, { layoutFrom: named, answers: opening }))
    setActiveView(namedKind ? named! : viewIdForKind(kind))
    if (kind === 'canvas') return scheduleFit(fitAll)
  }, [concept, profile, loadDiagram, setActiveView, fitAll])

  // Keep the active card visible when the concept comes from a deep link.
  useEffect(() => {
    if (!conceptId) return
    const el = document.querySelector('.hub-card.active')
    el?.scrollIntoView({ block: 'nearest' })
  }, [conceptId, concepts])

  // Mirror state → URL. Landing ↔ catalogue transitions push a history entry
  // so the browser Back button returns to the landing page.
  // A pack opened over the landing page is a step from it too.
  const away = browsing || !!conceptId
  // (An id the catalogue does not have, or a file that failed to load, is not
  // on its way: the address falls back to the catalogue's.)
  const onItsWay = !!conceptId && !concept && !conceptError && (concepts.length === 0 || !!summary)
  const prevAway = useRef(away)
  // The page has a step in the history for the pack opened over the landing
  // page: closing it goes back that step, or Back would open the pack again.
  const steppedOver = useRef(false)
  useEffect(() => {
    // A concept asked for by the address is still loading: the address is
    // ahead of the state, not behind it. Written back now it would lose the
    // concept (a link followed inside the Hub fires two events; the second
    // read the address this effect had rewritten to the catalogue's).
    if (onItsWay) return
    const hash = formatHubHash({
      browse: browsing,
      concept: concept?.id,
      view: concept ? viewKind : undefined,
      namedView: concept && namedViewId ? namedViewId : undefined,
      category: activeCategory ?? undefined,
      tag: setToCsv(activeTags),
      status: setToCsv(activeStatuses),
      sort: sortBy !== 'name' ? sortBy : undefined,
      profile,
    })
    const changed = prevAway.current !== away
    prevAway.current = away
    if (window.location.hash === hash) return
    const url = hash || window.location.pathname
    if (changed) steppedOver.current = !!conceptId && !browsing
    if (changed) history.pushState(null, '', url)
    else history.replaceState(null, '', url)
  }, [away, browsing, conceptId, concept, onItsWay, viewKind, namedViewId, activeCategory, activeTags, activeStatuses, sortBy, profile])

  // URL → state (back/forward, pasted links).
  useEffect(() => {
    const onHash = () => {
      const r = parseHubHash(window.location.hash)
      steppedOver.current = false
      setBrowsing(!!r.browse)
      if (r.concept !== conceptId) { pendingView.current = r.view; pendingNamedView.current = r.namedView; setConceptId(r.concept) }
      else if (r.view && (r.view !== viewKind || (r.namedView ?? null) !== namedViewId)) switchNamedViewRef.current(r.view, r.namedView ?? null)
      setCategory(r.category ?? null)
      setTags(csvToSet(r.tag))
      setStatuses(csvToSet(r.status))
      setSortBy(r.sort ?? 'name')
      setLinkProfile(r.profile)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [conceptId, viewKind, namedViewId, setActiveView, setCategory, setTags, setStatuses, setSortBy])

  // Reload the concept laid out for the chosen view (null = the full model
  // in its default layout) — see conceptToDiagramData's `layoutFrom`.
  const switchCanvasView = useCallback((viewId: string | null) => {
    if (!concept) return
    loadDiagram(conceptToDiagramData(concept, { layoutFrom: viewId, answers }))
    setActiveView(viewId)
    scheduleFit(fitAll)
  }, [concept, answers, loadDiagram, setActiveView, fitAll])

  // Show the pack as other answers make it, in the same view, and light up
  // what they added (the canvas marks it NEW, as a milestone's changes).
  const applyAnswers = useCallback((next: Record<string, string> | null) => {
    if (!concept) return
    const quiet = answers === null
    const before = new Set(Object.keys(useDiagramStore.getState().c4Nodes))
    const viewId = useDiagramStore.getState().activeViewId
    const layoutFrom = viewId && !isSyntheticViewId(viewId) && kindForViewId(viewId, useDiagramStore.getState().views) === 'canvas' ? viewId : null
    setAnswers(next)
    loadDiagram(conceptToDiagramData(concept, { layoutFrom, answers: next, lookingAt: useDiagramStore.getState().views }))
    setActiveView(viewId)
    const after = Object.keys(useDiagramStore.getState().c4Nodes)
    const added = after.filter((id) => !before.has(id))
    // Out of every variant at once nothing was added: no answer changed.
    if (quiet) return
    setLastChange({ added: added.length, removed: [...before].filter((id) => !after.includes(id)).length })
    clearTimeout(litTimer.current)
    useDiagramStore.setState({ showDiff: added.length > 0, diffHighlight: Object.fromEntries(added.map((id) => [id, 'new' as const])) })
    litTimer.current = setTimeout(() => {
      useDiagramStore.setState({ showDiff: false, diffHighlight: {} })
      setLastChange(null)
    }, 4000)
  }, [concept, answers, setAnswers, loadDiagram, setActiveView])
  useEffect(() => () => clearTimeout(litTimer.current), [])
  // The page reads one decision: every variant at once is the canvas's, the
  // wiki's and the table's.
  useEffect(() => {
    if (concept && viewKind === 'read' && answers === null && questions.length) applyAnswers(defaultAnswers(concept, profile))
  }, [concept, viewKind, answers, questions, profile, applyAnswers])
  // Any mode + optional named view; canvas goes through the reload above.
  const switchNamedView = useCallback((kind: HubViewKind, viewId: string | null) => {
    if (kind === 'canvas') return switchCanvasView(viewId)
    setActiveView(viewId ?? viewIdForKind(kind))
  }, [setActiveView, switchCanvasView])
  const switchNamedViewRef = useRef(switchNamedView)
  switchNamedViewRef.current = switchNamedView

  const switchView = useCallback((kind: HubViewKind) => switchNamedView(kind, null), [switchNamedView])

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => toggleInSet(prev, id))
  }, [])

  const openInStudio = useCallback((ids: string[], answersOf?: ScopeAnswers) => {
    if (ids.length === 0) return
    window.open(studioImportUrl(STUDIO_URL, ids, answersOf), '_blank', 'noopener')
  }, [])
  const addProfilePacks = useCallback(() => openInStudio(packsOn.map((c) => c.id), profileOr), [openInStudio, packsOn, profileOr])

  const toggleGroup = useCallback((cat: string) => {
    setCollapsedGroups((prev) => toggleInSet(prev, cat))
  }, [])

  const openConcept = useCallback((id: string) => {
    pendingView.current = undefined
    setConceptId(id)
  }, [])

  const closeConcept = useCallback(() => {
    pendingView.current = undefined
    if (steppedOver.current) { history.back(); return }
    setConceptId(undefined)
  }, [])

  // The preview is modal: what is under it, the catalogue or the landing page, is inert (out of the tab
  // order and out of reach of assistive technology), focus moves into the
  // preview when it opens and back to what opened it when it closes.
  const underRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const previewOpen = !!conceptId
  useEffect(() => {
    const under = underRef.current
    if (!previewOpen || !under) return
    const opener = document.activeElement instanceof HTMLElement && under.contains(document.activeElement) ? document.activeElement : null
    under.setAttribute('inert', '')
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      under.removeAttribute('inert')
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [previewOpen, browsing])

  // Esc closes the concept preview popup.
  useEffect(() => {
    if (!conceptId) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeConcept() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [conceptId, closeConcept])

  // Backdrop click-to-close: a mousedown on the backdrop arms a one-shot
  // mouseup listener (so a drag that ends outside the backdrop doesn't close
  // it). If the popup unmounts first (e.g. Esc, while the button is still
  // down), this tears the listener down instead of leaving it armed.
  const backdropCleanup = useRef<(() => void) | null>(null)
  useEffect(() => () => backdropCleanup.current?.(), [])
  const onBackdropMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const start = e.currentTarget
    const onUp = (ev: MouseEvent): void => {
      window.removeEventListener('mouseup', onUp, true)
      backdropCleanup.current = null
      if (ev.target === start) closeConcept()
    }
    window.addEventListener('mouseup', onUp, true)
    backdropCleanup.current = () => window.removeEventListener('mouseup', onUp, true)
  }, [closeConcept])

  const goHomeKeeping = useCallback(() => {
    setConceptId(undefined)
    setCategory(null)
    setTags(new Set())
    setStatuses(new Set())
    setSortBy('name')
    setSearch('')
    setBrowsing(false)
  }, [setCategory, setTags, setStatuses, setSortBy, setSearch])
  const goHome = useCallback(() => { setLinkProfile(undefined); goHomeKeeping() }, [goHomeKeeping])

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of concepts) {
      const group = hubGroupOf(c)
      m.set(group, (m.get(group) ?? 0) + (conceptMatches(c, searchQuery) ? 1 : 0))
    }
    return m
  }, [concepts, searchQuery])

  // Everything below is derived from the filter/sort state, not from e.g.
  // theme or the concept popup being open/closed — memoized so those
  // unrelated re-renders don't re-filter, re-sort, re-tally tags/statuses
  // and rebuild the connections map for no reason.
  const list = useMemo(
    () => filtered(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filtered is the store's own function, always the same: listed is what it reads.
    [concepts, activeCategory, searchQuery, activeTags, activeStatuses, sortBy],
  )
  const tagList = useMemo(() => allTags(), [concepts]) // eslint-disable-line react-hooks/exhaustive-deps -- allTags is the store's own function, always the same: it reads the concepts.
  const statusList = useMemo(() => allStatuses(), [concepts]) // eslint-disable-line react-hooks/exhaustive-deps -- allStatuses is the store's own function, always the same: it reads the concepts.
  const connectionCounts = useMemo(() => buildConnectionCounts(concepts), [concepts])
  const groups = useMemo(() => {
    // Grouping by category only makes sense alongside a category-agnostic
    // sort — "Connections" sort promises a single top-to-bottom ranking, and
    // regrouping by category would hide that behind category order instead.
    // With a project profile, the packs it leaves off come last, apart.
    const on = profile ? list.filter((c) => !c.concern || packIsOn({ concern: c.concern }, profile)) : list
    const off = profile ? list.filter((c) => !on.includes(c)) : []
    const offGroup = off.length ? [{ category: OFF_GROUP, items: off }] : []
    if (activeCategory || sortBy === 'connections') {
      return [...(on.length ? [{ category: activeCategory ?? 'all', items: on }] : []), ...offGroup]
    }
    const byCat = new Map<string, HubConceptSummary[]>()
    for (const c of on) {
      const group = hubGroupOf(c)
      if (!byCat.has(group)) byCat.set(group, [])
      byCat.get(group)!.push(c)
    }
    // Known categories first in their canonical order, then anything else
    // the index happens to carry (so an unrecognised category still shows
    // up instead of silently vanishing from the list).
    const known = HUB_GROUPS.filter((cat) => byCat.has(cat))
    const other = [...byCat.keys()].filter((cat) => !HUB_GROUPS.includes(cat))
    return [...[...known, ...other].map((cat) => ({ category: cat, items: byCat.get(cat)! })), ...offGroup]
  }, [list, activeCategory, sortBy, profile])

  const conceptTheme = concept ? categoryTheme(hubGroupOf(concept)) : null
  // The open pack, over the catalogue or the landing page it was opened from.
  const preview = conceptId ? (
    <div className="hub-concept-overlay" onMouseDown={onBackdropMouseDown}>
      <div
        className={`hub-concept-panel${concept && hasAside ? ' has-answers' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={concept?.name ?? summary?.name ?? 'Pack preview'}
        ref={panelRef}
        tabIndex={-1}
      >
        {/* ── Viewer toolbar ────────────────────────────────────────────── */}
        <div className="toolbar hub-toolbar">
          {concept && conceptTheme ? (
            <>
              <span className="hub-toolbar-cat" style={{ background: conceptTheme.color, color: conceptTheme.fg }}>
                <TypeIcon path={conceptTheme.iconPath} size={12} color={conceptTheme.fg} /> {conceptTheme.label}
              </span>
              <span className="hub-toolbar-title" title={concept.name}>{concept.name}</span>
              <div className="toolbar-sep" />
              <div className="toolbar-mode-switch">
                {viewKindsOf(concept).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`toolbar-mode-btn${viewKind === k ? ' active' : ''}`}
                    onClick={() => switchView(k)}
                  >
                    {VIEW_LABELS[k]}
                  </button>
                ))}
              </div>
              {namedViews.length > 0 && (
                <select
                  className="hub-view-select"
                  value={namedViewId ?? ''}
                  onChange={(e) => switchNamedView(viewKind, e.target.value || null)}
                  title="Named views of this pack"
                >
                  <option value="">All elements</option>
                  {namedViews.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              )}
              <div style={{ flex: 1 }} />
              <button type="button" className="toolbar-btn active" onClick={() => openInStudio([concept.id], profile)} title="Open Radical Studio with this pack ready to import">
                <IconStudio /> Add to Studio
              </button>
            </>
          ) : (
            <>
              <span className="hub-toolbar-title muted">{summary ? summary.name : 'Loading…'}</span>
              <div style={{ flex: 1 }} />
            </>
          )}
          <button type="button" className="hub-concept-close" onClick={closeConcept} title="Close (Esc)" aria-label="Close">
            ✕
          </button>
        </div>

        {concept && hasAside && (
          <AnswersPanel
            concept={concept}
            answers={answers}
            shown={shown}
            lastChange={lastChange}
            onAnswer={(key, value) => applyAnswers({ ...(answers ?? defaultAnswers(concept, profile)), [key]: value })}
            onDefaults={() => applyAnswers(defaultAnswers(concept, profile))}
            onAll={viewKind === 'read' ? undefined : () => applyAnswers(null)}
          />
        )}

        {/* ── Viewer ────────────────────────────────────────────────────── */}
        {!concept ? (
          <div className="canvas-area hub-empty">
            <div className="hub-empty-inner">
              {conceptError ? (
                <p className="hub-list-err">⚠ {conceptError}</p>
              ) : summary ? (
                <p className="muted">Loading “{summary.name}”…</p>
              ) : null}
            </div>
          </div>
        ) : viewKind === 'read' ? (
          <PackPage concept={concept} answers={answers} profile={profile} />
        ) : viewKind === 'wiki' ? (
          <WikiView />
        ) : viewKind === 'table' ? (
          <TableView />
        ) : (
          <Canvas smartLayoutNote="Exploration only — nothing is saved." />
        )}

        {concept && related.length > 0 && (
          <div
            className={`hub-related${viewKind === 'wiki' ? ' hub-related-inset' : ''}`}
            role="navigation"
            aria-label="Related packs"
          >
            <span className="hub-related-label">Related</span>
            {related.map((r) => {
              const t = categoryTheme(hubGroupOf(r))
              return (
                <button
                  type="button"
                  key={r.id}
                  className="hub-related-chip"
                  style={{ ['--cat-color' as string]: t.color }}
                  title={`${t.label}: ${r.description}`}
                  onClick={() => openConcept(r.id)}
                >
                  <TypeIcon path={t.iconPath} size={11} /> {r.name}
                </button>
              )
            })}
          </div>
        )}

        <RightPanel readOnly />
      </div>
    </div>
  ) : null

  if (!browsing) {
    return (
      <>
        <HubLanding
          pageRef={underRef as React.RefObject<HTMLDivElement>}
          concepts={concepts}
          loading={loading}
          error={error}
          studioUrl={STUDIO_URL}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBrowse={() => setBrowsing(true)}
          onSearch={(q) => { setSearch(q); setBrowsing(true) }}
          onCategory={(cat) => { setCategory(cat); setBrowsing(true) }}
          questions={profileQuestions}
          profile={profile}
          on={packsOn}
          onProfile={setLinkProfile}
          onListProfile={() => { setLinkProfile(profileOr); setBrowsing(true) }}
          onAddProfile={addProfilePacks}
          onOpen={openConcept}
        />
        {preview && <div className="hub-over-landing">{preview}</div>}
        <NotificationHost />
      </>
    )
  }

  const visibleTags = tagsExpanded ? tagList : tagList.slice(0, TOP_TAGS_SHOWN)
  const anyConnected = [...connectionCounts.values()].some((n) => n > 0)
  const hasFacetFilters = activeTags.size > 0 || activeStatuses.size > 0

  return (
    <div className="hub-shell">
    <SiteNav studioUrl={STUDIO_URL} theme={theme} onToggleTheme={toggleTheme} onHub={goHome} />
    <div className="hub-layout">
      {/* ── Catalogue ────────────────────────────────────────────────────────────── */}
      <aside className="hub-catalog" ref={underRef}>
        {profile && (
          <section className="hub-list-profile" aria-label="Your project">
            <p><strong>{packsOn.length} of {concepts.length} packs are on for your project.</strong> {profileLine(profileQuestions, profile)}</p>
            <button type="button" className="hub-link" onClick={goHomeKeeping}>Change the answers</button>
            <button type="button" className="hub-link" onClick={() => setLinkProfile(undefined)}>Forget them</button>
            <button type="button" className="toolbar-btn active" onClick={addProfilePacks}><IconStudio /> Add all {packsOn.length} to Studio</button>
          </section>
        )}
        <div className="hub-search">
          <input
            type="search"
            placeholder="Search packs…"
            value={searchQuery}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="hub-filters">
          <button
            type="button"
            className={`hub-chip${activeCategory === null ? ' active' : ''}`}
            onClick={() => setCategory(null)}
          >
            All <span className="hub-chip-count">{[...counts.values()].reduce((a, b) => a + b, 0)}</span>
          </button>
          {HUB_GROUPS.map((cat) => {
            const t = categoryTheme(cat)
            const n = counts.get(cat)
            if (n === undefined) return null
            return (
              <button
                type="button"
                key={cat}
                className={`hub-chip${activeCategory === cat ? ' active' : ''}`}
                style={{ ['--chip-color' as string]: t.color }}
                onClick={() => setCategory(activeCategory === cat ? null : cat)}
              >
                <TypeIcon path={t.iconPath} size={12} /> {t.plural} <span className="hub-chip-count">{n}</span>
              </button>
            )
          })}
        </div>

        {tagList.length > 0 && (
          <FacetGroup
            label="Tags"
            items={visibleTags.map(({ tag, count }) => ({ value: tag, count }))}
            active={activeTags}
            onToggle={toggleTag}
            onClear={() => setTags(new Set())}
            extra={tagList.length > TOP_TAGS_SHOWN && (
              <button type="button" className="hub-link hub-facet-more" onClick={() => setTagsExpanded((v) => !v)}>
                {tagsExpanded ? 'show less' : `+${tagList.length - TOP_TAGS_SHOWN} more`}
              </button>
            )}
          />
        )}

        {statusList.length > 1 && (
          <FacetGroup
            label="Status"
            items={statusList.map(({ status, count }) => ({ value: status, count }))}
            active={activeStatuses}
            onToggle={toggleStatus}
            onClear={() => setStatuses(new Set())}
          />
        )}

        <div className="hub-list-toolbar">
          <span className="hub-list-count">
            {list.length === concepts.length ? `${list.length} ${list.length === 1 ? 'pack' : 'packs'}` : `${list.length} of ${concepts.length}`}
            {hasFacetFilters && (
              <button type="button" className="hub-link" onClick={() => { setTags(new Set()); setStatuses(new Set()) }}>reset</button>
            )}
          </span>
          <label className="hub-sort">
            Sort
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as HubSortKey)}>
              <option value="name">{SORT_LABELS.name}</option>
              <option value="category">{SORT_LABELS.category}</option>
              {anyConnected && <option value="connections">{SORT_LABELS.connections}</option>}
            </select>
          </label>
        </div>

        <div className="hub-list">
          {gone && <div className="hub-list-msg" role="status">{gone} These are the packs it has.</div>}
          {loading && <div className="hub-list-msg">Loading packs…</div>}
          {error && <div className="hub-list-msg hub-list-err">⚠ {error}</div>}
          {!loading && !error && list.length === 0 && <div className="hub-list-msg">No packs match your search and filters.</div>}
          {groups.map(({ category, items }) => (
            <section className="hub-group" key={category}>
              {(groups.length > 1 || category === OFF_GROUP) && (
                <button type="button" className="hub-group-head" onClick={() => toggleGroup(category)}>
                  {category !== OFF_GROUP && <TypeIcon path={categoryTheme(category).iconPath} size={12} />}
                  {category === OFF_GROUP ? 'Off for your project' : category === 'all' ? 'On for your project' : categoryTheme(category).plural}
                  <span className="hub-chip-count">{items.length}</span>
                  <span className={`hub-group-chevron${collapsedGroups.has(category) ? '' : ' open'}`}>▾</span>
                </button>
              )}
              {/* Collapse only applies when there's more than one section (the
                  toggle above is what set it) — with a single group there's no
                  header to re-expand it, so a stale collapsed id from a
                  previous "All" view must never hide the only group shown. */}
              {((groups.length === 1 && category !== OFF_GROUP) || !collapsedGroups.has(category)) && (
                <div className="hub-group-items">
                  {items.map((c) => (
                    <ConceptCard
                      key={c.id}
                      concept={c}
                      active={c.id === conceptId}
                      selected={selectedIds.has(c.id)}
                      connections={connectionCounts.get(c.id) ?? 0}
                      showGroup={category === OFF_GROUP || category === 'all'}
                      profile={profile}
                      onOpen={() => openConcept(c.id)}
                      onToggleSelect={() => toggleSelect(c.id)}
                      onTag={(t) => toggleTag(t)}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>

        {selectedIds.size > 0 && (
          <div className="hub-basket">
            <span>{selectedIds.size} selected</span>
            <button type="button" className="hub-link" onClick={() => setSelectedIds(new Set())}>clear</button>
            <button type="button" className="toolbar-btn active" onClick={() => openInStudio([...selectedIds], profile)}>
              <IconStudio /> Add to Studio
            </button>
          </div>
        )}
      </aside>

      {preview}
    </div>
    <NotificationHost />
    </div>
  )
}

export default function HubApp(): React.ReactElement {
  return (
    <ReactFlowProvider>
      <HubAppInner />
    </ReactFlowProvider>
  )
}
