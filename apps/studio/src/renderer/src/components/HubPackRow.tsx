// ─── A pack in the Hub import dialog ─────────────────────────────────────────
//
// What the pack is about, its group, what it asks, and why it is on for the
// project's profile, or what would switch it on.

import React from 'react'
import { whyOff, whyOn, type ScopeAnswers } from '@radical/common/concernScope'
import { isConcernPack, packIsOn } from '@radical/common/concerns'
import type { C4Node } from '@radical/common/c4'
import type { HubConceptSummary } from '@radical/common/hubFormat'
import { categoryTheme, hubGroupOf } from '@radical/ui/types/hubTheme'

interface Props {
  pack: HubConceptSummary
  /** The project's profile; none while it is not asked or not answered. */
  profile: ScopeAnswers | undefined
  metamodelId: string | undefined
  /** The model's decision on the same concern, where it has one. */
  made: C4Node | undefined
  /** Its file is being fetched. */
  fetching: boolean
  onAdd: () => void
}

/** Whether the profile switches the pack on, and the words for it. */
function standing(pack: HubConceptSummary, profile: ScopeAnswers | undefined): { off: boolean; why: string } {
  if (!profile || !isConcernPack(pack)) return { off: false, why: '' }
  return packIsOn(pack, profile)
    ? { off: false, why: `On: ${whyOn(pack.concern.scope, profile)}` }
    : { off: true, why: `On when ${whyOff(pack.concern.scope, profile)}` }
}

export function HubPackRow({ pack, profile, metamodelId, made, fetching, onAdd }: Props): React.ReactElement {
  const { off, why } = standing(pack, profile)
  const theme = categoryTheme(hubGroupOf(pack))
  const asks = (pack.templateParams ?? []).map((p) => p.title ?? p.label).join(' · ')
  const otherMetamodel = pack.requiredMetamodel && metamodelId && pack.requiredMetamodel !== metamodelId
  return (
    <li className={`hi-pack${off ? ' off' : ''}`}>
      <div className="hi-pack-text">
        <h4 className="hi-pack-name">{pack.name}</h4>
        <p className="hi-pack-desc">{pack.description}</p>
        <div className="hi-pack-meta">
          <span className="hi-pack-group">
            <span className="hi-dot" style={{ background: theme.color }} aria-hidden="true" />
            {theme.label}
          </span>
          {asks && <span title={asks}>Asks: {asks}</span>}
          {why && <span>{why}</span>}
          {made && <span className="hi-pick-made">In the model already: {made.label}</span>}
          {otherMetamodel && (
            <span className="hi-warn" title={`Made for the metamodel ${pack.requiredMetamodel}`}>Other metamodel</span>
          )}
        </div>
      </div>
      <button type="button" className="nw-btn hi-add" disabled={fetching} onClick={onAdd}>
        {fetching ? 'Loading…' : 'Add to Model'}
      </button>
    </li>
  )
}
