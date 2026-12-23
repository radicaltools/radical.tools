import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-dependencies',
  name: 'Dependencies',
  group: 'delivery',
  concern: 'dependencies',
  formerly: ['dependency-hygiene', 'supply-chain'],
  trigger: OWN_PARTS,
  why: 'it is built from code others wrote, so how that code is kept safe has to be decided.',
  on: 'always',
  practice: 'Every version we build with is pinned, and a dependency with a known serious vulnerability is replaced within {{DAYS}} days of the fix.',
  words: ['supply chain', 'vulnerabilities', 'CVE', 'lock file', 'packages', 'libraries', 'updates', 'SBOM'],
  because: 'Most of the code we ship is not ours. A version that changes by itself, or stays old, brings in what nobody has read.',
  costs: 'Updates come every week, and they need tests good enough to trust them.',
  questions: [
    { key: 'DAYS', title: 'Deadline', label: 'Within how many days is a fixed vulnerability patched?', default: '14', number: true },
  ],
  rules: [
    {
      id: 'pinned',
      label: 'Versions are pinned',
      rule: '0 dependencies are installed in another version than the lock file in the repository says.',
      measured: 'Run the package manager\'s frozen install in the pipeline, for example npm ci or go build -mod=readonly, and count what is missing from the lock file or differs from it.',
      metrics: 'dependencies.unpinned == 0',
      characteristic: 'security',
    },
    {
      id: 'vulnerable',
      label: 'No old vulnerability',
      rule: '0 dependencies have a critical or high vulnerability whose fix is older than {{DAYS}} days.',
      measured: 'Count them every night with a scanner that reads the lock file, for example OSV-Scanner, Trivy or the package manager\'s audit.',
      metrics: 'dependencies.overdue-fixes == 0',
      characteristic: 'security',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'OWASP Top 10: Software Supply Chain Failures', url: 'https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/' },
    { title: 'SLSA', url: 'https://slsa.dev/' },
  ],
}

export default spec
