// ─── The properties card's Rests on section ──────────────────────────────────
// What a requirement rests on: each need it derives from, with the words of
// that need it quotes (the derives relation's quote, one fragment a line),
// which radical check holds it to. A requirement that quotes nothing says so.

import React from 'react'
import { useDiagramStore } from '../store/diagramStore'
import { FoldSection } from './FoldSection'

export function ElementRestsOn({ nodeId }: { nodeId: string }): React.ReactElement | null {
  const nodes = useDiagramStore((s) => s.c4Nodes)
  const relations = useDiagramStore((s) => s.c4Relations)
  const select = useDiagramStore((s) => s.selectNode)
  const rests = Object.values(relations)
    .filter((r) => r.sourceId === nodeId && r.relationType === 'derives' && nodes[r.targetId]?.type === 'need')
    .map((r) => ({ need: nodes[r.targetId], quote: String((r as unknown as Record<string, unknown>).quote ?? '').split('\n').map((q) => q.trim()).filter(Boolean) }))
  if (!rests.length) return null
  const unquoted = rests.filter((r) => !r.quote.length).length
  return (
    <FoldSection id="rests-on" label="Rests on" count={rests.length} className="pp-rests-on"
      summary={<span className={`pp-fold-summary${unquoted ? ' pp-rests-unquoted' : ''}`}>{unquoted ? `${unquoted} quote${unquoted === 1 ? 's' : ''} nothing` : 'quoted'}</span>}>
      {rests.map(({ need, quote }) => (
        <div key={need.id} className="pp-rests-item">
          <button type="button" className="pp-rests-need" onClick={() => select(need.id)} title="Select the need">{need.label}</button>
          {quote.length
            ? quote.map((q, i) => <blockquote key={i} className="pp-rests-quote">{q}</blockquote>)
            : <div className="pp-rests-none">Quotes nothing of the need: radical check finds it (derives-quote-missing).</div>}
        </div>
      ))}
    </FoldSection>
  )
}
