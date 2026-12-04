// ─── Inspector: Paths ────────────────────────────────────────────────────────
//
// A tab of its own for the verification path: the list of every element a
// path goes through, found by words of its name and filtered by type and by
// what does not pass, and the path of the one picked beside it (TracePanel).
// A Path asked for anywhere else in Studio opens this tab with it picked.

import React, { useMemo, useState } from 'react'
import { TRACE_TYPES, traceTypeLabel, type Evidence, type TestCase } from '@radical/common/check'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { TracePanel } from './TracePanel'
import { pathRows, type PathType } from './paths'
import { MARK, tone } from './shared'

/** How many rows are drawn before the list asks for more words. */
const SHOWN = 300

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
  const [type, setType] = useState<PathType | null>(null)
  const [onlyFailing, setOnlyFailing] = useState(false)
  const rows = useMemo(() => pathRows(nodes, relations, evidence?.nodes, { query, type, onlyFailing }), [nodes, relations, evidence, query, type, onlyFailing])
  const picked = stack[stack.length - 1]
  return (
    <div className="insp-paths">
      <aside className="insp-paths-list" aria-label="Elements with a verification path">
        <input type="search" className="insp-paths-search" placeholder="Find by name…" aria-label="Find by name" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="insp-paths-types" role="group" aria-label="Type">
          {[null, ...TRACE_TYPES].map((t) => (
            <button key={t ?? 'all'} type="button" className={`insp-paths-type${type === t ? ' active' : ''}`} aria-pressed={type === t} onClick={() => setType(t)}>
              {t ? traceTypeLabel(t) : 'All'}
            </button>
          ))}
        </div>
        <label className="trace-toggle"><input type="checkbox" checked={onlyFailing} onChange={(e) => setOnlyFailing(e.target.checked)} /> Only what does not pass</label>
        <p className="insp-muted insp-paths-count">{rows.length} {rows.length === 1 ? 'element' : 'elements'}</p>
        <ul className="insp-paths-rows">
          {rows.slice(0, SHOWN).map((r) => (
            <li key={r.id}>
              <button type="button" className={`insp-paths-row ${tone(r.status)}${r.id === picked ? ' active' : ''}`} aria-current={r.id === picked} onClick={() => onTrace(r.id)} data-testid="path-row" data-id={r.id}>
                <span className="insp-paths-mark" aria-hidden="true">{r.status ? MARK[r.status] ?? '·' : '·'}</span>
                <span className="insp-paths-kind">{traceTypeLabel(r.type)}</span>
                <span className="insp-paths-label">{r.label}</span>
              </button>
            </li>
          ))}
        </ul>
        {rows.length > SHOWN && <p className="insp-muted">{rows.length - SHOWN} more: type more of the name to find them.</p>}
      </aside>
      {picked && nodes[picked] ? (
        <TracePanel stack={stack} nodes={nodes} relations={relations} evidence={evidence} cases={cases} ranAt={ranAt} folderPath={folderPath}
          onlyFailing={onlyFailing} onTrace={onTrace} onBack={onBack} onClose={() => onTrace(null)} onDetails={onDetails} />
      ) : (
        <div className="insp-paths-empty"><p className="insp-muted">Pick an element to see its verification path: from the need or ADR it rests on to the tests and measurements that check it.</p></div>
      )}
    </div>
  )
}
