import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-tests',
  name: 'Tests',
  group: 'delivery',
  concern: 'tests',
  formerly: ['test-strategy'],
  trigger: OWN_PARTS,
  why: 'people change this code, so what shows that it still works has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
  ],
  practice: 'A change brings the tests for what it adds, and every main journey has a test that goes all the way through it. A test that passes one time and fails the next is repaired or removed.',
  words: ['unit tests', 'integration tests', 'end-to-end', 'e2e', 'coverage', 'regression', 'test pyramid', 'flaky', 'TDD'],
  because: 'Without tests a green gate says only that the code compiles. People stop changing what they are afraid to break.',
  costs: 'Tests are code too: they take time to write and to keep. Coverage says what was run, not that the result was checked.',
  questions: [
    { key: 'COVERAGE', title: 'Coverage', label: 'What share of changed lines do tests have to run (percent)?', default: '80', number: true },
  ],
  rules: [
    {
      id: 'changed',
      label: 'New code is tested',
      rule: 'Tests run at least {{COVERAGE}}% of the lines a pull request adds or changes. Old code is not counted.',
      measured: 'Compare the coverage report of the tests with the lines of the pull request, for example with diff-cover or a coverage service.',
      metrics: 'tests.changed-lines-covered >= {{COVERAGE}} %',
      characteristic: 'maintainability',
    },
    {
      id: 'journeys',
      label: 'Main journeys are tested',
      rule: 'Each main journey, such as signing in or paying, has a test that goes through the running system the way a person does.',
      measured: 'The tests themselves: one for each journey, bound to this rule.',
      tested: true,
      characteristic: 'functional-suitability',
      holistic: true,
    },
    {
      id: 'steady',
      label: 'No test by chance',
      rule: '0 tests both passed and failed on the same code in the last 30 days.',
      measured: 'Read the reports of the pipeline\'s runs and count the tests with two results for one commit, repeated runs included.',
      metrics: 'tests.flaky == 0',
      characteristic: 'maintainability',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'Martin Fowler: The Practical Test Pyramid', url: 'https://martinfowler.com/articles/practical-test-pyramid.html' },
    { title: 'Google Testing Blog: Code Coverage Best Practices', url: 'https://testing.googleblog.com/2020/08/code-coverage-best-practices.html' },
  ],
}

export default spec
