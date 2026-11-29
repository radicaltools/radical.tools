// UX: who uses the screens, whether law requires accessibility, and whether
// they are used on phones. Usability every screen deserves; accessibility is
// owed to consumers and where the law requires it (the European
// Accessibility Act for consumer services from 2025, public sector bodies);
// perceived performance on phones where people use them.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'ux',
  questions: [
    {
      key: 'USERS', label: 'Who uses its screens?', default: 'staff',
      hint: 'Consumers include people with disabilities and older devices the organisation does not choose.',
      options: [
        { value: 'staff', label: 'our staff', description: 'Only people who work for the organisation.' },
        { value: 'consumers', label: 'customers or the public', description: 'Customers, citizens or anyone else outside the organisation.' },
      ],
    },
    {
      key: 'ACCESSIBILITY_LAW', label: 'Does a law require it to be accessible?', default: 'no',
      hint: 'The European Accessibility Act covers consumer e-commerce and banking from June 2025; public bodies fall under the Web Accessibility Directive.',
      options: [
        { value: 'no', label: 'no', description: 'No accessibility law applies to it.' },
        { value: 'yes', label: 'yes', description: 'A public body, or a consumer service under the European Accessibility Act or a like law.' },
      ],
    },
    {
      key: 'MOBILE', label: 'Is it used on phones?', default: 'rarely',
      hint: 'Phones on slow networks make load time and responsiveness felt.',
      options: [
        { value: 'rarely', label: 'rarely', description: 'Mostly on desktop computers.' },
        { value: 'phones', label: 'often or mostly', description: 'Many people use it on phones or tablets.' },
      ],
    },
  ],
  packs: {
    'concern-usability': 'always',
    'concern-accessibility': [{ USERS: ['consumers'] }, { ACCESSIBILITY_LAW: ['yes'] }],
    'concern-mobile-performance': [{ MOBILE: ['phones'] }],
  },
}

export default scope
