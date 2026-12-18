import React, { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { otherModelViewShown, useDiagramStore } from '../store/diagramStore'
import { openCard, useShowRequest } from '../store/showInView'
import type { C4Node, C4ElementType } from '@radical/common/c4'
import { NODE_COLORS, NODE_FG, TYPE_LABELS, nodeTypeSize } from '@radical/common/c4'
import { addChoices, linkCandidates, pipelineActive, pipelineOf, structureRows, viewShownNodes, type AddChoice, type ChainRow, type PipelineContext } from '@radical/common/viewPipeline'
import { typeNoun } from '@radical/common/metamodel'
import { AddPicker, type PickerWay } from './AddPicker'
import { nodeSummary, nodeSummaryDetail } from '@radical/common/nodeSummary'
import { MarkdownText } from './MarkdownText'
import { WikiMenu } from './WikiMenu'
import { editingControl } from './editingControl'
import { originModel, originOf } from '@radical/common/model'
import { legibleFill } from './contrast'

/** A type's chip: its colour, deepened or lightened as far as its text needs. */
const chipColors = (fill: string, fg: string): React.CSSProperties => ({ background: legibleFill(fill, fg), color: fg })

// ─── Table view ──────────────────────────────────────────────────────────────
// Shows what the view's steps give (viewPipeline.ts, set in the Nodes panel)
// as a tree: the chain's levels — needs, the requirements under each, the
// scenarios under those — or, without a chain, the elements' containment.
// Each row is an element: its name, edited in place, with a guide line per
// level and its type beside it (a row with rows under it folds them away),
// and its summary: one line of inline Markdown its type's template makes of the data it has
// (nodeSummary.ts, set per type in the metamodel). Its fields are edited in the properties panel or its wizard, which the
// buttons at the end of the row open. It has no palette: elements are added
// where they will show, by a + row after the rows under each element (on
// the chain's next level, linked the way that level hangs under it) and one
// at the end of the table for the top level. A long table draws only the
// lines around what is scrolled into sight (useTableWindow).

interface EditCell {
  rowId: string
  draft: string
  /** What the cell held when it was opened. */
  initial: string
}

/** From this many lines on, the table draws only those near the scrolled
 *  part: a register of 750 requirements took a quarter of a second to open. */
const VIRTUAL_FROM = 200
/** Lines drawn beyond the visible part, in pixels, each way. */
const OVERSCAN_PX = 600

/** The lines of a long table to draw: those within the scrolled part of
 *  `wrap` and OVERSCAN_PX around it, and the height of the lines before and
 *  after them. Each line is as high as the drawn lines of its kind measure
 *  (a row is one line of text). `reveal` scrolls a line into sight. */
function useTableWindow(kinds: ReadonlyArray<'row' | 'add'>, wrap: React.RefObject<HTMLDivElement>, body: React.RefObject<HTMLTableSectionElement>) {
  const on = kinds.length >= VIRTUAL_FROM
  const [scroll, setScroll] = useState({ top: 0, height: 900 })
  const [heights, setHeights] = useState({ row: 33, add: 26 })

  useEffect(() => {
    const el = wrap.current
    if (!on || !el) return
    let frame = 0
    const read = () => { frame = 0; setScroll({ top: el.scrollTop, height: el.clientHeight }) }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(read) }
    read()
    el.addEventListener('scroll', onScroll, { passive: true })
    const resize = new ResizeObserver(onScroll)
    resize.observe(el)
    return () => { el.removeEventListener('scroll', onScroll); resize.disconnect(); if (frame) cancelAnimationFrame(frame) }
  }, [on, wrap])

  // Each kind's height, as drawn. Set only when it changed: a state update
  // asked for on every commit, even one that changes nothing, counts towards
  // React's limit on nested updates while the window is moving.
  const heightsRef = useRef(heights)
  heightsRef.current = heights
  useLayoutEffect(() => {
    if (!on || !body.current) return
    const row = body.current.querySelector<HTMLElement>('tr.tv-row')?.getBoundingClientRect().height
    const add = body.current.querySelector<HTMLElement>('tr.tv-add-row')?.getBoundingClientRect().height
    const h = heightsRef.current
    const next = { row: row || h.row, add: add || h.add }
    // A pixel either way is rounding: taking it would move the window,
    // draw other lines and measure again, round and round.
    if (Math.abs(next.row - h.row) > 1 || Math.abs(next.add - h.add) > 1) setHeights(next)
  })

  // Where each line starts, from the top of the body.
  const offsets = useMemo(() => {
    if (!on) return [0]
    const out = new Array<number>(kinds.length + 1)
    out[0] = 0
    for (let i = 0; i < kinds.length; i++) out[i + 1] = out[i] + (kinds[i] === 'row' ? heights.row : heights.add)
    return out
  }, [on, kinds, heights])

  // A short table draws every line: where one is, the drawn row says.
  const scrollTo = (top: number, bottom: number) => {
    const el = wrap.current
    if (!el) return
    const head = el.querySelector('thead')?.getBoundingClientRect().height ?? 0
    if (top < el.scrollTop || bottom + head > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  }
  if (!on) {
    const reveal = (i: number) => {
      const row = body.current?.children[i]
      if (!row || !body.current) return
      const at = body.current.getBoundingClientRect().top
      const r = row.getBoundingClientRect()
      scrollTo(r.top - at, r.bottom - at)
    }
    return { on, start: 0, end: kinds.length, before: 0, after: 0, reveal }
  }
  const firstAt = (y: number) => {
    let lo = 0, hi = kinds.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (offsets[mid + 1] <= y) lo = mid + 1; else hi = mid }
    return lo
  }
  const start = firstAt(Math.max(0, scroll.top - OVERSCAN_PX))
  const end = Math.min(kinds.length, firstAt(scroll.top + scroll.height + OVERSCAN_PX) + 1)
  const reveal = (i: number) => { if (i >= 0) scrollTo(offsets[i], offsets[i + 1]) }
  return { on, start, end, before: offsets[start], after: offsets[kinds.length] - offsets[end], reveal }
}

