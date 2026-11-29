// ─── The system profile ─────────────────────────────────────────────────────
// Six plain questions about a system (who uses it, how many customer
// organisations share it, what an hour down costs, its scale, the data it
// keeps about people, who runs it) that decide, by rule, which of the Hub's
// concern packs fit it, and propose some of a pack's answers. Each pack says
// which profiles it fits (`fits` in its concern); a pack that fits is
// proposed checked in Radical Forge, the others shown unchecked. The user,
// 2026-11-29, after a live run in which the AI judged 16 of 17 security and
// operability packs to fit a bookshop with one shop: "simple questions that
// say algorithmically what to import", a level above the packs' own
// questions. ADR The system profile decides the concern packs.

import type { TemplateParam } from './hubFormat'

export type ProfileKey = 'USERS' | 'TENANTS' | 'IMPACT' | 'SCALE' | 'PERSONAL_DATA' | 'TEAM'

export interface ProfileQuestion {
  key: ProfileKey
  label: string
  options: Array<{ value: string; label: string; description: string }>
  /** The answer when nothing says otherwise: the smaller, simpler system. */
  default: string
}

export const SYSTEM_PROFILE_QUESTIONS: readonly ProfileQuestion[] = [
  {
    key: 'USERS', label: 'Who uses it?', default: 'known',
    options: [
      { value: 'staff', label: 'only our own staff', description: 'An internal system: everyone who uses it works for the organisation that runs it.' },
      { value: 'known', label: 'people we know', description: 'Staff and customers or partners the organisation knows, by an account, an order or an e-mail address.' },
      { value: 'public', label: 'anyone on the internet', description: 'A public site, app or API that anyone can reach, sign up to or call, bots included.' },
    ],
  },
  {
    key: 'TENANTS', label: 'How many customer organisations share it?', default: 'one',
    options: [
      { value: 'one', label: 'one organisation', description: 'It serves one organisation (a shop, a company, a public body), however many people use it.' },
      { value: 'several', label: 'several organisations', description: 'Several customer organisations (tenants) use one deployment, each with its own data, as a SaaS product does.' },
    ],
  },
  {
    key: 'IMPACT', label: 'What does an hour of it down cost?', default: 'customers',
    options: [
      { value: 'workaround', label: 'little: people work around it', description: 'People wait or work around it (on paper, by phone) and catch up later.' },
      { value: 'customers', label: 'customers or sales lost', description: 'Customers cannot do what they came for and some go elsewhere; it is felt, but no contract, law or safety is at stake.' },
      { value: 'critical', label: 'critical', description: 'A contract (an SLA), a regulator, people\'s safety or a large sum of money is at stake.' },
    ],
  },
  {
    key: 'SCALE', label: 'How large is it?', default: 'small',
    options: [
      { value: 'small', label: 'small', description: 'One site or one team\'s users; up to some thousands of users or requests a day.' },
      { value: 'medium', label: 'medium', description: 'Several sites or a region; tens of thousands of users a day, or peaks it must be sized for.' },
      { value: 'large', label: 'large', description: 'Hundreds of thousands of users or more, several regions, load that has to scale out and back.' },
    ],
  },
  {
    key: 'PERSONAL_DATA', label: 'What does it keep about people?', default: 'contact',
    options: [
      { value: 'none', label: 'nothing', description: 'No data about people beyond staff sign-in.' },
      { value: 'contact', label: 'contact data', description: 'Names, e-mail addresses, phone numbers, orders: personal data of an ordinary kind.' },
      { value: 'sensitive', label: 'sensitive data', description: 'Health, finances, identity documents, children, location history: data whose leak harms people (GDPR Art. 9 and like it).' },
    ],
  },
  {
    key: 'TEAM', label: 'Who builds and runs it?', default: 'few',
    options: [
      { value: 'few', label: 'one or a few people', description: 'One developer or a small team that builds it and looks after it in working hours.' },
      { value: 'team', label: 'a team', description: 'A team of its own, with a release routine and someone who answers when it breaks.' },
      { value: 'teams', label: 'several teams', description: 'Several teams, an on-call rota round the clock, a security or platform function of its own.' },
    ],
  },
]

