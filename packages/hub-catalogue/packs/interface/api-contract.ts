import type { PackSpec } from '../../src/packSpec'
import { CALLED_FROM_OUTSIDE } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-api-contract',
  name: 'API contract',
  group: 'interface',
  concern: 'api-contract',
  formerly: ['api-evolution', 'api-style-guide', 'api-errors'],
  trigger: CALLED_FROM_OUTSIDE,
  applyTo: 'target',
  why: 'others build on its API, so how it may change has to be decided.',
  on: [
    { API: ['yes'] },
  ],
  practice: 'The API is described in a contract in the repository, and a change never breaks those who already call it. An old version works for {{MONTHS}} more months.',
  words: ['OpenAPI', 'Swagger', 'versioning', 'breaking change', 'backwards compatibility', 'REST', 'deprecation'],
  because: 'You cannot release your callers together with yourself. What breaks them breaks trust in the API.',
  costs: 'Old versions have to be kept alive, so a new version is a last resort.',
  questions: [
    { key: 'MONTHS', title: 'Notice', label: 'For how many months does an old version still work?', default: '6', number: true },
  ],
  rules: [
    {
      id: 'described',
      label: 'The contract is true',
      rule: 'Every operation is in the contract, and every answer, errors included, fits it.',
      measured: 'In the tests, check each request and answer against the contract, for example an OpenAPI file.',
      tested: true,
      characteristic: 'compatibility',
    },
    {
      id: 'compatible',
      label: 'No breaking change',
      rule: 'A pull request makes 0 breaking changes to a published version.',
      measured: 'Compare the contract with that of the main branch, with a tool that knows what breaks a caller, for example oasdiff or buf.',
      metrics: 'api.breaking-changes == 0',
      characteristic: 'compatibility',
    },
    {
      id: 'notice',
      label: 'Nobody is cut off early',
      rule: '0 versions are switched off sooner than {{MONTHS}} months after their callers were told.',
      measured: 'Keep the dates in the contract and compare them with what is deployed.',
      metrics: 'api.early-shutdowns == 0',
      characteristic: 'compatibility',
      trigger: 'release',
    },
  ],
  sources: [
    { title: 'OpenAPI Specification', url: 'https://spec.openapis.org/oas/latest.html' },
    { title: 'Google AIP-180: Backwards compatibility', url: 'https://google.aip.dev/180' },
  ],
}

export default spec
