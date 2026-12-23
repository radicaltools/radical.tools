import type { PackSpec } from '../../src/packSpec'
import { REACHED } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-authorization',
  name: 'Authorization',
  group: 'security',
  concern: 'authorization',
  formerly: ['tenant-isolation'],
  trigger: REACHED,
  applyTo: 'target',
  why: 'different people reach it, so who may see and change what has to be decided.',
  on: [
    // Not for a public site that keeps nothing about people: nobody signs in.
    { USERS: ['staff'] },
    { DATA: ['personal', 'sensitive'] },
    { API: ['yes'] },
  ],
  practice: 'The server decides at every operation what the caller may do, and refuses when no rule says yes. Everyone sees only {{OWN}}.',
  words: ['permissions', 'roles', 'RBAC', 'access control', 'tenant', 'multi-tenant', 'IDOR', '403'],
  because: 'Reading somebody else\'s record by changing a number in the address is an old flaw, and still one of the most common.',
  costs: 'Every new operation needs a rule before it works at all.',
  questions: [
    {
      key: 'OWN',
      title: 'Whose data',
      label: 'What may one person see?',
      default: 'own',
      options: [
        { value: 'own', label: 'what is theirs or their role allows', description: 'One organisation uses it, or people with accounts of their own.' },
        {
          value: 'customer',
          label: 'what belongs to their own organisation and their role allows',
          description: 'Several customer organisations share the same system.',
        },
      ],
    },
  ],
  rules: [
    {
      id: 'refused',
      label: 'No rule, no access',
      rule: 'An operation without a rule refuses everyone, and every role is refused what its rules do not allow.',
      measured: 'A test calls every operation as every role, and compares the answers with a table of who may do what.',
      tested: true,
      characteristic: 'security',
    },
    {
      id: 'others',
      label: 'Others\' data out of reach',
      rule: 'Asking by its id for a record the caller may not see is refused, and the answer does not say whether it exists.',
      measured: 'A test signs in as one person and asks for records that person may not see, in every operation that takes an id.',
      tested: true,
      characteristic: 'security',
    },
    {
      id: 'organisations',
      label: 'Customers are kept apart',
      when: { OWN: ['customer'] },
      rule: '0 records of one customer organisation appear in another\'s lists, searches, exports or reports.',
      measured: 'A test fills two organisations with marked records and looks for the marks of one while signed in to the other.',
      tested: true,
      characteristic: 'security',
      holistic: true,
    },
  ],
  sources: [
    { title: 'OWASP Top 10: Broken Access Control', url: 'https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/' },
    {
      title: 'OWASP API Security: Broken Object Level Authorization',
      url: 'https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/',
    },
  ],
}

export default spec
