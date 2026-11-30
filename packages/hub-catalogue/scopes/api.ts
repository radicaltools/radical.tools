// API: who calls the system's APIs, how long callers stay on an old version,
// and how many teams build APIs. The packs every API needs (errors,
// collections, resource design, idempotency) stay; the guides and versioning
// policy come in once the callers are not one's own front end.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'api',
  questions: [
    {
      key: 'CALLERS', label: 'Who calls its APIs?', default: 'own',
      hint: 'An API only our own front end calls can change with it; partners and the public hold us to what we published.',
      options: [
        { value: 'own', label: 'only our own front ends', description: 'Our own web or mobile app is the only caller, released together with the API.' },
        { value: 'partners', label: 'partners we know', description: 'Systems of partners or other departments call it, under an agreement.' },
        { value: 'public', label: 'anyone', description: 'A public API that anyone may sign up for and call.' },
      ],
    },
    {
      key: 'LIFETIME', label: 'Do callers move to a new version with us?', default: 'together',
      hint: 'Callers that stay on an old version need versioning and deprecation rules.',
      options: [
        { value: 'together', label: 'yes, together', description: 'Every caller is updated when the API changes.' },
        { value: 'old', label: 'no, some stay on old versions', description: 'Some callers (apps people do not update, partners) keep calling an older version for months.' },
      ],
    },
    {
      key: 'TEAMS', label: 'How many teams build its APIs?', default: 'one',
      hint: 'Several teams need a shared style guide so the APIs look like one.',
      options: [
        { value: 'one', label: 'one team', description: 'One team designs every API.' },
        { value: 'several', label: 'several teams', description: 'Several teams each design some of the APIs.' },
      ],
    },
  ],
  packs: {
    'concern-api-collections': [{ CALLERS: ['partners', 'public'] }, { TEAMS: ['several'] }],
    'concern-api-errors': [{ CALLERS: ['partners', 'public'] }, { TEAMS: ['several'] }],
    'concern-api-idempotency': 'always',
    'concern-api-resource-design': [{ CALLERS: ['partners', 'public'] }, { TEAMS: ['several'] }],
    'concern-api-evolution': [{ CALLERS: ['partners', 'public'] }, { LIFETIME: ['old'] }],
    'concern-api-style-guide': [{ CALLERS: ['partners', 'public'] }, { TEAMS: ['several'] }],
  },
}

export default scope
