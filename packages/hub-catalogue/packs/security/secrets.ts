import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-secrets',
  name: 'Secrets',
  group: 'security',
  concern: 'secrets',
  trigger: OWN_PARTS,
  why: 'it needs passwords or keys to reach other things, so where they are kept has to be decided.',
  on: 'always',
  practice: 'No password, key or token is in the repository. The program gets them when it starts, from {{STORE}}.',
  words: ['passwords', 'API keys', 'tokens', 'credentials', 'vault', 'environment variables', 'rotation'],
  because: 'A repository is copied to every laptop and never forgets. A secret in it is known to everyone who has ever had a copy.',
  costs: 'A secret that did get in has to be replaced; deleting the line is not enough.',
  questions: [
    {
      key: 'STORE',
      title: 'Store',
      label: 'Where are they kept?',
      default: 'platform',
      options: [
        { value: 'platform', label: 'the settings of the platform it runs on', description: 'One system on one platform, with few secrets.' },
        {
          value: 'manager',
          label: 'a secret manager',
          description: 'Several systems or teams, or a need to see who read what and to replace secrets by themselves.',
        },
      ],
    },
  ],
  proposes: [
    { when: { SIZE: ['teams'] }, answers: { STORE: 'manager' } },
  ],
  rules: [
    {
      id: 'repository',
      label: 'No secret in the repository',
      rule: 'There are 0 secrets in the files and in the history of the repository.',
      measured: 'Scan every pull request, and the whole history once, with a secret scanner, for example gitleaks or TruffleHog. Without a script, where it writes SARIF: radical sense sarif <file> --metric secrets.found=findings.',
      metrics: 'secrets.found == 0',
      characteristic: 'security',
    },
    {
      id: 'own-secrets',
      label: 'Each environment has its own',
      rule: '0 secrets are shared between production and any other environment.',
      measured: 'Compare the fingerprints of the values, never the values themselves, between the environments.',
      metrics: 'secrets.shared == 0',
      characteristic: 'security',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'OWASP Secrets Management Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
    { title: 'The Twelve-Factor App: Config', url: 'https://12factor.net/config' },
  ],
}

export default spec