export function TableView({ onDiscuss }: { onDiscuss?: (nodeId: string) => void } = {}): React.ReactElement {
  const nodes            = useDiagramStore((s) => s.c4Nodes)
  const relations        = useDiagramStore((s) => s.c4Relations)
  const updateNode       = useDiagramStore((s) => s.updateNode)
  const selectNode       = useDiagramStore((s) => s.selectNode)
  const selectedNodeId   = useDiagramStore((s) => s.selectedNodeId)
  const activeView       = useDiagramStore((s) => s.activeViewId ? s.views[s.activeViewId] : undefined)
  // Read-only out of Designer, and on a slide played from it (F5).
  // Another model's view (a federation) is read-only as Viewer's tables are.
  const readOnly         = useDiagramStore((s) => s.appMode !== 'designer' || s.presentationActive || !!otherModelViewShown(s))
  const presenting       = useDiagramStore((s) => s.presentationActive)
  const discussNode      = presenting ? undefined : onDiscuss
  const metamodel        = useDiagramStore((s) => s.metamodel)
  const requestCreateNode = useDiagramStore((s) => s.requestCreateNode)
  const pushNotification = useDiagramStore((s) => s.pushNotification)
  const addRelation      = useDiagramStore((s) => s.addRelation)

  const [editCell, setEditCell]   = useState<EditCell | null>(null)
  const [picker, setPicker] = useState<{ at: { x: number; y: number }; under?: ChainRow; choices: AddChoice[] } | null>(null)
  const [discussionMenu, setDiscussionMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null)
  useEffect(() => { setDiscussionMenu(null) }, [discussNode, activeView?.id])

  // The rows: the chain's tree; without a chain, the containment of what
  // the steps give (flat in their order when they set one).
  const pipeline = pipelineOf(activeView)
  const pipelineCtx = useMemo<PipelineContext>(() => ({ nodes, relations, metamodel }), [nodes, relations, metamodel])
  const allRows = useMemo<ChainRow[]>(() => structureRows(activeView, pipelineCtx), [activeView, pipelineCtx])

  // A row with rows under it folds them away.
  const [foldedRows, setFoldedRows] = useState<ReadonlySet<string>>(() => new Set())
  const toggleRowFold = useCallback((path: string) => {
    setFoldedRows((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }, [])
  // Find in the view: the rows of the elements found stand out, the others
  // are dimmed; Show all in a table keeps only them and the rows they are
  // under.
  const find = useDiagramStore((s) => (s.findInView?.query.trim() ? s.findInView : null))
  const findHits = useMemo(() => (find ? new Set(find.hits) : null), [find])
  const rows = useMemo(() => {
    const folded = [...foldedRows]
    let shown = folded.length ? allRows.filter((row) => !folded.some((p) => row.path.startsWith(p + '/'))) : allRows
    if (findHits && find?.only) {
      const hitPaths = shown.filter((row) => findHits.has(row.node.id)).map((row) => row.path)
      shown = shown.filter((row) => findHits.has(row.node.id) || hitPaths.some((p) => p.startsWith(row.path + '/')))
    }
    return shown
  }, [allRows, foldedRows, findHits, find?.only])

  const typeName = (type: string) => metamodel.nodeTypes[type]?.label ?? TYPE_LABELS[type as C4ElementType] ?? type

  // The rows and, where something can be added, a + row where it will show:
  // after the rows under each element that is not folded, and at the end.
  type Line = { kind: 'row'; row: ChainRow } | { kind: 'add'; under?: ChainRow; depth: number; choices: AddChoice[] }
  const lines = useMemo<Line[]>(() => {
    const out: Line[] = []
    const stack: ChainRow[] = []
    const close = (depth: number) => {
      while (stack.length && stack[stack.length - 1].depth >= depth) {
        const under = stack.pop()!
        if (foldedRows.has(under.path)) continue
        // Another model's element (a federation) takes no child here; what
        // is linked to it is this model's own.
        const choices = addChoices(activeView, pipelineCtx, { node: under.node, depth: under.depth })
          .filter((c) => !originOf(under.node) || c.link)
        if (choices.length) out.push({ kind: 'add', under, depth: under.depth + 1, choices })
      }
    }
    for (const row of rows) {
      if (!readOnly) close(row.depth)
      out.push({ kind: 'row', row })
      stack.push(row)
    }
    if (!readOnly) {
      close(0)
      const top = addChoices(activeView, pipelineCtx)
      if (top.length) out.push({ kind: 'add', depth: 0, choices: top })
    }
    return out
  }, [rows, foldedRows, activeView, pipelineCtx, readOnly])

  // A long table draws only the lines near what is scrolled into sight; a
  // row the user goes to from elsewhere (a new element's name to write, the
  // element selected in Structure, the view opened for it from the card's
  // Views or Quick Search) is scrolled to, the rows it is under unfolded.
  const wrapRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLTableSectionElement>(null)
  const kinds = useMemo(() => lines.map((l) => l.kind), [lines])
  const win = useTableWindow(kinds, wrapRef, bodyRef)
  const revealNode = win.reveal
  const lineOf = useCallback((id: string) => lines.findIndex((l) => l.kind === 'row' && l.row.node.id === id), [lines])
  const editRowId = editCell?.rowId
  useEffect(() => { if (editRowId) revealNode(lineOf(editRowId)) }, [editRowId, lineOf]) // eslint-disable-line react-hooks/exhaustive-deps -- revealNode is new at every render; the row is gone to once.
  const showSeq = useShowRequest((r) => r.seq)
  const toReveal = useRef<string | null>(null)
  useEffect(() => {
    const row = selectedNodeId ? allRows.find((r) => r.node.id === selectedNodeId) : undefined
    toReveal.current = row ? row.node.id : null
    if (row) setFoldedRows((prev) => {
      const over = [...prev].filter((p) => row.path.startsWith(p + '/'))
      if (!over.length) return prev
      const next = new Set(prev)
      for (const p of over) next.delete(p)
      return next
    })
  }, [selectedNodeId, activeView?.id, showSeq]) // eslint-disable-line react-hooks/exhaustive-deps -- Only a new selection, view or request unfolds; rows edited since do not.
  // Once the row is drawn (after the unfolding).
  useEffect(() => {
    const id = toReveal.current
    const i = id ? lineOf(id) : -1
    if (i < 0) return
    toReveal.current = null
    revealNode(i)
  }, [selectedNodeId, activeView?.id, showSeq, lines]) // eslint-disable-line react-hooks/exhaustive-deps -- revealNode is new at every render; lines says when the row is drawn.

  // What a choice gets besides its type, in words: where it goes, the values
  // the filter asks for, and whether the filter will show it.
  const choiceHint = (c: AddChoice, under?: ChainRow) => [
    c.parentId && c.parentId !== under?.node.id && c.parentId !== under?.node.parentId ? `in ${nodes[c.parentId]?.label ?? c.parentId}` : '',
    ...Object.entries(c.properties ?? {}).filter(([, v]) => v).map(([k, v]) => `${metamodel.nodeTypes[c.type]?.properties?.find((p) => p.key === k)?.label ?? k}: ${v}`),
    c.hidden ? "the filter won't show it" : '',
  ].filter(Boolean).join(' · ')
  // What an add row shows, in words (its name ends with it).
  const addRowText = (choices: AddChoice[], under?: ChainRow): string => choices.length === 1
    ? [typeName(choices[0].type), choices[0].group === 'Add' || choices[0].group === 'Inside' ? '' : choices[0].group.toLowerCase(), choiceHint(choices[0], under)].filter(Boolean).join(' · ')
    : `${addLabel(choices.map((c) => typeName(c.type)))}…`

  // A new element, named `name`, or "New <type>" with its name open to be
  // written (a type with a wizard opens it instead), and the row it went
  // under unfolded.
  const add = (choice: AddChoice, underPath?: string, name = '') => {
    const label = name || `New ${typeName(choice.type)}`
    if (underPath) setFoldedRows((prev) => { const next = new Set(prev); next.delete(underPath); return next })
    const id = requestCreateNode({
      type: choice.type as C4ElementType,
      label,
      description: '',
      technology: '',
      collapsed: false,
      external: false,
      parentId: choice.parentId,
      x: 0,
      y: 0,
      ...nodeTypeSize(choice.type, metamodel),
      ...choice.properties,
    } as Omit<C4Node, 'id'>, {
      links: choice.link ? [choice.link] : [],
      onCreated: (created) => {
        selectNode(created)
        const s = useDiagramStore.getState()
        const view = s.activeViewId ? s.views[s.activeViewId] : undefined
        const shown = viewShownNodes(view, s.c4Nodes, s.c4Relations)
        if (shown && !shown.has(created)) pushNotification(`${s.c4Nodes[created]?.label ?? label} was added, but this view's filter does not show it.`, 'warning')
      },
    })
    if (id && !name) setEditCell({ rowId: id, draft: label, initial: label })
  }

  // An element the model has already, linked under the row the way the
  // choice hangs there: the link only, the element stays where it is.
  const linkExisting = (choice: AddChoice, nodeId: string, underPath?: string) => {
    const link = choice.link!
    if (underPath) setFoldedRows((prev) => { const next = new Set(prev); next.delete(underPath); return next })
    const [sourceId, targetId] = link.direction === 'out' ? [nodeId, link.otherId] : [link.otherId, nodeId]
    // Refused (the reason is shown): nothing was linked, and no "was linked".
    if (!addRelation({ sourceId, targetId, relationType: link.relationType })) return
    const s = useDiagramStore.getState()
    const view = s.activeViewId ? s.views[s.activeViewId] : undefined
    const shown = viewShownNodes(view, s.c4Nodes, s.c4Relations)
    if (shown && !shown.has(nodeId)) pushNotification(`${s.c4Nodes[nodeId]?.label ?? nodeId} was linked, but this view's filter does not show it.`, 'warning')
    selectNode(nodeId)
  }

  // What may be linked under the row the way `c` hangs there: those the
  // level's filters let through, so that the table shows them.
  const existingFor = (c: AddChoice, under?: ChainRow): C4Node[] =>
    linkCandidates(c.type, c.link, pipelineCtx, pipeline?.levels?.[under ? under.depth + 1 : 0]?.filters)

  // One choice with nothing to link is added at once; otherwise the picker
  // offers each type, a new one by name or one the model has, linked.
  const onAdd = (e: React.MouseEvent, choices: AddChoice[], under?: ChainRow) => {
    e.stopPropagation()
    if (choices.length === 1 && !existingFor(choices[0], under).length) { add(choices[0], under?.path); return }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setPicker({ at: { x: rect.left, y: rect.bottom + 4 }, under, choices })
  }

  // The picker's ways, from the model as it is now: an element removed
  // meanwhile (an outside edit, an agent) is no longer offered.
  const pickerWays = (choices: AddChoice[], under?: ChainRow): PickerWay[] => choices.map((c) => ({
    key: `${c.type}|${c.link?.relationType ?? ''}|${c.link?.direction ?? ''}`,
    label: typeName(c.type),
    caption: c.group === 'Add' ? undefined : c.group.toLowerCase(),
    kind: 'child' as const,
    create: { noun: typeNoun(typeName(c.type)), hint: choiceHint(c, under) || undefined, run: (name: string) => add(c, under?.path, name) },
    linkable: !!c.link,
    candidates: existingFor(c, under),
    link: (nodeId: string) => linkExisting(c, nodeId, under?.path),
  }))

  const commitEdit = useCallback(() => {
    if (!editCell) return
    const { rowId, draft, initial } = editCell
    // Left without a change, or emptied: nothing to save (no undo step that does nothing).
    if (draft.trim() && draft !== initial) updateNode(rowId, { label: draft.trim() } as Partial<C4Node>)
    setEditCell(null)
  }, [editCell, updateNode])

  const cancelEdit = useCallback(() => setEditCell(null), [])

  /** Gives the keyboard to the row of `id` once its name field is gone. */
  const focusRow = (id: string) => {
    requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>(`tr[data-node-id="${CSS.escape(id)}"]`)?.focus())
  }

  const startEdit = useCallback((rowId: string, current: string) => {
    if (readOnly || originOf(nodes[rowId])) return
    setEditCell({ rowId, draft: current, initial: current })
  }, [readOnly, nodes])

  // A click on a row selects the element; a double-click shows its
  // attributes in the properties card (brought back if ✕ hid it); F2 or
  // Enter on the row renames it here.
  const openProperties = (id: string) => {
    selectNode(id)
    openCard()
  }

  // Read only: it is made of several fields, edited in the properties panel or the wizard.
  function renderSummary(node: C4Node): React.ReactNode {
    const summary = nodeSummary(node, nodes, relations, metamodel)
    return (
      <span className="tv-cell-value tv-cell-summary" title={nodeSummaryDetail(node, nodes, relations, metamodel)}>
        {summary ? <MarkdownText inline text={summary} className="tv-summary-text" /> : <span className="tv-cell-placeholder">—</span>}
      </span>
    )
  }

  function renderName(row: ChainRow): React.ReactNode {
    const node = row.node

    const rawVal = node.label
    const origin = originOf(node)
    if (editCell?.rowId === node.id) {
      return (
        <input
          autoFocus
          type="text"
          className="tv-cell-input"
          value={editCell.draft}
          onChange={(e) => setEditCell({ ...editCell, draft: e.target.value })}
          // The question how to save a milestone, opened by its first edit
          // (this element added), takes the focus while it is answered and
          // gives it back: the name stays open, as in the Warnier view.
          onBlur={() => { if (!useDiagramStore.getState().milestonePromptOpen) commitEdit() }}
          onKeyDown={(e) => {
            // The keyboard stays on the row (it went to the page body).
            if (e.key === 'Escape') { cancelEdit(); focusRow(node.id) }
            if (e.key === 'Enter') { commitEdit(); focusRow(node.id) }
            if (e.key === 'Tab') { e.preventDefault(); commitEdit(); focusRow(node.id) }
          }}
          onClick={(e) => e.stopPropagation()}
          onFocus={(e) => e.currentTarget.select()}
        />
      )
    }

    // The name, with the tree: a guide line per level above, the fold, the type.
    const folded = foldedRows.has(row.path)
    return (
      <span
        className="tv-cell-value tv-chain-cell"
        title={origin ? `${rawVal} · from the model ${origin}, read-only` : readOnly ? rawVal : `${rawVal ? `${rawVal} · ` : ''}F2 to rename`}
      >
        {Array.from({ length: row.depth }, (_, i) => <span key={i} className="tv-tree-guide" aria-hidden />)}
        {row.hasChildren ? (
          <button className={`tv-group-toggle${folded ? '' : ' open'}`} aria-expanded={!folded}
            aria-label={folded ? `Show what hangs under ${rawVal}` : `Fold what hangs under ${rawVal}`}
            onClick={(e) => { e.stopPropagation(); toggleRowFold(row.path) }}>
            <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden><path d="M5 3 L11 8 L5 13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        ) : <span className="tv-group-toggle-space" />}
        <span className="tv-chain-type" style={chipColors(NODE_COLORS[node.type] ?? metamodel.nodeTypes[node.type]?.color ?? '#555', NODE_FG[node.type] ?? '#fff')}>
          {metamodel.nodeTypes[node.type]?.label ?? TYPE_LABELS[node.type] ?? node.type}
        </span>
        {rawVal || <span className="tv-cell-placeholder">{readOnly || origin ? '—' : 'F2 to name…'}</span>}
        {origin && <span className="tv-origin" title={`From the model ${origin}, read-only`}>{originModel(origin)}</span>}
        {row.alsoIn > 0 && (
          <span className="tv-also-in" title={`Also under ${row.alsoIn} other element${row.alsoIn === 1 ? '' : 's'}`}>+{row.alsoIn}</span>
        )}
      </span>
    )
  }

  return (
    <div className="tv-wrap" onClick={() => setEditCell(null)}>
      <div className="tv-table-wrap" ref={wrapRef}>
        <table className="tv-table">
          <thead>
            <tr><th className="tv-th tv-th-name">Name</th><th className="tv-th">Summary</th></tr>
          </thead>
          <tbody ref={bodyRef}>
            {rows.length === 0 && (
              <tr>
                <td className="tv-empty" colSpan={2}>{pipelineActive(pipeline) ? "No elements pass the view's steps." : 'No nodes.'}</td>
              </tr>
            )}
            {win.before > 0 && <tr className="tv-spacer" aria-hidden style={{ height: win.before }}><td colSpan={2} /></tr>}
            {(win.on ? lines.slice(win.start, win.end) : lines).map((line) => line.kind === 'row' ? (
              <tr
                key={line.row.path}
                data-node-id={line.row.node.id}
                className={`tv-row tv-chain-row depth-${Math.min(line.row.depth, 3)}${selectedNodeId === line.row.node.id ? ' tv-row-selected' : ''}${findHits ? (findHits.has(line.row.node.id) ? ' tv-row-found' : ' tv-row-dim') : ''}`}
                tabIndex={-1}
                onClick={(e) => { e.stopPropagation(); selectNode(line.row.node.id) }}
                onDoubleClick={(e) => { e.stopPropagation(); openProperties(line.row.node.id) }}
                onContextMenu={(e) => {
                  if (!discussNode || (e.target as Element).closest('input, textarea, select, [contenteditable="true"], a[href]')) return
                  e.preventDefault()
                  e.stopPropagation()
                  setDiscussionMenu({ nodeId: line.row.node.id, x: e.clientX, y: e.clientY })
                }}
                // F2, or Enter (where a rename leaves the keyboard), renames it.
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return
                  if (discussNode && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
                    e.preventDefault()
                    e.stopPropagation()
                    const box = e.currentTarget.getBoundingClientRect()
                    setDiscussionMenu({ nodeId: line.row.node.id, x: box.left + 8, y: box.bottom })
                  } else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(line.row.node.id, line.row.node.label) }
                }}
              >
                <td className="tv-td">{renderName(line.row)}</td>
                <td className="tv-td">{renderSummary(line.row.node)}</td>
              </tr>
            ) : (
              <tr key={`${line.under?.path ?? ''}+`} {...editingControl} className="tv-add-row">
                <td className="tv-td" colSpan={2}>
                  <button className="tv-add-btn"
                    // Where it adds, then what it shows (WCAG 2.5.3 Label in Name).
                    aria-label={`${line.under ? `Add under ${line.under.node.label}` : 'Add at the top'}: ${addRowText(line.choices, line.under)}`}
                    onClick={(e) => onAdd(e, line.choices, line.under)}>
                    {Array.from({ length: line.depth }, (_, i) => <span key={i} className="tv-tree-guide" aria-hidden />)}
                    <span className="tv-group-toggle-space" />
                    <span className="tv-add-plus" aria-hidden>+</span>
                    {line.choices.length === 1 ? (
                      <>
                        <span>{typeName(line.choices[0].type)}</span>
                        {[line.choices[0].group === 'Add' || line.choices[0].group === 'Inside' ? '' : line.choices[0].group.toLowerCase(), choiceHint(line.choices[0], line.under)]
                          .filter(Boolean).map((h) => <span key={h} className="tv-add-hint">· {h}</span>)}
                      </>
                    ) : (
                      <span>{addLabel(line.choices.map((c) => typeName(c.type)))}…</span>
                    )}
                  </button>
                </td>
              </tr>
            ))}
            {win.after > 0 && <tr className="tv-spacer" aria-hidden style={{ height: win.after }}><td colSpan={2} /></tr>}
          </tbody>
        </table>
      </div>
      {discussionMenu && discussNode && nodes[discussionMenu.nodeId] && (
        <WikiMenu key={`${discussionMenu.nodeId}:${discussionMenu.x}:${discussionMenu.y}`} at={discussionMenu}
          root={{ items: [{ id: 'discuss', label: 'Discuss', onSelect: () => discussNode(discussionMenu.nodeId) }] }}
          onClose={() => { setDiscussionMenu(null); focusRow(discussionMenu.nodeId) }} />
      )}
      {/* A choice in the picker opens the new row's name: its click must not reach the table, which closes it. */}
      {picker && (!picker.under || nodes[picker.under.node.id]) && (
        <div onClick={(e) => e.stopPropagation()}>
          <AddPicker
            at={picker.at}
            under={picker.under ? nodes[picker.under.node.id] : null}
            ways={pickerWays(picker.choices, picker.under)}
            typeLabel={typeName}
            onClose={() => setPicker(null)}
          />
        </div>
      )}
    </div>
  )
}

/** The + row's text: the types it adds, each once (a level reached both
 *  ways listed "Requirement / Need / Requirement"), or "Add element". */
export function addLabel(names: string[]): string {
  const once = [...new Set(names)]
  return once.length <= 3 ? once.join(' / ') : 'Add element'
}
