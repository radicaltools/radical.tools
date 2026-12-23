import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-ci-cd',
  name: 'CI/CD',
  group: 'delivery',
  concern: 'ci-cd',
  formerly: ['ci-cd-pipeline', 'code-review-branching'],
  trigger: OWN_PARTS,
  why: 'people change this code, so what a change must pass before it lands has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
  ],
  practice: 'A change reaches the main branch only through a pull request, and only when {{APPROVE}}. The pipeline runs these checks on every pull request: build, tests, linter, static code analysis, dependency check, secret scan and radical check. Container images and infrastructure code are scanned too, where there are any.',
  words: ['pipeline', 'pull request', 'code review', 'merge', 'branch protection', 'continuous integration', 'tests', 'checks', 'quality gate', 'linter', 'static analysis', 'SAST', 'dependency check', 'secret scan', 'GitHub Actions'],
  because: 'What nobody checks breaks. A check people can skip, or do not wait for, is no check.',
  costs: 'No quick fix straight on main, not even a small one. The gate has to stay fast, or people will look for a way around it. How strict each check is, its own practice decides: Code quality, Dependencies, Secrets, Untrusted input.',
  questions: [
    {
      key: 'APPROVE',
      title: 'Approval',
      label: 'What does a change need before it is merged?',
      default: 'gate',
      options: [
        { value: 'gate', label: 'every check is green', description: 'One or two people build it.' },
        {
          value: 'person',
          label: 'every check is green and a second person has approved it',
          description: 'A team builds it: a second pair of eyes, and nobody is the only one who knows.',
        },
      ],
    },
    {
      key: 'HOST',
      title: 'Host',
      label: 'Where are the pull requests?',
      default: 'github',
      options: [
        { value: 'github', label: 'GitHub', description: 'Radical measures these rules itself, with its github-actions sensor.' },
        {
          value: 'other',
          label: 'GitLab, Azure DevOps or another host',
          description: 'You bring the sensor: a script that reads the same figures from your host.',
        },
      ],
    },
  ],
  proposes: [
    { when: { SIZE: ['team', 'teams'] }, answers: { APPROVE: 'person' } },
  ],
  rules: [
    {
      id: 'gate',
      label: 'Merge only through the gate',
      rule: 'The main branch takes no direct push. A pull request is merged only when all of these have run and are green: build, tests, linter, static code analysis, dependency check, secret scan and radical check.',
      measured: 'Count the required checks of the main branch on the host: at least 1. The count does not say what a check runs, so every 90 days a person looks that all seven run and that none of them can fail without stopping the merge, and records it.',
      characteristic: 'maintainability',
      trigger: 'nightly',
      sensor: { name: 'github-actions', metrics: 'ci.required-checks >= 1', when: { HOST: ['github'] } },
      confirmed: '90d',
    },
    {
      id: 'approval',
      label: 'A second person approves',
      when: { APPROVE: ['person'] },
      rule: 'Nobody merges a change that only its author has read.',
      measured: 'Read from the host how many approvals the main branch requires: at least 1, and not from the author.',
      characteristic: 'maintainability',
      trigger: 'nightly',
      sensor: { name: 'github-actions', metrics: 'ci.required-reviews >= 1', when: { HOST: ['github'] } },
    },
    {
      id: 'fast',
      label: 'An answer in ten minutes',
      rule: '9 of 10 pull requests know within 10 minutes whether they are green.',
      measured: 'The time from the push to the last check, over the pull requests of the last 30 days.',
      characteristic: 'maintainability',
      trigger: 'nightly',
      sensor: { name: 'github-actions', metrics: 'ci.pr.duration.p90 <= 10 min', when: { HOST: ['github'] } },
    },
  ],
  sources: [
    { title: 'Continuous Integration, Martin Fowler', url: 'https://martinfowler.com/articles/continuousIntegration.html' },
    { title: 'DORA: Trunk-based development', url: 'https://dora.dev/capabilities/trunk-based-development/' },
  ],
}

export default spec