export const PROFILE_KEYS: readonly ProfileKey[] = SYSTEM_PROFILE_QUESTIONS.map((q) => q.key)

/** A system's answers, by question key (option values). */
export type SystemProfile = Partial<Record<ProfileKey, string>>

/** A condition on the profile: every key named must have one of the answers
 *  listed (AND). */
export type ProfileFit = Partial<Record<ProfileKey, string[]>>

/** Some of a pack's answers for the profiles a condition picks. */
export interface ProfileAnswers { when: ProfileFit; answers: Record<string, string> }

/** The profile with the default of each question left unanswered. */
export const fullProfile = (profile: SystemProfile | undefined): Record<ProfileKey, string> =>
  Object.fromEntries(SYSTEM_PROFILE_QUESTIONS.map((q) => [q.key, profile?.[q.key] ?? q.default])) as Record<ProfileKey, string>

const holds = (condition: ProfileFit, profile: Record<ProfileKey, string>): boolean =>
  Object.entries(condition).every(([key, values]) => (values ?? []).includes(profile[key as ProfileKey]))

/** Whether a pack fits a profile: it says nothing (every system), or one of
 *  its conditions holds (OR of ANDs). `[]` fits none: only a description
 *  that calls for it brings it in. */
export function packFits(fits: ProfileFit[] | undefined, profile: SystemProfile | undefined): boolean {
  if (!fits) return true
  const p = fullProfile(profile)
  return fits.some((c) => holds(c, p))
}

/** The answers the profile proposes for a pack's questions: of each rule
 *  that holds, in order, the answers not yet set. */
export function profileAnswersFor(rules: ProfileAnswers[] | undefined, profile: SystemProfile | undefined): Record<string, string> {
  if (!rules?.length) return {}
  const p = fullProfile(profile)
  const out: Record<string, string> = {}
  for (const r of rules) if (holds(r.when, p)) for (const [k, v] of Object.entries(r.answers)) if (!(k in out)) out[k] = v
  return out
}

/** What is wrong with a pack's profile rules: a key that is no question, an
 *  answer that is none of its options, an answer to a question the pack does
 *  not ask or with a value none of its options has. */
export function profileRuleProblems(fits: ProfileFit[] | undefined, rules: ProfileAnswers[] | undefined, params: TemplateParam[] | undefined): string[] {
  const errors: string[] = []
  const condition = (c: ProfileFit, where: string): void => {
    for (const [key, values] of Object.entries(c)) {
      const q = SYSTEM_PROFILE_QUESTIONS.find((x) => x.key === key)
      if (!q) { errors.push(`${where}: ${key} is no question of the system profile`); continue }
      for (const v of values ?? []) if (!q.options.some((o) => o.value === v)) errors.push(`${where}: ${key} = "${v}" is none of its answers`)
    }
  }
  for (const [i, c] of (fits ?? []).entries()) condition(c, `hub.concern.fits[${i}]`)
  for (const [i, r] of (rules ?? []).entries()) {
    condition(r.when, `hub.concern.profileAnswers[${i}].when`)
    for (const [key, value] of Object.entries(r.answers)) {
      const param = params?.find((p) => p.key === key)
      if (!param) errors.push(`hub.concern.profileAnswers[${i}]: the pack asks no question ${key}`)
      else if (param.options?.length && !param.options.some((o) => o.value === value)) errors.push(`hub.concern.profileAnswers[${i}]: ${key} = "${value}" is none of its options`)
    }
  }
  return errors
}

/** The profile as one line, for prompts and the need. */
export const profileLine = (profile: SystemProfile | undefined): string => {
  const p = fullProfile(profile)
  return SYSTEM_PROFILE_QUESTIONS.map((q) => `${q.label} ${q.options.find((o) => o.value === p[q.key])?.label ?? p[q.key]}`).join('; ')
}
