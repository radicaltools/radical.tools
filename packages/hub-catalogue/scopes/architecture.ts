// Architecture: how many teams build the system, its scale and how many
// other systems it talks to. Style, module boundaries and quality priorities
// every system decides; decomposition, messaging, caching and the like pay
// off with scale, several teams or many integrations.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'architecture',
  questions: [
    {
      key: 'TEAMS', label: 'How many teams build it?', default: 'one',
      hint: 'Several teams need the system cut into parts each can own and change alone.',
      options: [
        { value: 'one', label: 'one team or fewer', description: 'One person or one team builds all of it.' },
        { value: 'several', label: 'several teams', description: 'Several teams each own parts of it.' },
      ],
    },
    {
      key: 'SCALE', label: 'How large is it?', default: 'small',
      hint: 'Caches, queues and split services pay for themselves only at some scale.',
      options: [
        { value: 'small', label: 'small', description: 'One site or one team\'s users; up to some thousands of users or requests a day.' },
        { value: 'medium', label: 'medium', description: 'Several sites or a region; tens of thousands of users a day, or peaks it must be sized for.' },
        { value: 'large', label: 'large', description: 'Hundreds of thousands of users or more, several regions, load that scales out and back.' },
      ],
    },
    {
      key: 'INTEGRATIONS', label: 'How many other systems does it depend on?', default: 'few',
      hint: 'Every system it calls can be slow or down; many of them need resilience patterns.',
      options: [
        { value: 'few', label: 'a few', description: 'Up to two or three external systems (a payment provider, an e-mail service).' },
        { value: 'many', label: 'many', description: 'Many external or internal systems it calls or exchanges data with.' },
      ],
    },
  ],
  packs: {
    'concern-architecture-style': 'always',
    'concern-module-boundaries': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }],
    'concern-quality-priorities': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }],
    'concern-caching': [{ SCALE: ['medium', 'large'] }],
    'concern-communication-style': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }],
    'concern-data-consistency': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }],
    'concern-decomposition': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }],
    'concern-messaging': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }, { INTEGRATIONS: ['many'] }],
    'concern-integration-resilience': [{ SCALE: ['medium', 'large'] }, { TEAMS: ['several'] }, { INTEGRATIONS: ['many'] }],
  },
}

export default scope
