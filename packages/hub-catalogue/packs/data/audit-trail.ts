import type { PackSpec } from '../../src/packSpec'
import { OWN_PARTS } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-audit-trail',
  name: 'Audit trail',
  group: 'data',
  concern: 'audit-trail',
  trigger: OWN_PARTS,
  why: 'it handles sensitive data, so what is recorded about who touched it has to be decided.',
  on: [
    { DATA: ['sensitive'] },
  ],
  practice: 'We can say who did what and when for {{EVENTS}}, and nobody can change that record. It is kept for {{MONTHS}} months.',
  words: ['audit log', 'logging', 'history', 'compliance', 'who changed what'],
  because: 'After an incident the first question is who saw or changed what. Without a record there is no answer.',
  costs: 'The record is itself sensitive and it grows, so it needs its own access and its own end.',
  questions: [
    {
      key: 'EVENTS',
      title: 'What',
      label: 'What is recorded?',
      default: 'signing in and failing to, reading sensitive data, and changing data or permissions',
    },
    { key: 'MONTHS', title: 'How long', label: 'For how many months is it kept?', default: '12', number: true },
  ],
  rules: [
    {
      id: 'recorded',
      label: 'Every event leaves a record',
      rule: 'Each of these leaves 1 record with who, what, when and from where: {{EVENTS}}.',
      measured: 'A test does each of them once and reads the trail.',
      tested: true,
      characteristic: 'security',
    },
    {
      id: 'unchangeable',
      label: 'Nobody can change it',
      rule: 'The application\'s account and its administrators can add a record, but not change one, nor delete one younger than {{MONTHS}} months.',
      measured: 'A test tries to change and to delete a record with each of those accounts, and expects a refusal. It also reads that nothing removes records earlier.',
      tested: true,
      characteristic: 'security',
    },
    {
      id: 'no-secrets',
      label: 'No secret in it',
      rule: 'The trail holds 0 passwords, tokens or sensitive values: it names the record, not its content.',
      measured: 'Scan a day of the trail for the patterns of secrets and of sensitive fields.',
      metrics: 'audit.sensitive-values == 0',
      characteristic: 'security',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'OWASP Logging Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html' },
    {
      title: 'OWASP Top 10: Security Logging and Alerting Failures',
      url: 'https://top10.owasp.org/2025/A09_2025-Security_Logging_and_Alerting_Failures/',
    },
  ],
}

export default spec
