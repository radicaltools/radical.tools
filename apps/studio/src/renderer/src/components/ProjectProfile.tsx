// ─── The project profile ─────────────────────────────────────────────────────
//
// The Hub's five questions about the project, over its list of packs: each
// answer is kept with the model at once (persistence/inspector.ts,
// saveProjectProfile) and switches packs on and off. Answered, it folds to
// one line that says the answers. ADR The Hub holds best practices, switched
// on by a project profile.

import React, { useState } from 'react'
import { fullScopeAnswers, type ScopeAnswers, type ScopeQuestion } from '@radical/common/concernScope'

interface Props {
  questions: ScopeQuestion[]
  /** The answers kept with the model; none while nobody answered. */
  profile: ScopeAnswers | undefined
  /** The answers to keep over those the model has: all of them, or the one changed. */
  onSave: (answers: ScopeAnswers) => void
}

export function ProjectProfile({ questions, profile, onSave }: Props): React.ReactElement {
  const [open, setOpen] = useState(false)
  const answers = fullScopeAnswers(questions, profile)
  const answerOf = (q: ScopeQuestion) => q.options.find((o) => o.value === answers[q.key])
  if (profile && !open) {
    return (
      <section className="hi-profile folded" aria-label="Project profile">
        <p>
          <strong>Project profile</strong>{' '}
          {questions.map((q) => `${q.title ?? q.label}: ${answerOf(q)?.label ?? answers[q.key]}`).join(' · ')}
        </p>
        <button type="button" className="nw-btn ghost" onClick={() => setOpen(true)}>Change</button>
      </section>
    )
  }
  return (
    <section className="hi-profile" aria-label="Project profile">
      <div className="hi-profile-head">
        <p>
          <strong>Project profile</strong>{' '}
          {profile ? 'An answer is kept with the model at once, and switches packs on and off below.' : 'Five answers about the project say which packs it needs. They are kept with the model.'}
        </p>
        {profile
          ? <button type="button" className="nw-btn ghost" onClick={() => setOpen(false)}>Done</button>
          : <button type="button" className="nw-btn secondary" onClick={() => onSave(answers)}>Keep these answers</button>}
      </div>
      {questions.map((q) => (
        <fieldset key={q.key} className="hi-question">
          <legend>{q.label}</legend>
          <div className="hi-answers">
            {q.options.map((o) => (
              <label key={o.value} className="hi-answer" title={o.description}>
                <input
                  type="radio"
                  name={`profile-${q.key}`}
                  checked={answers[q.key] === o.value}
                  onChange={() => { setOpen(true); onSave({ [q.key]: o.value }) }}
                />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </section>
  )
}
