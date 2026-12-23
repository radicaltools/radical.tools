import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

// An empty place for the team's own choice: the pack names no technology, not even as an example.
const spec: PackSpec = {
  id: 'concern-technology-stack',
  name: 'Technology stack',
  group: 'delivery',
  concern: 'technology-stack',
  formerly: ['backend-stack', 'frontend-stack'],
  trigger: OWN_PARTS,
  why: 'it is built with something, so what that is, and why, has to be written down.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
  ],
  practice: [
    'The system is built on:\n',
    '- **Frontend:** {{FRONTEND}}',
    '- **Backend:** {{BACKEND}}',
    '- **Database:** {{DATABASE}}',
    '- **Communication:** {{COMMUNICATION}}',
    '- **Infrastructure:** {{INFRASTRUCTURE}}',
    '- **Other:** {{OTHER}}\n',
    'The reason: {{WHY}}.\n',
    'Something new comes in only when this decision is changed first.',
  ].join('\n'),
  summary: 'The team writes down what the system is built on, part by part, and why. The Hub names no technology. Something new comes in only when this decision is changed first.',
  words: ['tech stack', 'technology', 'language', 'framework', 'frontend', 'backend', 'database', 'queue', 'infrastructure', 'platform', 'runtime', 'hosting', 'cloud', 'versions', 'end of life'],
  because: 'Each language, framework, database and platform is one more thing to learn, patch and pay for. Without a written reason nobody knows later whether it still holds.',
  costs: 'Trying something new takes a written reason first. The list has to be kept up to date.',
  questions: [
    // One for each part of the system; one it does not have is answered with "none".
    {
      key: 'FRONTEND',
      title: 'Frontend',
      label: 'What is the frontend built with?',
      hint: 'Languages and frameworks with versions, separated by commas, or none',
      blank: 'not chosen yet',
    },
    {
      key: 'BACKEND',
      title: 'Backend',
      label: 'What is the backend built with?',
      hint: 'Languages, runtime and frameworks with versions, or none',
      blank: 'not chosen yet',
    },
    {
      key: 'DATABASE',
      title: 'Database',
      label: 'Where is the data kept?',
      hint: 'Databases, caches and file stores with versions, or none',
      blank: 'not chosen yet',
    },
    {
      key: 'COMMUNICATION',
      title: 'Communication',
      label: 'How do the parts talk to each other?',
      hint: 'Kinds of API, protocols, queues and message formats, or none',
      blank: 'not chosen yet',
    },
    {
      key: 'INFRASTRUCTURE',
      title: 'Infrastructure',
      label: 'What does it run on?',
      hint: 'Hosting, containers, and the tools that set it up and deliver it',
      blank: 'not chosen yet',
    },
    {
      key: 'OTHER',
      title: 'Other',
      label: 'What else is it built on?',
      hint: 'Optional: what fits none of the above, such as build tools, monitoring or outside services',
      blank: 'nothing else',
      optional: true,
    },
    {
      key: 'WHY',
      title: 'Reason',
      label: 'Why this stack?',
      hint: 'What decided it, and what you turned down',
      blank: 'not written down yet',
    },
  ],
  rules: [
    {
      id: 'listed',
      label: 'Nothing outside the list',
      rule: '0 technologies are in use, in any part of the system, that this decision does not name.',
      measured: 'Read what is in use from the package files, the container images and the infrastructure code, and count what the decision does not name. Small libraries do not count; what the code is built around does.',
      metrics: 'stack.unlisted == 0',
      characteristic: 'maintainability',
    },
    {
      id: 'supported',
      label: 'Versions still supported',
      rule: '0 of them run in a version its maker no longer supports.',
      measured: 'Compare the versions in use with the end-of-support dates their makers publish, and count those past the date. A list such as endoflife.date holds most of them.',
      metrics: 'stack.unsupported == 0',
      characteristic: 'maintainability',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'Choose Boring Technology, Dan McKinley', url: 'https://boringtechnology.club/' },
    { title: 'endoflife.date: end-of-support dates', url: 'https://endoflife.date/' },
  ],
}

export default spec
