import type { PackSpec } from '../../src/packSpec'
import { CALLS_OUTSIDE } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-integrations',
  name: 'Resilient integrations',
  group: 'operations',
  concern: 'integrations',
  formerly: ['integration-resilience', 'api-idempotency'],
  trigger: CALLS_OUTSIDE,
  applyTo: 'source',
  why: 'it calls systems you do not run, so what happens when they fail has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
  ],
  practice: 'A call to another system waits at most {{SECONDS}} seconds, may be repeated without doing the work twice, and does not take us down when it fails.',
  words: ['timeout', 'retry', 'circuit breaker', 'idempotency', 'third party', 'external systems', 'resilience'],
  because: 'Systems you do not run will be slow and will fail. Without a limit, their outage becomes yours.',
  costs: 'For every such system you have to decide what people see while it is away.',
  questions: [
    { key: 'SECONDS', title: 'Patience', label: 'How many seconds may a call wait?', default: '5', number: true },
  ],
  rules: [
    {
      id: 'time-limit',
      label: 'Every call has a limit',
      rule: '0 calls to other systems can wait longer than {{SECONDS}} seconds.',
      measured: 'A test puts a stand-in that never answers in the place of each system, and times the call.',
      tested: true,
      characteristic: 'reliability',
    },
    {
      id: 'their-outage',
      label: 'Their outage is not ours',
      rule: 'While another system is down, everything that does not need it still works, and the rest says what is wrong.',
      measured: 'A test runs the main journeys with each of those systems switched off.',
      tested: true,
      characteristic: 'reliability',
      holistic: true,
    },
    {
      id: 'once',
      label: 'Repeating is safe',
      rule: 'A call repeated after a lost answer has its effect once: 1 payment, 1 order, 1 message.',
      measured: 'A test loses the first answer, lets the call be repeated, and counts the effects on the other side.',
      tested: true,
      characteristic: 'reliability',
      holistic: true,
    },
  ],
  sources: [
    { title: 'Release It!, Michael T. Nygard', url: 'https://pragprog.com/titles/mnee2/release-it-second-edition/' },
    {
      title: 'AWS Builders\' Library: Timeouts, retries and backoff with jitter',
      url: 'https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter',
    },
  ],
}

export default spec
