import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-safe-releases',
  name: 'Safe releases',
  group: 'delivery',
  concern: 'safe-releases',
  formerly: ['deployment', 'release-versioning'],
  trigger: OWN_PARTS,
  why: 'people depend on it, so how a new version reaches them, and how a bad one leaves, has to be decided.',
  on: [
    { DOWNTIME: ['hours', 'hour'] },
  ],
  practice: 'We release exactly what we tested, and can go back to the version before within {{MINUTES}} minutes.',
  words: ['deploy', 'deployment', 'rollback', 'release', 'database migration', 'canary', 'blue-green'],
  because: 'Many outages start with a release. Going back is the fastest repair, if it works when it is needed.',
  costs: 'A database change takes two releases: first one both versions can live with, then the clean-up.',
  questions: [
    { key: 'MINUTES', title: 'Way back', label: 'Within how many minutes is a bad release taken back?', default: '15', number: true },
  ],
  proposes: [
    { when: { DOWNTIME: ['hour'] }, answers: { MINUTES: '5' } },
  ],
  rules: [
    {
      id: 'same-build',
      label: 'The tested build runs',
      rule: 'What runs in production is the same build that passed the tests, not one built again.',
      measured: 'Compare the digest or checksum of what is deployed with that of the tested build, at every deployment.',
      metrics: 'release.untested-builds == 0',
      characteristic: 'reliability',
      trigger: 'deploy',
    },
    {
      id: 'way-back',
      label: 'The way back works',
      rule: 'Going back to the version before takes at most {{MINUTES}} minutes, and is tried at least every 90 days.',
      measured: 'Time a real or rehearsed rollback, from the decision to the old version serving people, and record it.',
      characteristic: 'reliability',
      every: '90d',
      manual: true,
    },
    {
      id: 'old-on-new',
      label: 'Old version, new database',
      rule: 'After every database change the version before still works.',
      measured: 'In the pipeline, run the tests of the released version against the database the new one has migrated.',
      tested: true,
      characteristic: 'reliability',
      holistic: true,
    },
  ],
  sources: [
    { title: 'Google SRE Book: Release Engineering', url: 'https://sre.google/sre-book/release-engineering/' },
    { title: 'Parallel Change, Martin Fowler', url: 'https://martinfowler.com/bliki/ParallelChange.html' },
  ],
}

export default spec
