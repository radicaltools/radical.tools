// The project profile: five questions about the project, asked once for the
// whole Hub. Every pack has one rule on their answers (`on` in its spec), and
// the build copies the questions and the rule into the pack
// (hub.concern.scope), so whoever reads a pack can say whether it is on. The
// answers are kept in the model's check.json (`profile`). ADR The Hub holds
// best practices, switched on by a project profile.

import type { ScopeQuestion } from '@radical/common/concernScope'
export { PROFILE_GROUP } from '@radical/common/concernScope'

export const PROFILE: ScopeQuestion[] = [
  {
    key: 'SIZE', title: 'Size', label: 'How large is the project?', default: 'small',
    options: [
      { value: 'prototype', label: 'a prototype', description: 'A trial or a demo, thrown away or rewritten later.', says: 'it is a prototype' },
      { value: 'small', label: 'one or two people', description: 'One or two people build it and know all of it.', says: 'one or two people build it', orMore: 'it is more than a prototype' },
      { value: 'team', label: 'one team', description: 'A team builds it, and people join and leave.', says: 'a team builds it', orMore: 'a team or more builds it' },
      { value: 'teams', label: 'several teams', description: 'Several teams change it at the same time.', says: 'several teams build it' },
    ],
  },
  {
    key: 'USERS', title: 'Users', label: 'Who uses it?', default: 'staff', guess: true,
    options: [
      { value: 'makers', label: 'only the people who build it', description: 'Nobody else signs in or depends on it.', says: 'only its makers use it' },
      { value: 'staff', label: 'only people in the organisation', description: 'Staff use it, from inside or signed in, and nobody else.', says: 'staff use it', orMore: 'anyone but its makers uses it' },
      { value: 'public', label: 'customers or anyone', description: 'Anyone from outside the organisation uses it, whether staff do too or not.', says: 'customers use it' },
    ],
  },
  {
    key: 'DATA', title: 'Data about people', label: 'What does it keep about people?', default: 'none', guess: true,
    options: [
      { value: 'none', label: 'nothing', description: 'At most the names its own staff sign in with.', says: 'it keeps nothing about people' },
      { value: 'personal', label: 'ordinary personal data', description: 'Names, addresses, phone numbers, orders.', says: 'it keeps personal data', orMore: 'it keeps data about people' },
      { value: 'sensitive', label: 'sensitive data', description: 'Health, money, children, or anything a leak of which does people real harm.', says: 'it keeps sensitive data' },
    ],
  },
  {
    key: 'API', title: 'Outside API', label: 'Does anyone outside call its API?', default: 'no',
    options: [
      { value: 'no', label: 'no', description: 'Only its own pages and apps call it.', says: 'nobody outside calls its API' },
      { value: 'yes', label: 'yes', description: 'Partners, customers or other teams build on it.', says: 'others call its API' },
    ],
  },
  {
    key: 'DOWNTIME', title: 'Downtime', label: 'How soon must it be back when it stops?', default: 'day',
    options: [
      { value: 'day', label: 'within a day', description: 'People wait or work around it.', says: 'it may be down for a day' },
      { value: 'hours', label: 'within hours', description: 'People cannot do their work or buy.', says: 'it must be back within hours', orMore: 'it must be back within hours' },
      { value: 'hour', label: 'within an hour', description: 'Safety, a contract or a lot of money is at stake.', says: 'it must be back within an hour' },
    ],
  },
]
