// ─── Inspector: Paths ────────────────────────────────────────────────────────
//
// A tab of its own for verification paths: every path of the model drawn at
// once on one canvas, the way one path is drawn (TracePanel): columns from
// need or ADR to the tests, only what does not pass unless asked, what
// passes folded, found by words of a name, moved by dragging. A click on an element draws its path alone; "All paths"
// returns. A Path asked for anywhere else in Studio opens this tab with it.

import React, { useMemo, useState } from 'react'
import type { Evidence, TestCase } from '@radical/common/check'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { ElementCard } from '@radical/ui/components/RightPanel'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { toggleInspector } from '../../navigation'
import { TracePanel } from './TracePanel'
import { findInForest, pathForest, pathTree } from './paths'

export function PathsTab({ nodes, relations, evidence, cases, ranAt, folderPath, stack, onTrace, onBack, onDetails }: {
  nodes: Record<string, C4Node>
  relations: Record<string, C4Relation>
  evidence: Evidence | undefined
  cases: TestCase[] | undefined
  ranAt: string | undefined
  folderPath: string | undefined
  /** The paths opened, the one on screen last. */
  stack: string[]
  onTrace: (id: string | null) => void
  onBack: () => void
  onDetails: (id: string) => void
}): React.ReactElement {
  const [query, setQuery] = useState('')
  // The element whose properties card is open over the canvas: Details.
  const [details, setDetails] = useState<string | null>(null)
  const openView = (viewId: string): void => { toggleInspector(false); useDiagramStore.getState().setActiveView(viewId) }
  const [onlyErrors, setOnlyErrors] = useState(true)
  const forest = useMemo(() => pathForest({ nodes, relations, evidence, cases }), [nodes, relations, evidence, cases])
  const found = useMemo(() => findInForest(forest, query), [forest, query])
  const failing = useMemo(() => pathTree(nodes, relations, evidence?.nodes).counts.bad, [nodes, relations, evidence])
  const picked = stack[stack.length - 1]
  // A path opened from the canvas keeps its filter; one opened elsewhere (a
  // Path on a card) shows everything.
  const [openedHere, setOpenedHere] = useState<string | null>(null)
  const openFromCanvas = (id: string | null): void => { setOpenedHere(id); onTrace(id) }
  const tools = (
    <div className="insp-paths-tools">
      <input type="search" className="insp-paths-search" placeholder="Find by name…" aria-label="Find by name" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button type="button" className="insp-paths-errors" aria-pressed={onlyErrors} onClick={() => setOnlyErrors(!onlyErrors)}
        title={onlyErrors ? 'Show what passes too' : 'Keep only what does not pass'}>
        <span aria-hidden="true">✗</span> Only errors <span className="insp-paths-n">{failing}</span>
      </button>
    </div>
  )
  return (
    <div className="insp-paths">
      {picked && nodes[picked] ? (
        <TracePanel stack={stack} nodes={nodes} relations={relations} evidence={evidence} cases={cases} ranAt={ranAt} folderPath={folderPath}
          onlyErrors={stack[0] === openedHere} onlyFailing={onlyErrors && stack[0] === openedHere} onTrace={onTrace} onBack={onBack} onUp={() => onTrace(null)} onClose={() => onTrace(null)} onDetails={setDetails} />
      ) : (
        <TracePanel stack={[]} forest={found} tools={tools} nodes={nodes} relations={relations} evidence={evidence} cases={cases} ranAt={ranAt} folderPath={folderPath}
          onlyFailing={onlyErrors} onTrace={openFromCanvas} onBack={onBack} onClose={() => onTrace(null)} onDetails={setDetails} />
      )}
      {details && nodes[details] && (
        <ElementCard nodeId={details} onClose={() => setDetails(null)} onOpenView={openView} onNavigate={setDetails}
          actions={<>
            <button type="button" className="insp-btn" onClick={() => { setDetails(null); onTrace(details) }}>Its path</button>
            <button type="button" className="insp-btn" onClick={() => onDetails(details)}>Show on a view</button>
          </>} />
      )}
    </div>
  )
}
