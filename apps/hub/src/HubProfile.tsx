// ─── The project profile on the Hub ──────────────────────────────────────────
//
// The five questions about the project on the Hub's first page, and which
// packs they switch on. Nothing is stored: the answers are in the page's link
// (hubRoute's `for`), and go to Studio with the packs.

import React from 'react'
import { fullScopeAnswers, type ScopeAnswers, type ScopeQuestion } from '@radical/common/concernScope'
import type { HubConceptSummary } from '@radical/common/hubFormat'

interface HubProfileProps {
  questions: ScopeQuestion[]
  /** undefined: nobody answered yet, each question is at its default. */
  profile: ScopeAnswers | undefined
  /** The packs the answers switch on, of how many. */
  on: HubConceptSummary[]
  total: number
  /** Why the catalogue could not be loaded. */
  error: string | null
  onChange: (profile: ScopeAnswers) => void
  onList: () => void
  onOpen: (id: string) => void
  onAdd: () => void
}

/** The answers in a line: "Size: one team · Users: customers or anyone". */
export const profileLine = (questions: ScopeQuestion[], profile: ScopeAnswers): string =>
  questions.map((q) => `${q.title ?? q.label}: ${q.options.find((o) => o.value === profile[q.key])?.label ?? profile[q.key]}`).join(' · ')

export function HubProfile({ questions, profile, on, total, error, onChange, onList, onOpen, onAdd }: HubProfileProps): React.ReactElement {
  const answers = fullScopeAnswers(questions, profile)
  // The questions are there before the catalogue; its packs have their room
  // kept (.hub-profile-packs ul), so that nothing below moves.
  const heading = error ? 'The packs could not be loaded' : total ? `${on.length} of ${total} packs are on` : 'Loading the packs…'
  return (
    <section className="hub-profile" aria-label="Your project">
      <div className="hub-profile-questions">
        <h2>Which ones does your project need?</h2>
        {questions.map((q) => (
          <fieldset key={q.key}>
            <legend>{q.label}</legend>
            <div className="hub-profile-answers">
              {q.options.map((o) => (
                <label key={o.value} className={answers[q.key] === o.value ? 'picked' : undefined} title={o.description}>
                  <input
                    type="radio"
                    name={`profile-${q.key}`}
                    checked={answers[q.key] === o.value}
                    onChange={() => onChange({ ...answers, [q.key]: o.value })}
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="hub-profile-packs">
        <h2 aria-live="polite">{heading}</h2>
        <ul>
          {on.map((c) => <li key={c.id}><button type="button" className="hub-link" title={c.description} onClick={() => onOpen(c.id)}>{c.name}</button></li>)}
        </ul>
        <div className="hub-profile-actions">
          <button type="button" className="hub-cta" onClick={onList} disabled={!total}>See them in the catalogue</button>
          <button type="button" className="toolbar-btn" onClick={onAdd} disabled={!total}>Add all to Studio</button>
        </div>
        <p>Studio lists them all, so you can leave any out or change its answers, and adds the rest at once.</p>
      </div>
    </section>
  )
}
