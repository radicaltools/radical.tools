// SDLC: what the software is for and who builds it (the user's example: "is
// it software for home use or a system in a company?"). Tests every program
// deserves; a pipeline, a quality gate, deployment and versioning come in
// with an organisation that runs or ships it; review, a Definition of Done
// and delivery metrics with a team.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'sdlc',
  questions: [
    {
      key: 'USE', label: 'What is the software for?', default: 'business',
      hint: 'Software for one\'s own use can be built by hand; an organisation that runs or ships it needs a repeatable way to build, release and deploy.',
      options: [
        { value: 'personal', label: 'our own or home use', description: 'A hobby project or a tool for oneself or a household; nobody else depends on it.' },
        { value: 'business', label: 'a system an organisation runs', description: 'A company or public body runs it for its staff or customers (an internal tool, an online shop, a booking system).' },
        { value: 'product', label: 'a product we ship to others', description: 'Software sold or handed to customers who install or run it themselves, or offered to many organisations.' },
      ],
    },
    {
      key: 'TEAM', label: 'Who builds it?', default: 'small',
      hint: 'Review, a Definition of Done and delivery metrics need more than one or two people.',
      options: [
        { value: 'small', label: 'one or two people', description: 'One or two developers.' },
        { value: 'team', label: 'a team', description: 'A team of its own.' },
        { value: 'teams', label: 'several teams', description: 'Several teams contributing to it.' },
      ],
    },
  ],
  packs: {
    'concern-test-strategy': 'always',
    'concern-ci-cd-pipeline': [{ USE: ['business', 'product'] }],
    'concern-code-quality-gate': [{ USE: ['product'] }, { TEAM: ['team', 'teams'] }],
    'concern-deployment': [{ USE: ['product'] }, { TEAM: ['team', 'teams'] }],
    'concern-release-versioning': [{ USE: ['product'] }, { TEAM: ['team', 'teams'] }],
    'concern-code-review-branching': [{ TEAM: ['team', 'teams'] }],
    'concern-definition-of-done': [{ TEAM: ['team', 'teams'] }],
    'concern-delivery-metrics': [{ TEAM: ['team', 'teams'] }],
  },
}

export default scope
