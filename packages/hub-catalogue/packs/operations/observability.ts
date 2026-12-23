import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-observability',
  name: 'Observability',
  group: 'operations',
  concern: 'observability',
  formerly: ['availability', 'error-handling-logging'],
  trigger: OWN_PARTS,
  why: 'people depend on it, so how you learn that it does not work has to be decided.',
  on: [
    { SIZE: ['team', 'teams'] },
    { DOWNTIME: ['hours', 'hour'] },
  ],
  practice: 'We know that something is wrong before a user tells us, and {{TARGET}}% of requests succeed over 30 days.',
  words: ['monitoring', 'logging', 'logs', 'metrics', 'alerts', 'on-call', 'tracing', 'SLO', 'uptime', 'availability'],
  because: 'Without a number nobody knows whether it works well enough, and without an alert the first to notice is a customer.',
  costs: 'An alert nobody acts on has to be removed, or people stop reading all of them.',
  questions: [
    { key: 'TARGET', title: 'Target', label: 'What share of requests has to succeed (percent)?', default: '99.5', number: true },
  ],
  proposes: [
    { when: { DOWNTIME: ['hour'] }, answers: { TARGET: '99.9' } },
  ],
  rules: [
    {
      id: 'target',
      label: 'The target is met',
      rule: 'At least {{TARGET}}% of requests succeed, counted over the last 30 days.',
      measured: 'Divide the requests that did not fail on our side by all of them, from the metrics or the logs of the entry point.',
      metrics: 'service.success-rate >= {{TARGET}} %',
      characteristic: 'reliability',
      trigger: 'nightly',
      holistic: true,
    },
    {
      id: 'alert',
      label: 'An outage calls someone',
      rule: 'When it stops answering, a person is alerted within 5 minutes.',
      measured: 'Stop a test instance and time the alert until a person has it, at least every 90 days.',
      characteristic: 'reliability',
      every: '90d',
      manual: true,
      holistic: true,
    },
    {
      id: 'traceable',
      label: 'An error can be followed',
      rule: 'Every error in the log carries the id of its request, the same in every part, and 0 passwords or tokens.',
      measured: 'A test causes an error and finds it by its id in the logs of every part it went through.',
      tested: true,
      characteristic: 'maintainability',
      holistic: true,
    },
  ],
  sources: [
    { title: 'Google SRE Book: Service Level Objectives', url: 'https://sre.google/sre-book/service-level-objectives/' },
    { title: 'OpenTelemetry', url: 'https://opentelemetry.io/docs/concepts/observability-primer/' },
  ],
}

export default spec
