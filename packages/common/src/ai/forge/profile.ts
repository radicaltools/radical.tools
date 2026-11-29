// ─── Radical Forge — the system profile ─────────────────────────────────────
// The Requirements stage asks the six questions of the system profile
// (../../systemProfile.ts), the model proposing the answers the description
// settles with its words, the user accepting or changing them; skipping the
// questions takes what is proposed. The profile then decides by rule which
// open concerns of the security and operability groups the Review stage, and
// a round of the check, propose to settle: those the profile fits, with those
// the description calls for. ADR The system profile decides the concern packs.

import { fullProfile, PROFILE_KEYS, SYSTEM_PROFILE_QUESTIONS, type ProfileKey, type SystemProfile } from '../../systemProfile'
import type { ClarifyStageQuestion } from './clarify'

/** The reply's item that carries the model's answers to the profile. */
export const PROFILE_QUESTION_ID = 'profile'
/** The ids of the profile's questions in the form: `profile:<KEY>`. */
export const PROFILE_QUESTION_PREFIX = 'profile:'

const questionLines = (): string[] => SYSTEM_PROFILE_QUESTIONS.map((q) =>
  `- ${q.key}: ${q.label} [${q.options.map((o) => `${o.value} = ${o.label}: ${o.description}`).join('; ')}] (default ${q.default})`)

/** What a Requirements clarify prompt says of the profile. */
export function profileClarifyLines(mode: 'json' | 'ask'): string[] {
  const lines = [
    '',
    'The system profile: six plain questions about the system whose answers decide which concern packs fit it',
    '(key: question [value = answer: what it means], default):',
    ...questionLines(),
  ]
  if (mode === 'ask') {
    lines.push(
      'Ask the user these six questions in one message, proposing for each the answer the description settles,',
      'quoting the words it rests on, and the default where it says nothing; the user accepts or changes them.',
      'Pass the answers to forge_generate as profile: { KEY: value }.',
    )
  } else {
    lines.push(
      `Also include one item {"id": "${PROFILE_QUESTION_ID}", "question": "System profile", "kind": "text", "answers": [...]}`,
      'whose answers are {"pack": "profile", "key": question key, "answer": value, "because": the words of the',
      'description it rests on, quoted as written}, one for each of the six questions the description settles.',
      'Answer only what the description says or plainly implies (one shop is one organisation and a small',
      'scale); leave out a question it says nothing about: its default is taken.',
    )
  }
  return lines
}

interface ProfileProposal { key: ProfileKey; answer: string; because?: string }

const proposalsOf = (item: ClarifyStageQuestion | undefined): ProfileProposal[] =>
  (item?.answers ?? [])
    .map((a) => ({ key: a.key as ProfileKey, answer: a.answer, because: a.because }))
    .filter((a) => PROFILE_KEYS.includes(a.key))

/** The reply's questions with its profile item replaced by the six profile
 *  questions, each starting at the answer the model proposed (marked with
 *  its words) or at the default. */
export function withProfileQuestions(questions: ClarifyStageQuestion[]): ClarifyStageQuestion[] {
  const item = questions.find((q) => q.id === PROFILE_QUESTION_ID)
  const proposals = proposalsOf(item)
  const rest = questions.filter((q) => q.id !== PROFILE_QUESTION_ID && !q.id.startsWith(PROFILE_QUESTION_PREFIX))
  const profile = SYSTEM_PROFILE_QUESTIONS.map((q): ClarifyStageQuestion => {
    const proposal = proposals.find((a) => a.key === q.key)
    const proposed = proposal && q.options.find((o) => o.value === proposal.answer || o.label === proposal.answer)
    return {
      id: `${PROFILE_QUESTION_PREFIX}${q.key}`,
      question: `System profile — ${q.label}`,
      kind: 'select',
      options: q.options.map((o) => o.label),
      defaultOption: (proposed ?? q.options.find((o) => o.value === q.default))!.label,
      ...(proposed ? { fromDescription: proposal!.because?.trim() ?? '' } : {}),
    }
  })
  return [...rest, ...profile]
}

/** The profile the answers give (the questions skipped: what each starts
 *  at); null when the questions hold no profile. */
export function profileOfClarify(questions: ClarifyStageQuestion[] | undefined, answers: Record<string, string | string[]> | undefined): SystemProfile | null {
  const asked = (questions ?? []).filter((q) => q.id.startsWith(PROFILE_QUESTION_PREFIX))
  if (!asked.length) return null
  const profile: SystemProfile = {}
  for (const q of asked) {
    const key = q.id.slice(PROFILE_QUESTION_PREFIX.length) as ProfileKey
    const def = SYSTEM_PROFILE_QUESTIONS.find((x) => x.key === key)
    const raw = answers?.[q.id]
    const label = (Array.isArray(raw) ? raw[0] : raw) ?? q.defaultOption
    const option = def?.options.find((o) => o.label === label || o.value === label)
    if (option) profile[key] = option.value
  }
  return profile
}

/** A profile passed by an agent ({ KEY: value }), or why it is not one. */
export function profileArg(raw: unknown): SystemProfile | string {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'profile must be an object of the profile\'s answers by key'
  const profile: SystemProfile = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const q = SYSTEM_PROFILE_QUESTIONS.find((x) => x.key === key)
    if (!q) return `profile: ${key} is none of ${PROFILE_KEYS.join(', ')}`
    const option = q.options.find((o) => o.value === value || o.label === value)
    if (!option) return `profile: ${key} must be one of ${q.options.map((o) => o.value).join(', ')}`
    profile[key as ProfileKey] = option.value
  }
  return profile
}

/** The profile as the answers' labels, for a prompt. */
export function profileSummary(profile: SystemProfile | null | undefined): string {
  const p = fullProfile(profile ?? undefined)
  return SYSTEM_PROFILE_QUESTIONS.map((q) => `${q.key} = ${p[q.key]} (${q.options.find((o) => o.value === p[q.key])?.label ?? ''})`).join(', ')
}
