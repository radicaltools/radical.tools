import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-code-quality',
  name: 'Code quality',
  group: 'delivery',
  concern: 'code-quality',
  formerly: ['code-quality-gate', 'code-style', 'technical-debt'],
  trigger: OWN_PARTS,
  why: 'this code will be read and changed for years, so what counts as clean has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
  ],
  practice: 'A tool, not a reviewer, decides whether code is clean. What breaks the rules today may stay for now, but the limit is today\'s number, and it only goes down.',
  words: ['lint', 'linter', 'static analysis', 'complexity', 'clean code', 'technical debt', 'code style'],
  because: 'People argue about style and tire of repeating it. A tool says the same thing every time, before anyone reads the code.',
  costs: 'The rules have to be agreed once, and a rule nobody believes in has to go.',
  questions: [
    { key: 'ERRORS', title: 'Linter errors', label: 'How many linter errors are there today? 0 in a new project', default: '0', number: true },
    { key: 'COMPLEX', title: 'Complexity', label: 'How many functions are over the complexity limit today?', default: '0', number: true },
  ],
  rules: [
    {
      id: 'lint',
      label: 'No new linter error',
      rule: 'There are at most {{ERRORS}} linter errors. The limit is lowered as they are repaired.',
      measured: 'Count the errors of the language\'s usual linter, with the rules kept in the repository. Without a script, where the linter writes SARIF: radical sense sarif <file> --metric code.linter-errors=errors.',
      metrics: 'code.linter-errors <= {{ERRORS}}',
      characteristic: 'maintainability',
    },
    {
      id: 'complexity',
      label: 'Functions stay small',
      rule: 'At most {{COMPLEX}} functions have a cyclomatic complexity over 15. The limit is lowered as they are split.',
      measured: 'Count the functions over 15 with the linter or a complexity tool. Without a script, where the linter writes SARIF: radical sense sarif <file> --metric code.complex-functions=rule:<its rule\'s id>.',
      metrics: 'code.complex-functions <= {{COMPLEX}}',
      characteristic: 'maintainability',
    },
  ],
  sources: [
    { title: 'Google Engineering Practices: Code Review', url: 'https://google.github.io/eng-practices/review/' },
    { title: 'ISO/IEC 25010, Maintainability', url: 'https://iso25000.com/index.php/en/iso-25000-standards/iso-25010' },
  ],
}

export default spec
