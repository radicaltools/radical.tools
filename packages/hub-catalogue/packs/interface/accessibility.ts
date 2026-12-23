import type { PackSpec } from '../../src/packSpec'
import { PAGES } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-accessibility',
  name: 'Accessibility',
  group: 'interface',
  concern: 'accessibility',
  trigger: PAGES,
  applyTo: 'target',
  why: 'anyone may need to use its pages, so how accessible they are has to be decided.',
  on: [
    { USERS: ['public'] },
  ],
  practice: 'Everyone can use our pages, with a keyboard or a screen reader too: they meet WCAG 2.2 AA. What does not today may stay for now, but the limit is today\'s number, and it only goes down.',
  words: ['a11y', 'WCAG', 'screen reader', 'keyboard', 'contrast', 'European Accessibility Act'],
  because: 'One person in six lives with a disability. In the EU the law requires it of many services for consumers.',
  costs: 'Every new component has to work without a mouse before it is done.',
  questions: [
    { key: 'VIOLATIONS', title: 'Violations', label: 'How many serious violations does a check find today? 0 in a new project', default: '0', number: true },
  ],
  rules: [
    {
      id: 'automated',
      label: 'No new serious violation',
      rule: 'The main pages have at most {{VIOLATIONS}} critical and serious violations, open dialogs and error messages included. The limit is lowered as they are repaired.',
      measured: 'Run axe-core on each page and state in the browser tests, and count what it finds.',
      metrics: 'a11y.violations <= {{VIOLATIONS}}',
      characteristic: 'interaction-capability',
      holistic: true,
    },
    {
      id: 'keyboard',
      label: 'The keyboard is enough',
      rule: 'Every main journey can be finished with the keyboard alone, and it is always visible where you are.',
      measured: 'A browser test goes through each journey without a mouse and checks that the focus can be seen.',
      tested: true,
      characteristic: 'interaction-capability',
      holistic: true,
    },
    {
      id: 'person',
      label: 'A person has tried it',
      rule: 'At least every 180 days a person goes through the main journeys with a screen reader and at 400% zoom.',
      measured: 'Record the date, the journeys and what was found. Tools find only part of the problems.',
      characteristic: 'interaction-capability',
      every: '180d',
      manual: true,
      holistic: true,
    },
  ],
  sources: [
    { title: 'WCAG 2.2', url: 'https://www.w3.org/TR/WCAG22/' },
    { title: 'European Accessibility Act, Directive (EU) 2019/882', url: 'https://eur-lex.europa.eu/eli/dir/2019/882/oj' },
  ],
}

export default spec
