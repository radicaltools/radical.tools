// Compliance: the data kept about people and the law the system falls under.
// Grounded in GDPR Art. 9 and 10 and the WP248 criteria for high-risk
// processing, and in the scope rules of PCI DSS (card numbers on one's own
// pages), DORA Art. 2 (EU financial entities and their ICT suppliers), HIPAA
// and NIS2 (essential and important sectors, 50+ staff or €10M+ turnover).
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'compliance',
  questions: [
    {
      key: 'PERSONAL', label: 'What does it keep about people?', default: 'ordinary',
      hint: 'Any personal data brings the GDPR\'s duties; special categories or children bring more (Art. 9, WP248).',
      options: [
        { value: 'none', label: 'nothing about people', description: 'No personal data beyond staff sign-in.' },
        { value: 'ordinary', label: 'ordinary personal data', description: 'Names, e-mail addresses, phone numbers, orders, accounts.' },
        { value: 'special', label: 'special categories or children', description: 'Health, biometrics, genetic data, religion, politics, sexual orientation, union membership, criminal records, or data about children (GDPR Art. 9 and 10).' },
      ],
    },
    {
      key: 'REGULATION', label: 'Which law or standard binds it most?', default: 'none',
      hint: 'Pick the most binding one; a lawyer settles the exceptions. This only says which packs to consider.',
      options: [
        { value: 'none', label: 'none beyond the GDPR', description: 'No sector law or payment standard applies.' },
        { value: 'cards', label: 'card numbers on our own pages', description: 'Card numbers are typed into pages we serve (PCI DSS beyond SAQ A); with a payment provider\'s hosted page or iframe, pick none.' },
        { value: 'finance', label: 'EU financial services', description: 'A bank, payment or e-money institution, investment firm, crypto-asset provider, insurer or pension fund in the EU, or an ICT supplier to one (DORA).' },
        { value: 'health', label: 'health records', description: 'Patient or health records, or a supplier to a health provider or plan (HIPAA in the US).' },
        { value: 'essential', label: 'an essential sector', description: 'Energy, transport, water, health, digital infrastructure, managed IT or security services, public administration, manufacturing, food and the like, with 50+ staff or €10M+ turnover (NIS2).' },
      ],
    },
  ],
  packs: {
    'concern-personal-data': [{ PERSONAL: ['ordinary', 'special'] }],
    'concern-retention': [{ PERSONAL: ['ordinary', 'special'] }],
    'concern-audit-trail': [{ PERSONAL: ['special'] }, { REGULATION: ['cards', 'finance', 'health', 'essential'] }],
    'concern-data-classification': [{ PERSONAL: ['special'] }, { REGULATION: ['cards', 'finance', 'health', 'essential'] }],
    'concern-eu-dora': [{ REGULATION: ['finance'] }],
  },
}

export default scope
