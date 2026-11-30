// Security: who can reach the system, what its data is worth to an attacker,
// whether customer organisations share it, and who looks after security.
// Grounded in Microsoft SDL's risk questions (who reaches it, anonymous
// users), FIPS 199 / ISO 27001 A.5.12 / GDPR Art. 9 (what a leak harms), the
// AWS SaaS Lens (silo, pool), and CIS Controls v8.1 Implementation Groups.
import type { GroupScope } from './types'

const scope: GroupScope = {
  group: 'security',
  questions: [
    {
      key: 'EXPOSURE', label: 'Who can reach it?', default: 'customers',
      hint: 'The more strangers can reach it, the more attacks it meets that need no inside knowledge (Microsoft SDL asks this first).',
      options: [
        { value: 'staff', label: 'only our own staff', description: 'An internal system: everyone who reaches it works for the organisation that runs it, from its network or with its accounts.' },
        { value: 'customers', label: 'our customers and staff', description: 'People who come to us for a service (to book, order, pay, look something up) and our staff; there is no open sign-up, community or API for strangers.' },
        { value: 'public', label: 'anyone, at scale', description: 'Open sign-up, a public API, content anyone can post, or so many users that bots and automated abuse come with them.' },
      ],
    },
    {
      key: 'DATA', label: 'What would a leak of its data harm?', default: 'ordinary',
      hint: 'The most sensitive data it keeps decides (FIPS 199 confidentiality; GDPR Art. 9 for special categories).',
      options: [
        { value: 'none', label: 'nothing: nothing private', description: 'Public information only, and staff sign-in.' },
        { value: 'ordinary', label: 'little: ordinary personal or business data', description: 'Names, e-mail addresses, orders, ordinary business documents: a leak is unpleasant, not ruinous.' },
        { value: 'confidential', label: 'a lot: confidential data', description: 'Financial or account data, identity numbers, location, private messages, trade secrets or customer lists: a leak seriously harms people or the business.' },
        { value: 'special', label: 'people deeply: special categories', description: 'Health, biometrics, genetic data, religion, politics, sexual orientation, union membership, criminal records, or children\'s data (GDPR Art. 9 and 10).' },
      ],
    },
    {
      key: 'TENANCY', label: 'How many customer organisations does one running copy serve?', default: 'one',
      hint: 'Several organisations in one deployment means one missed filter shows one customer another\'s data (AWS SaaS Lens).',
      options: [
        { value: 'one', label: 'one organisation', description: 'It serves one organisation (a shop, a company, a public body), however many people use it.' },
        { value: 'shared', label: 'several, sharing', description: 'Several customer organisations (tenants) share the same deployment and data stores, kept apart by the software.' },
        { value: 'separate', label: 'several, each its own', description: 'Several customer organisations, each with its own database or its own copy of the system.' },
      ],
    },
    {
      key: 'CAPACITY', label: 'Who looks after its IT and security?', default: 'ig1',
      hint: 'What an organisation can run decides how much security practice it can keep up (CIS Controls Implementation Groups 1 to 3).',
      options: [
        { value: 'ig1', label: 'the people who build it', description: 'A few people who build it; nobody works on IT or security full time (CIS IG1).' },
        { value: 'ig2', label: 'people who run IT', description: 'There are people whose job includes running and protecting the infrastructure; several departments rely on it (CIS IG2).' },
        { value: 'ig3', label: 'security specialists', description: 'A security team or specialists of their own (security operations, penetration testers), under regulators\' eyes (CIS IG3).' },
      ],
    },
  ],
  packs: {
    'concern-authentication': 'always',
    'concern-authorization': 'always',
    'concern-encryption': 'always',
    'concern-secrets': 'always',
    'concern-rate-limiting': [{ EXPOSURE: ['public'] }],
    'concern-secure-coding': [{ EXPOSURE: ['public'] }, { DATA: ['confidential', 'special'] }, { CAPACITY: ['ig2', 'ig3'] }],
    'concern-secure-development': [{ CAPACITY: ['ig3'] }, { CAPACITY: ['ig2'], DATA: ['special'] }],
    'concern-security-detection': [{ CAPACITY: ['ig2', 'ig3'], DATA: ['confidential', 'special'] }, { CAPACITY: ['ig2', 'ig3'], EXPOSURE: ['public'] }],
    'concern-supply-chain': [{ CAPACITY: ['ig2', 'ig3'] }, { DATA: ['special'] }],
    'concern-tenant-isolation': [{ TENANCY: ['shared', 'separate'] }],
    'concern-threat-modelling': [{ DATA: ['confidential', 'special'] }, { EXPOSURE: ['public'], CAPACITY: ['ig2', 'ig3'] }],
  },
}

export default scope
