import type { PackSpec } from '../../src/packSpec'
import { REACHED } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-untrusted-input',
  name: 'Untrusted input',
  group: 'security',
  concern: 'untrusted-input',
  formerly: ['secure-coding', 'rate-limiting'],
  trigger: REACHED,
  applyTo: 'target',
  why: 'people or other systems can send it anything, as often as they like, so what it accepts has to be decided.',
  on: [
    { USERS: ['staff', 'public'] },
    { DATA: ['personal', 'sensitive'] },
    { API: ['yes'] },
  ],
  practice: 'Nothing that comes from outside is trusted: its shape is checked before it is used, and nobody may send more than {{LIMIT}} requests a minute.',
  words: ['injection', 'SQL injection', 'XSS', 'validation', 'rate limit', 'brute force', '429'],
  because: 'Attacks arrive as ordinary input. Most of them are stopped by checking the shape, and the rest by not allowing endless tries.',
  costs: 'A strict shape refuses some honest mistakes, so the answer has to say what was wrong.',
  questions: [
    { key: 'LIMIT', title: 'Limit', label: 'How many requests a minute may one caller send?', default: '100', number: true },
  ],
  rules: [
    {
      id: 'injection',
      label: 'No way to inject',
      rule: 'Static analysis finds 0 serious places where input reaches a query, a command, a file path or a page unescaped.',
      measured: 'Count the findings of a security analyser on every pull request, for example CodeQL or Semgrep. Without a script, from the SARIF it writes: radical sense sarif <file> --metric input.injection-findings=security.',
      metrics: 'input.injection-findings == 0',
      characteristic: 'security',
    },
    {
      id: 'shape',
      label: 'Wrong shape refused',
      rule: 'Input that does not fit the declared shape is refused with a 400 or a 422 before any of it is used.',
      measured: 'A test sends each operation missing, oversized and wrongly typed input, and checks that nothing was stored.',
      tested: true,
      characteristic: 'security',
    },
    {
      id: 'limit',
      label: 'No endless tries',
      rule: 'Over {{LIMIT}} requests a minute, files such as images aside, the caller gets a 429. Where people sign in, the next tries after 5 failed ones in 15 minutes are slowed down.',
      measured: 'A test sends one request over the limit and, where people sign in, a sixth wrong password.',
      tested: true,
      characteristic: 'security',
      holistic: true,
    },
  ],
  sources: [
    { title: 'OWASP Top 10: Injection', url: 'https://top10.owasp.org/2025/A05_2025-Injection/' },
    { title: 'OWASP Input Validation Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html' },
  ],
}

export default spec
