import type { PackSpec } from '../../src/packSpec'
import { PAGES } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-usability',
  name: 'Usability',
  group: 'interface',
  concern: 'usability',
  trigger: PAGES,
  applyTo: 'target',
  why: 'people use its pages without training, so how they find their way has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'], USERS: ['public'] },
  ],
  practice: 'People reach their goal without training. Every page works the same way: one navigation, one name for each thing, and errors that say what to do. The main tasks are tried by {{WHO}}.',
  words: ['UX', 'navigation', 'links', 'user testing', 'error messages', 'heuristics', 'ISO 9241'],
  because: 'Customers do not read a manual: when they get lost, they leave. The people who built it cannot see where that happens.',
  costs: 'A few hours with people for each larger change, and time to fix what they stumble on.',
  questions: [
    {
      key: 'WHO',
      title: 'Who tries it',
      label: 'Who tries the main tasks before customers do?',
      default: 'users',
      options: [
        { value: 'users', label: 'people like our users, who have not seen it before', description: 'Five of them find most of the problems.' },
        { value: 'colleagues', label: 'colleagues who did not build it', description: 'Quicker to arrange; they know the business, so they miss some of what confuses a customer.' },
      ],
    },
  ],
  rules: [
    {
      id: 'tasks',
      label: 'New people manage alone',
      rule: 'At least 4 of 5 people who see the product for the first time finish each main task without help.',
      measured: 'At least every 180 days, watch five people do the main tasks. Record the date, who finished what, and where they got stuck.',
      characteristic: 'interaction-capability',
      every: '180d',
      manual: true,
      holistic: true,
    },
    {
      id: 'navigation',
      label: 'One navigation, clear links',
      rule: 'The navigation is the same on every page. A link\'s name says where it goes, and the content of a page does not link to the same place twice.',
      measured: 'A browser test reads the main pages and counts navigations that differ, links named only "here" or "more", and places linked more than once.',
      tested: true,
      characteristic: 'interaction-capability',
      holistic: true,
    },
    {
      id: 'errors',
      label: 'Errors help',
      rule: 'Every error message says what went wrong and what to do next, and nothing people have typed is lost.',
      measured: 'A browser test sends each main form empty and with wrong values, then checks the message at the field and that the values are still there.',
      tested: true,
      characteristic: 'interaction-capability',
      holistic: true,
    },
  ],
  sources: [
    { title: 'ISO 9241-110:2020, Interaction principles', url: 'https://www.iso.org/standard/75258.html' },
    { title: 'Nielsen Norman Group, 10 Usability Heuristics', url: 'https://www.nngroup.com/articles/ten-usability-heuristics/' },
  ],
}

export default spec
