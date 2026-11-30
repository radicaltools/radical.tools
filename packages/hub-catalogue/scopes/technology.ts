// Technology: whether the organisation keeps technology standards, and how
// many teams choose technology. Every system decides its stacks, data store
// and infrastructure; a technology lifecycle (a tech radar) pays off where
// standards are kept or several teams choose.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'technology',
  questions: [
    {
      key: 'STANDARDS', label: 'Does the organisation keep technology standards?', default: 'no',
      hint: 'A tech radar records which technologies to adopt, try, hold or retire.',
      options: [
        { value: 'no', label: 'no', description: 'Each system picks its own technologies.' },
        { value: 'yes', label: 'yes', description: 'The organisation keeps technology standards or a tech radar that systems follow.' },
      ],
    },
    {
      key: 'TEAMS', label: 'How many teams choose technology?', default: 'one',
      hint: 'Several teams choosing alone end up with many stacks to keep up.',
      options: [
        { value: 'one', label: 'one team', description: 'One team chooses for the whole system.' },
        { value: 'several', label: 'several teams', description: 'Several teams each choose for their parts.' },
      ],
    },
  ],
  packs: {
    'concern-backend-stack': [{ STANDARDS: ['yes'] }, { TEAMS: ['several'] }],
    'concern-data-store': [{ STANDARDS: ['yes'] }, { TEAMS: ['several'] }],
    'concern-frontend-stack': [{ STANDARDS: ['yes'] }, { TEAMS: ['several'] }],
    'concern-infrastructure': [{ STANDARDS: ['yes'] }, { TEAMS: ['several'] }],
    'concern-technology-lifecycle': [{ STANDARDS: ['yes'] }, { TEAMS: ['several'] }],
  },
}

export default scope
