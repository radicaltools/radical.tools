// ─── The page of a pack ──────────────────────────────────────────────────────
//
// A concern pack read top to bottom, filled with the answers beside it: what
// a person needs to decide on it, without a diagram. Canvas, Wiki and Table
// show the same elements as Studio does.

import React, { useMemo } from 'react'
import type { HubConcept } from '@radical/common/hubFormat'
import { ruleInWords, whyOff, whyOn, type ConcernScope, type ScopeAnswers } from '@radical/common/concernScope'
import { MarkdownText } from '@radical/ui/viewer'
import { packPage } from './pageText'

/** For which projects the pack is on; with a profile, whether it is for this one and why. */
function standing(scope: ConcernScope, profile: ScopeAnswers | undefined): string {
  if (!scope.when) return 'On for every project'
  if (!profile) return `On when ${ruleInWords(scope)}`
  const because = whyOn(scope, profile)
  return because ? `On for your project, because ${because}` : `Off for your project: on when ${whyOff(scope, profile)}`
}

export function PackPage({ concept, answers, profile }: { concept: HubConcept; answers: Record<string, string> | null; profile?: ScopeAnswers }): React.ReactElement {
  const page = useMemo(() => packPage(concept, answers), [concept, answers])
  const scope = concept.concern?.scope
  return (
    <div className="hub-page" role="region" aria-label={`${concept.name}, the page`} tabIndex={0}>
      <article className="hub-page-text">
        <h1>{concept.name}</h1>
        {scope && <p className="hub-page-when">{standing(scope, profile)}.</p>}
        <MarkdownText className="hub-page-decision" text={page.decision} />
        {page.proposed && <p className="hub-page-note">The decision stays proposed until its empty places are filled in.</p>}
        <div className="hub-page-pair">
          <section>
            <h2>Why</h2>
            <MarkdownText text={page.because} />
          </section>
          <section>
            <h2>What it costs</h2>
            <MarkdownText text={page.costs} />
          </section>
        </div>
        {page.rules.length > 0 && <h2>{page.rules.length === 1 ? 'The rule that checks it' : `The ${page.rules.length} rules that check it`}</h2>}
        <ol className="hub-page-rules">
          {page.rules.map((r) => (
            <li key={r.id} className="hub-page-rule">
              <h3>{r.label}</h3>
              <MarkdownText text={r.rule} />
              <dl>
                <dt>Passes when</dt>
                <dd>{r.conditions.map((c) => <code key={c}>{c}</code>)}{r.also}</dd>
                <dt>Checked by</dt>
                <dd>{r.checkedBy}</dd>
                {r.measured && <><dt>How</dt><dd><MarkdownText text={r.measured} /></dd></>}
              </dl>
            </li>
          ))}
        </ol>
      </article>
    </div>
  )
}
