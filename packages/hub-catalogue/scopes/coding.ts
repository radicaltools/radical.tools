// Coding: who writes the code and how long it has to live. Style, error
// handling and dependencies every codebase decides; documentation and a debt
// policy matter once a team shares the code or it must last for years.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'coding',
  questions: [
    {
      key: 'TEAM', label: 'Who writes the code?', default: 'small',
      hint: 'Code others must read and change needs written conventions and documentation.',
      options: [
        { value: 'small', label: 'one or two people', description: 'One or two developers who know all of it.' },
        { value: 'team', label: 'a team', description: 'A team of its own, with people joining and leaving.' },
        { value: 'teams', label: 'several teams', description: 'Several teams working in the same codebase or in parts of it.' },
      ],
    },
    {
      key: 'LIFETIME', label: 'How long must the code live?', default: 'years',
      hint: 'A prototype thrown away soon needs little; code kept for years needs its debt paid down.',
      options: [
        { value: 'short', label: 'a prototype or a short-lived tool', description: 'A trial, a demo or a tool for a few months, then thrown away.' },
        { value: 'years', label: 'years', description: 'It will be kept and changed for years.' },
      ],
    },
  ],
  packs: {
    'concern-code-style': [{ TEAM: ['team', 'teams'] }],
    'concern-error-handling-logging': 'always',
    'concern-dependency-hygiene': [{ TEAM: ['team', 'teams'], LIFETIME: ['years'] }],
    'concern-code-documentation': [{ TEAM: ['team', 'teams'] }],
    'concern-technical-debt': [{ TEAM: ['team', 'teams'], LIFETIME: ['years'] }],
  },
}

export default scope
