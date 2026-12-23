import type { PackSpec } from '../../src/packSpec'
import { REACHED } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-performance',
  name: 'Performance',
  group: 'operations',
  concern: 'performance',
  formerly: ['mobile-performance', 'capacity'],
  trigger: REACHED,
  applyTo: 'target',
  why: 'people or other systems wait for its answers, so how fast is fast enough has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'], USERS: ['public'] },
    { SIZE: ['small', 'team', 'teams'], API: ['yes'] },
  ],
  practice: 'We keep a speed limit for {{PAGES}}, and notice when it is broken. 95 of 100 API responses take at most {{API_MS}} ms.',
  words: ['speed', 'response time', 'latency', 'Web Vitals', 'LCP', 'INP', 'CLS', 'Lighthouse', 'load test'],
  because: 'People leave slow pages. Speed is lost a little with every change, and nobody notices until it is gone.',
  costs: 'Some features have to wait for a faster way to build them.',
  questions: [
    { key: 'API_MS', title: 'API', label: 'Within how many milliseconds does the API answer?', default: '300', number: true },
    {
      key: 'PAGES',
      title: 'Pages',
      label: 'What has a speed limit?',
      default: 'yes',
      options: [
        { value: 'yes', label: 'the API and the pages, by their Web Vitals', description: 'People open its pages: a website or a web application.' },
        { value: 'no', label: 'the API alone', description: 'Programs call it; nobody opens a page of it.' },
      ],
    },
  ],
  rules: [
    {
      id: 'api',
      label: 'The API answers in time',
      rule: '95 of 100 requests are answered within {{API_MS}} ms, counted over a day of real traffic.',
      measured: 'Read the 95th percentile of the response time from the entry point. Before there is traffic, from a load test at the usual load.',
      metrics: 'api.response-time.p95 <= {{API_MS}} ms',
      characteristic: 'performance-efficiency',
      trigger: 'nightly',
      holistic: true,
    },
    {
      id: 'web-vitals',
      label: 'Good Web Vitals',
      when: { PAGES: ['yes'] },
      rule: 'For 75 of 100 visits the main content shows within 2.5 s (LCP), a tap is answered within 200 ms (INP), and the page shifts by at most 0.1 (CLS).',
      measured: 'Collect the three from real visits, for example with the web-vitals library, phones and computers apart.',
      metrics: 'web.field.lcp.p75 <= 2.5 s\nweb.field.inp.p75 <= 200 ms\nweb.field.cls.p75 <= 0.1',
      characteristic: 'performance-efficiency',
      trigger: 'nightly',
      holistic: true,
    },
    {
      id: 'not-slower',
      label: 'Fast before the merge',
      when: { PAGES: ['yes'] },
      rule: 'In the lab, on a phone, the main content of every main page shows within 2.5 s, and the page shifts by at most 0.1.',
      measured: 'Run Lighthouse as a phone, three times on each main page, on every pull request.',
      characteristic: 'performance-efficiency',
      sensor: { name: 'lighthouse', metrics: 'web.lab.lcp.max{device=mobile} <= 2.5 s\nweb.lab.cls.max{device=mobile} <= 0.1' },
    },
  ],
  sources: [
    { title: 'Web Vitals', url: 'https://web.dev/articles/vitals' },
    { title: 'Google SRE Workbook: Implementing SLOs', url: 'https://sre.google/workbook/implementing-slos/' },
  ],
}

export default spec
