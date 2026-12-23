import type { PackSpec } from '../../src/packSpec'
import { OWN_STORES } from '../../triggers'

const spec: PackSpec = {
  id: 'concern-backup-recovery',
  name: 'Backup and recovery',
  group: 'data',
  concern: 'backup-recovery',
  trigger: OWN_STORES,
  why: 'it keeps data people would miss, so how that data is brought back has to be decided.',
  on: [
    { SIZE: ['small', 'team', 'teams'] },
    { DATA: ['personal', 'sensitive'] },
    { DOWNTIME: ['hours', 'hour'] },
  ],
  practice: 'After a loss we have the data back within {{RESTORE}} hours, and lose at most the last {{LOSS}} hours of it.',
  words: ['backups', 'restore', 'disaster recovery', 'RPO', 'RTO', 'data loss'],
  because: 'A backup nobody has restored is a hope. Most teams find out that it does not work on the day they need it.',
  costs: 'Somebody restores it for real a few times a year, and that takes an hour or two.',
  questions: [
    { key: 'LOSS', title: 'Loss', label: 'How many hours of data may be lost?', default: '24', number: true },
    { key: 'RESTORE', title: 'Return', label: 'Within how many hours must it be back?', default: '24', number: true },
  ],
  proposes: [
    { when: { DOWNTIME: ['hours'] }, answers: { RESTORE: '4' } },
    { when: { DOWNTIME: ['hour'] }, answers: { RESTORE: '1', LOSS: '1' } },
  ],
  rules: [
    {
      id: 'fresh',
      label: 'The backup is fresh',
      rule: 'The newest backup of every database is at most {{LOSS}} hours old.',
      measured: 'Read the time of the newest backup that finished, every night and with an alert.',
      metrics: 'backup.age <= {{LOSS}} h',
      characteristic: 'reliability',
      trigger: 'nightly',
    },
    {
      id: 'restored',
      label: 'It has been restored',
      rule: 'At least every 90 days a backup is restored to an empty place, and is ready within {{RESTORE}} hours.',
      measured: 'Time the restore, compare the number of records with the original, and record both.',
      characteristic: 'reliability',
      every: '90d',
      manual: true,
    },
    {
      id: 'apart',
      label: 'Backups are out of reach',
      rule: '0 copies of the backup can be deleted by the account that runs the system.',
      measured: 'Read that account\'s permissions on each place a copy is kept, or try to delete a test backup there, and count the places that allow it.',
      metrics: 'backup.deletable-copies == 0',
      characteristic: 'reliability',
      trigger: 'nightly',
    },
  ],
  sources: [
    { title: 'Google SRE Book: Data Integrity', url: 'https://sre.google/sre-book/data-integrity/' },
    { title: 'CISA: Data Backup Options', url: 'https://www.cisa.gov/sites/default/files/publications/data_backup_options.pdf' },
  ],
}

export default spec
