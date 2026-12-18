import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { npmAuditAdapter } from './npm-audit'

const dirs: string[] = []
afterEach(async () => { vi.useRealTimers(); await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })

type Found = Record<string, { via: unknown[] }>
const advisory = (name: string, id: string, severity: string) => ({ source: 1, name, title: `${name} is open`, url: `https://github.com/advisories/${id}`, severity, range: '<2' })
const answer = (vulnerabilities: Found) => JSON.stringify({ auditReportVersion: 2, vulnerabilities, metadata: { dependencies: { prod: 12, dev: 30, total: 42 } } })

/** Measures a project for which npm answers `production` with --omit=dev, else `all`. */
async function measure(production: string | Found, all: string | Found = production, accepted?: unknown) {
  const cwd = await mkdtemp(join(tmpdir(), 'radical-npm-audit-'))
  dirs.push(cwd)
  const text = (a: string | Found) => (typeof a === 'string' ? a : answer(a))
  await writeFile(join(cwd, 'npm.mjs'), `process.stdout.write(process.argv.includes('--omit=dev') ? ${JSON.stringify(text(production))} : ${JSON.stringify(text(all))}); process.exitCode = 1`)
  if (accepted !== undefined) await writeFile(join(cwd, 'accepted.json'), JSON.stringify(accepted))
  const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  try {
    const values = await npmAuditAdapter.measure({ args: [], options: { npm: `"${process.execPath}" npm.mjs`, ...(accepted !== undefined ? { accepted: 'accepted.json' } : {}) }, cwd })
    return Object.fromEntries(values.map((v) => [`${v.metric}${v.labels ? `{${Object.values(v.labels).join(',')}}` : ''}`, v.value]))
  } finally { said.mockRestore() }
}

const tar = advisory('tar', 'GHSA-tar', 'critical')
const PRODUCTION: Found = { tar: { via: [tar, tar] }, canvas: { via: ['tar'] }, unpdf: { via: ['canvas'] } }
const ALL: Found = { ...PRODUCTION, vite: { via: [advisory('vite', 'GHSA-v1', 'high'), advisory('vite', 'GHSA-v2', 'low')] } }

describe('radical sense npm-audit', () => {
  it('counts each advisory once, in production when it is in both scopes', async () => {
    const values = await measure(PRODUCTION, ALL)
    expect(values).toMatchObject({
      'npm.vulnerabilities{production}': 1, 'npm.vulnerabilities{development}': 2,
      'npm.vulnerabilities.severity{production,critical}': 1, 'npm.vulnerabilities.severity{production,high}': 0,
      'npm.vulnerabilities.severity{development,critical}': 0, 'npm.vulnerabilities.severity{development,high}': 1, 'npm.vulnerabilities.severity{development,low}': 1,
      'npm.vulnerabilities.package{production,tar}': 1, 'npm.vulnerabilities.package{development,vite}': 2,
      'npm.dependencies{production}': 12, 'npm.dependencies{development}': 30,
      'npm.vulnerabilities.accepted{production}': 0, 'npm.vulnerabilities.accepted.unused': 0,
    })
    expect(values).not.toHaveProperty('npm.vulnerabilities.package{production,canvas}')
  })

  it('counts an accepted one apart until its date, and as open the day after', async () => {
    const accepted = { accepted: [{ package: 'tar', reason: 'Only at install.', until: '2030-05-10' }, { package: 'gone', reason: 'Was here.', until: '2030-05-10' }] }
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-05-10T23:00:00Z') })
    expect(await measure(PRODUCTION, ALL, accepted)).toMatchObject({ 'npm.vulnerabilities{production}': 0, 'npm.vulnerabilities.accepted{production}': 1, 'npm.vulnerabilities.accepted.unused': 1 })
    vi.setSystemTime(new Date('2030-05-11T00:30:00Z'))
    expect(await measure(PRODUCTION, ALL, accepted)).toMatchObject({ 'npm.vulnerabilities{production}': 1, 'npm.vulnerabilities.accepted{production}': 0, 'npm.vulnerabilities.accepted.unused': 1 })
  })

  it('accepts only the advisories an entry names', async () => {
    const values = await measure({}, ALL, { accepted: [{ package: 'vite', advisories: ['GHSA-v1'], reason: 'Dev server only.', until: '2999-01-01' }] })
    expect(values).toMatchObject({ 'npm.vulnerabilities.severity{development,high}': 0, 'npm.vulnerabilities.severity{development,low}': 1, 'npm.vulnerabilities.accepted{development}': 1 })
  })

  it('refuses an acceptance without a reason, a date or a package', async () => {
    const entry = { package: 'tar', reason: 'Only at install.', until: '2999-01-01' }
    const refused = (e: object) => expect(measure(PRODUCTION, ALL, { accepted: [e] })).rejects
    await refused({ ...entry, reason: ' ' }).toThrow('accepted.json: entry 1 (tar) has no reason')
    await refused({ ...entry, until: undefined }).toThrow('entry 1 (tar) has no date it ends on')
    await refused({ ...entry, until: '2030-02-31' }).toThrow('has no date it ends on')
    await refused({ ...entry, package: '' }).toThrow('entry 1 names no package')
    await refused({ ...entry, advisories: [] }).toThrow('"advisories" is a list of their ids')
    await expect(measure(PRODUCTION, ALL, [])).rejects.toThrow('accepted.json has no list "accepted"')
  })

  it('measures nothing when npm could not look', async () => {
    await expect(measure(JSON.stringify({ error: { code: 'ENOLOCK', summary: 'This command requires an existing lockfile.' } }))).rejects.toThrow('npm audit could not look: This command requires an existing lockfile.')
    await expect(measure(JSON.stringify({ message: 'request to the registry failed', method: 'POST' }))).rejects.toThrow('request to the registry failed')
    await expect(measure('<html>')).rejects.toThrow('npm audit answered no JSON')
    await expect(measure('')).rejects.toThrow('npm audit said nothing')
  })
})
