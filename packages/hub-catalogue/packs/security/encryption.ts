import type { PackSpec } from '../../src/packSpec'

const spec: PackSpec = {
  id: 'concern-encryption',
  name: 'Encryption',
  group: 'security',
  concern: 'encryption',
  trigger: 'LIST RELATIONS WHERE target.external != true AND (target.type = "database" OR ((source.type = "person" OR source.external = true) AND (target.type = "system" OR target.type = "container" OR target.type = "webapp" OR target.type = "component")))',
  applyTo: 'target',
  why: 'data passes through it or rests in it, so how it is protected has to be decided.',
  on: [
    { USERS: ['staff', 'public'] },
    { DATA: ['personal', 'sensitive'] },
    { API: ['yes'] },
  ],
  practice: 'Data is encrypted on its way and where it rests, backups included, with {{KEYS}}.',
  words: ['TLS', 'HTTPS', 'certificates', 'keys', 'KMS', 'at rest', 'in transit'],
  because: 'A stolen disk, a lost backup or a tapped network should give nobody anything to read.',
  costs: 'Whoever loses the keys loses the data, so the keys need a backup and an owner.',
  questions: [
    {
      key: 'KEYS',
      title: 'Keys',
      label: 'Whose keys?',
      default: 'provider',
      options: [
        { value: 'provider', label: 'the keys our provider manages', description: 'Ordinary data: nothing to run and nothing to lose.' },
        {
          value: 'own',
          label: 'keys of our own in a key management service',
          description: 'Sensitive data, a contract that asks for it, or a need to cut off access by revoking a key.',
        },
      ],
    },
  ],
  proposes: [
    { when: { DATA: ['sensitive'] }, answers: { KEYS: 'own' } },
  ],
  rules: [
    {
      id: 'on-the-way',
      label: 'Encrypted on its way',
      rule: '0 addresses that another machine can reach, inside the network too, answer without TLS or with a version below 1.2. A redirect to HTTPS is no answer.',
      measured: 'Scan every address the system answers on, for example with testssl.sh, after each deployment.',
      metrics: 'encryption.weak-addresses == 0',
      characteristic: 'security',
      trigger: 'deploy',
    },
    {
      id: 'at-rest',
      label: 'Encrypted where it rests',
      rule: '0 databases, disks, file stores and backups are unencrypted.',
      measured: 'Read the setting of each from the infrastructure code or from the provider, every night.',
      metrics: 'encryption.unencrypted-stores == 0',
      characteristic: 'security',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'OWASP Top 10: Cryptographic Failures', url: 'https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/' },
    { title: 'Mozilla: Server Side TLS', url: 'https://wiki.mozilla.org/Security/Server_Side_TLS' },
  ],
}

export default spec
