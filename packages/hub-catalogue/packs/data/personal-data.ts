import type { PackSpec } from '../../src/packSpec'
import { OWN_STORES } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-personal-data',
  name: 'Personal data',
  group: 'data',
  concern: 'personal-data',
  formerly: ['retention', 'data-classification'],
  trigger: OWN_STORES,
  why: 'it keeps data about people, so what is kept, where and for how long has to be decided.',
  on: [
    { DATA: ['personal', 'sensitive'] },
  ],
  practice: 'We know which fields hold data about people, and why. We keep them in {{REGION}}, erase them after {{MONTHS}} months without use, and can erase a person everywhere.',
  words: ['GDPR', 'privacy', 'PII', 'retention', 'erasure', 'right to be forgotten', 'data residency'],
  because: 'You can\'t erase, export or protect data you don\'t know you have.',
  costs: 'Every new field about a person needs a purpose first. This is not the whole GDPR: breach notices, consent and impact assessments are people\'s work.',
  questions: [
    {
      key: 'REGION',
      title: 'Where',
      label: 'Where may the data be kept?',
      default: 'eu',
      options: [
        { value: 'eu', label: 'the EU/EEA only', description: 'The simplest answer to give a customer or an auditor.' },
        {
          value: 'adequate',
          label: 'the EU/EEA and countries the EU finds adequate',
          description: 'You need a supplier from the UK, Switzerland, Japan or another country on the Commission\'s list.',
        },
        {
          value: 'listed',
          label: 'the countries on our own list',
          description: 'EU law does not bind you, or a lawyer has settled more countries. Keep the list in the repository.',
        },
      ],
    },
    { key: 'MONTHS', title: 'How long', label: 'After how many months without use is it erased?', default: '24', number: true },
  ],
  rules: [
    {
      id: 'listed',
      label: 'Every field is on the list',
      rule: '0 fields hold data about people without a purpose and a time to keep them.',
      measured: 'Compare the database schema with the list kept beside it, on every pull request that changes either.',
      metrics: 'personal-data.unlisted-fields == 0',
      characteristic: 'security',
    },
    {
      id: 'erased',
      label: 'Erased everywhere',
      rule: '0 people are still in a database, log or export 30 days after they asked to be erased, or after {{MONTHS}} months without use, except what the law says to keep.',
      measured: 'Every night, count the people past either date who are still found in a store, and the requests older than 30 days that are still open. Keep a made-up person among the erased, so that the search itself is tried. After a restore, erase again everyone erased since that backup: keep the list of their ids apart from it.',
      metrics: 'personal-data.overdue-erasures == 0',
      characteristic: 'security',
      trigger: 'nightly',
      holistic: true,
    },
    {
      id: 'region',
      label: 'Kept where decided',
      rule: '0 databases, backups or suppliers with this data are outside {{REGION}}.',
      measured: 'Read the regions from the infrastructure code, and the countries from the list of suppliers.',
      metrics: 'personal-data.outside-region == 0',
      characteristic: 'security',
    },
  ],
  sources: [
    { title: 'GDPR, Articles 5, 17, 30 and 44 to 46', url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj' },
    { title: 'EDPB: Data protection guide for small business', url: 'https://www.edpb.europa.eu/sme_en' },
  ],
}

export default spec
