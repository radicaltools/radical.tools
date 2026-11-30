// Operability: what an outage costs and how fast the system must be back,
// the load it carries, and who answers when it breaks. Grounded in FIPS 199
// availability, BSI 200-2's maximum acceptable downtime (24–72 h, 1–24 h,
// under 1 h) and ISO 22301's business impact analysis.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'operability',
  questions: [
    {
      key: 'DOWNTIME', label: 'If it stops, what happens, and how soon must it be back?', default: 'hours',
      hint: 'The longest outage the business can bear decides how much redundancy, backup and response it needs (BSI 200-2 protection needs, ISO 22301).',
      options: [
        { value: 'workaround', label: 'people wait or work around it; a day is fine', description: 'People wait, use paper or the phone, and catch up later; one to three days down is bearable (BSI normal).' },
        { value: 'hours', label: 'customers cannot work or buy; back within hours', description: 'Customers cannot do what they came for and some go elsewhere; it must be back within hours (BSI high).' },
        { value: 'critical', label: 'safety, an essential service or large losses; back within an hour', description: 'People\'s safety, an essential service, a contract (SLA) or large sums are at stake within minutes (BSI very high).' },
      ],
    },
    {
      key: 'LOAD', label: 'What load does it carry?', default: 'light',
      hint: 'Only a load that grows or peaks needs sizing, autoscaling and load tests.',
      options: [
        { value: 'light', label: 'light and steady', description: 'Up to some thousands of users or requests a day, no peaks that matter.' },
        { value: 'peaks', label: 'peaks or tens of thousands', description: 'Tens of thousands of users a day, or peaks (a sale, a deadline, a season) it must be sized for.' },
        { value: 'large', label: 'large, scaling out', description: 'Hundreds of thousands of users or more, several regions, load that has to scale out and back.' },
      ],
    },
    {
      key: 'ONCALL', label: 'Who answers when it breaks?', default: 'builders',
      hint: 'An incident process and game days pay off once someone is expected to answer out of hours.',
      options: [
        { value: 'builders', label: 'the people who build it, in working hours', description: 'The developers look at it when they are at work; nobody is on call.' },
        { value: 'outofhours', label: 'someone answers out of hours', description: 'Someone is reachable evenings and weekends, though not a full rota.' },
        { value: 'rota', label: 'an on-call rota round the clock', description: 'An on-call rota answers at any hour, with escalation.' },
      ],
    },
  ],
  packs: {
    'concern-availability': 'always',
    'concern-backup-recovery': 'always',
    'concern-observability': 'always',
    'concern-capacity': [{ LOAD: ['peaks', 'large'] }],
    'concern-incident-management': [{ ONCALL: ['outofhours', 'rota'] }, { DOWNTIME: ['critical'] }],
    'concern-operational-readiness': [{ ONCALL: ['rota'] }, { DOWNTIME: ['critical'] }],
  },
}

export default scope
