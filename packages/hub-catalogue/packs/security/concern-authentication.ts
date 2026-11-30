import type { PackSpec, When } from '../../src/packSpec'

const SIGN_IN: When = { IDENTITY: ['idp', 'own'] }
const MACHINES: When = { MACHINE: ['oauth', 'mtls', 'keys'] }
const FORCES = 'People or other systems reach this element from outside, so it must know who is calling before it acts for them. The forces: credentials leak and get guessed (credential stuffing tries billions of leaked pairs); sessions outlive the person on a shared or lost device; self-contained tokens stay valid until they expire unless revocation is designed in; other systems call too, and a call from inside the network is not a call from a known system; and after an incident the record of who did what has to hold.'

const pack: PackSpec = {
  id: 'concern-authentication',
  name: 'Authentication',
  group: 'security',
  description: 'Who is calling: how people and other systems prove who they are, how long that lasts, and how it is taken back.',
  tags: ['security', 'authentication', 'identity', 'sessions', 'oidc', 'mfa'],
  concern: {
    id: 'authentication',
    trigger: 'LIST RELATIONS WHERE (source.type = "person" OR source.external = true) AND target.external != true AND (target.type = "system" OR target.type = "container" OR target.type = "webapp" OR target.type = "component")',
    applyTo: 'target',
    why: 'people or external systems reach these elements, so who is calling has to be decided.',
  },
  sources: [
    { title: 'OWASP ASVS 4.0.3, V2 Authentication and V3 Session Management', url: 'https://owasp.org/www-project-application-security-verification-standard/' },
    { title: 'NIST SP 800-63B-4, Digital Identity Guidelines: Authentication and Authenticator Management', url: 'https://pages.nist.gov/800-63-4/sp800-63b.html' },
    { title: 'RFC 9700, Best Current Practice for OAuth 2.0 Security', url: 'https://www.rfc-editor.org/rfc/rfc9700' },
    { title: 'OpenID Connect Core 1.0', url: 'https://openid.net/specs/openid-connect-core-1_0.html' },
    { title: 'OWASP Password Storage Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html' },
  ],
  questions: [
    {
      key: 'IDENTITY', title: 'Sign-in', label: 'How do people sign in?',
      hint: 'This decides most of what follows: who keeps the passwords, who slows down guessing, and who you depend on to sign in.',
      default: 'idp',
      options: [
        { value: 'idp', label: 'an external identity provider (OpenID Connect)', description: 'Entra ID, Okta, Auth0, Keycloak or Google keep the passwords, MFA and lockout. Pick it for business users with a corporate directory, or whenever you would rather not own credentials.' },
        { value: 'own', label: 'our own user store', description: 'You keep accounts, password hashes, lockout and the breach response. Pick it only when a provider is ruled out (cost per user, data residency, offline use) and someone owns it.' },
        { value: 'none', label: 'nobody signs in', description: 'No person signs in; everything people reach is public and the same for everyone. Pick it for read-only public sites and tools; the decision records it so nothing comes to depend on who is calling. Other systems may still call with credentials of their own (next question).' },
      ],
    },
    {
      key: 'MACHINE', scopeWhen: { CAPACITY: ['ig2', 'ig3'] }, title: 'Other systems', label: 'How do other systems call it?',
      hint: 'A call from inside the network is not a call from a known system: each caller needs an identity of its own, and its own list of what it may do. Independent of how people sign in.',
      default: 'oauth',
      options: [
        { value: 'oauth', label: 'OAuth 2.0 client credentials', description: 'Each caller gets a client id and short-lived tokens from the identity provider. Pick it when you have a provider and the callers can use OAuth.' },
        { value: 'mtls', label: 'mutual TLS', description: 'Each caller holds its own certificate; the connection proves who it is. Pick it inside a service mesh or between companies with a PKI.' },
        { value: 'keys', label: 'API keys, one per calling system', description: 'Simple to hand out and to revoke one by one; they must be rotated and kept out of logs. Pick it for a few partners without OAuth.' },
        { value: 'none', label: 'none', description: 'No other system calls it; only people reach it. Pick it when the model shows no other system calling.' },
      ],
    },
    {
      key: 'STEP_UP', scopeWhen: { DATA: ['confidential', 'special'] }, title: 'Second factor', label: 'Do some operations need a second factor?',
      hint: 'A stolen session alone should not be enough for the operations that do the most harm: changing permissions, moving money, exporting data. Only when people sign in (not with nobody signs in).',
      default: 'yes',
      options: [
        { value: 'yes', label: 'a second factor for risky operations', description: 'Risky operations ask for a second factor confirmed in the last 5 minutes (step-up). Pick it when any operation moves money, changes rights or exports data.' },
        { value: 'no', label: 'the session alone', description: 'A signed-in session may do everything its account may. Pick it only when no operation is worth more than the session itself.' },
      ],
    },
  ],
  details: [
    { key: 'SESSION_MINUTES', label: 'How long may a session stay idle (minutes)?', default: '30', number: true },
    { key: 'REVOKE_SECONDS', label: 'How fast must a revoked session stop working (seconds)?', default: '60', number: true },
    { key: 'PRIVILEGED_OPS', label: 'Which operations need a second factor? (a second factor for risky operations only)', default: 'changing permissions, exporting data, payouts' },
  ],
  need: {
    label: 'Callers are who they claim',
    text: 'People and other systems reach this element from outside. Whatever it does on their behalf rests on knowing who they are: a stolen or guessed credential, a session that outlives its user, a token that cannot be taken back, or a call from a system nobody vouched for each turns into data read or changed by the wrong party. Sign-in also has to stay usable, and the evidence of who did what has to hold up after an incident. The snippets assume the application under src/ (src/app exports the router\'s table, src/auth the sign-in code, src/audit the audit store) and the tests under tests/ with their fixtures in tests/auth.',
  },
  forces: FORCES,
  requirements: [
    {
      id: 'req-reject', label: 'Unauthenticated calls refused', when: SIGN_IN, ears_type: 'unwanted-behaviour',
      unwanted_condition: 'a request to an operation that is not on the public list carries no credential, or an expired or revoked one',
      action: 'refuse it with 401 before any part of the operation runs, and say nothing about whether the account exists',
      rationale: 'An operation forgotten on the protected side is the most common authentication flaw; the public list makes the exceptions explicit (ASVS V2.1, V3.1).',
      scenario: { label: 'Call without credential', given: 'an operation that is not on the public list', when: 'it is called without a credential, with an expired one and with a revoked one', then: 'each call is refused with 401 and the operation leaves no trace' },
    },
    {
      id: 'req-idle', label: 'Idle sessions end', when: SIGN_IN, ears_type: 'event-driven',
      trigger: 'a session has seen no request for {{SESSION_MINUTES}} minutes',
      action: 'end it, so that the next request has to sign in again',
      rationale: 'A session left open on a shared or lost device is a credential nobody is watching (ASVS V3.3; NIST SP 800-63B-4 sec. 2.2.3, inactivity timeout).',
      scenario: { label: 'Idle session ends', given: 'a signed-in session', when: 'no request comes for {{SESSION_MINUTES}} minutes and then one does', then: 'the request is refused and asks to sign in again' },
    },
    {
      id: 'req-revoke', label: 'Revoked sessions stop', when: SIGN_IN, ears_type: 'event-driven',
      trigger: 'a user signs out, or an administrator revokes one session or every session of an account',
      action: 'refuse that session\'s credentials within {{REVOKE_SECONDS}} seconds on every instance, tokens already issued included',
      rationale: 'Self-contained tokens are valid until they expire unless revocation is designed in; this bounds how long a stolen one keeps working (RFC 9700 4.14).',
      scenario: { label: 'Revoked session stops', given: 'a signed-in session on two instances', when: 'the user signs out on one of them', then: 'within {{REVOKE_SECONDS}} seconds both instances refuse its credentials' },
    },
    {
      id: 'req-audit', label: 'Sign-ins are audited', when: { ...SIGN_IN, STEP_UP: ['yes', 'no'] }, ears_type: 'ubiquitous',
      action: 'record every sign-in, failed sign-in, sign-out and revocation in the audit trail, with the account, the time, the client and the source address, and never record the credential itself; where the trail is kept and for how long is decided in the Audit trail pack',
      rationale: 'After an incident this is the record of who was in; with the credential in it, the log becomes the leak (ASVS V7.1).',
      scenario: { label: 'Sign-in leaves a record', given: 'an account', when: 'it signs in, fails to sign in, signs out and has a session revoked', then: 'the audit trail holds the four events with account, time, client and address, and no credential' },
    },
    {
      id: 'req-lockout', label: 'Guessing is slowed', when: { IDENTITY: ['own'] }, ears_type: 'unwanted-behaviour',
      unwanted_condition: 'five sign-ins to one account fail within 15 minutes',
      action: 'delay further attempts on that account and from that source address, longer after each failure up to 15 minutes, and tell the account\'s owner',
      rationale: 'With your own user store, credential stuffing and guessing hit you directly; an identity provider does this for you (NIST SP 800-63B-4 sec. 3.2.2, rate limiting).',
      scenario: { label: 'Guessing slowed', given: 'an account', when: 'five sign-ins to it fail within 15 minutes', then: 'the sixth attempt is delayed and the owner is told' },
    },
    {
      id: 'req-passwords', label: 'Passwords stored as hashes', when: { IDENTITY: ['own'] }, ears_type: 'ubiquitous',
      action: 'store passwords only as Argon2id hashes (at least 19 MiB memory, 2 iterations, 1 lane), accept passwords of 8 to 64 characters, and refuse one found in known breaches',
      rationale: 'A leaked user table must not become a list of working passwords; length and breach checks beat composition rules (OWASP Password Storage Cheat Sheet; NIST SP 800-63B-4 sec. 3.1.1.2, password verifiers).',
      scenario: { label: 'Breached password refused', given: 'a user setting a password', when: 'the password is in a list of breached passwords, and then one that is not', then: 'the first is refused; the second is stored as an Argon2id hash, never as the text' },
    },
    {
      id: 'req-stepup', label: 'Second factor for risky operations', when: { ...SIGN_IN, STEP_UP: ['yes'] }, ears_type: 'event-driven',
      trigger: 'a signed-in user starts one of: {{PRIVILEGED_OPS}}',
      action: 'require a second factor confirmed within the last 5 minutes before running it',
      rationale: 'A stolen session alone must not be enough for the operations that do the most harm (ASVS V2.8, V4.3).',
      scenario: { label: 'Risky operation asks again', given: 'a signed-in user whose second factor is older than 5 minutes', when: 'the user starts one of: {{PRIVILEGED_OPS}}', then: 'it runs only after the second factor is confirmed' },
    },
    {
      id: 'req-machine', label: 'Calling systems authenticate', when: MACHINES, ears_type: 'event-driven',
      trigger: 'another system calls the element',
      action: 'require it to authenticate with {{MACHINE}}, with credentials of its own that expire or are rotated within 90 days, and let each caller run only the operations listed for it',
      rationale: 'A call from inside the network is not a call from a known system; each caller authenticates as a client of its own (RFC 9700 2.5) and holds only the privileges listed for it (RFC 9700 2.3).',
      scenario: { label: 'Unknown system refused', given: 'a calling system with its own identity and list of operations', when: 'it calls an operation on its list, one off its list, and a third system calls without authenticating', then: 'only the first call runs' },
    },
    {
      id: 'req-no-machines', label: 'No system calls it', when: { MACHINE: ['none'] }, ears_type: 'ubiquitous',
      action: 'accept no call from another system: every operation it offers answers a person, as {{IDENTITY}} decides',
      rationale: 'The team said no other system calls it; a requirement keeps a machine credential from being added on the quiet.',
      unchecked: 'The reviewer of a pull request that adds a machine credential or a calling system asks for the decision of the second-level Other systems question first; whether a caller is a person is read in the review, not measured.',
      scenario: { label: 'No machine caller', given: 'the element as deployed', when: 'every caller of its operations is listed', then: 'each is a person, and no machine credential is accepted' },
    },
    {
      id: 'req-public', label: 'Public by design', when: { IDENTITY: ['none'] }, ears_type: 'ubiquitous',
      action: 'offer people no sign-in and no session, keep no person\'s credential, and run for anyone who reaches it only operations that are safe for anyone',
      rationale: 'Nobody signs in, so nothing may depend on knowing which person is calling; this makes that a requirement instead of an accident.',
      scenario: { label: 'No sign-in surface', given: 'the element as deployed', when: 'every route or command it offers is listed', then: 'none signs a person in, keeps a session or stores a person\'s credential' },
    },
  ],
  adrs: [
    {
      id: 'adr-idp', label: 'Users sign in through an identity provider', when: { IDENTITY: ['idp'] },
      decision: 'Users sign in through an external identity provider with OpenID Connect (authorization code flow with PKCE); we store no password. Sessions end after {{SESSION_MINUTES}} minutes without a request and are revoked within {{REVOKE_SECONDS}} seconds. Revocation is a server-side check on every instance (a shared session or revocation store, or token introspection), not the token\'s lifetime: providers keep the shortest access-token lifetime at minutes, not seconds (Entra ID 10 minutes at the least), so access tokens live 5 to 10 minutes and refresh tokens are rotated on use. Operations open without sign-in are on a public list kept in the code. Choosing the provider: the one the users\' organisation already runs (Entra ID, Okta, Google Workspace) for business users; Auth0, Cognito or Keycloak for consumers, by cost per active user and where the data may be kept.',
      consequences: '• No passwords to store, reset or leak; MFA, lockout and breached-password checks come from the provider.\n• The provider is on the sign-in path: when it is down nobody new signs in, sessions already open keep working until they expire.\n• Revocation within {{REVOKE_SECONDS}} s means a revocation store or introspection call on every request, a little latency and one more thing every instance must reach.\n• Who may do what (authorisation) is still yours to design: a valid token says who, not what.',
      alternatives: '1. Our own user store: full control of the experience, but you own password storage, lockout, MFA and breach response.\n2. Server-side sessions only (cookies): simple for one web app, awkward for APIs called by other systems and mobile clients.\n3. Long-lived tokens without revocation: fewer calls to the provider, but a stolen token works until it expires.',
    },
    {
      id: 'adr-own', label: 'Users sign in with our own user store', when: { IDENTITY: ['own'] },
      decision: 'Users sign in with an account in our own user store: passwords kept as Argon2id hashes, failed attempts slowed per account and per address, breached passwords refused (Have I Been Pwned range API). Sessions end after {{SESSION_MINUTES}} minutes without a request and are revoked within {{REVOKE_SECONDS}} seconds; session state lives on the server, so revoking is deleting it. Operations open without sign-in are on a public list kept in the code. Use the framework\'s maintained identity library (ASP.NET Core Identity, Spring Security, Devise, Better Auth) rather than code of our own.',
      consequences: '• We own the whole of sign-in: password storage, resets, lockout, MFA and the response to a breach.\n• No third party on the sign-in path, and no per-user cost of a provider.\n• Server-side sessions make revocation immediate, but every instance needs the session store.\n• Single sign-on with customers\' own identity providers is a later project.',
      alternatives: '1. An external identity provider (OpenID Connect): no passwords to keep, MFA and lockout included, but a dependency on the sign-in path and a cost per user.\n2. Passwordless sign-in by e-mail link or passkeys only: nothing to guess, but sign-in is as safe as the mailbox or needs passkey support everywhere.',
    },
    {
      id: 'adr-none', label: 'Nobody signs in', when: { IDENTITY: ['none'] },
      context: `${FORCES} Here no person needs to be told apart: the element serves the same to everyone who reaches it.`,
      decision: 'No person signs in: the element has no sign-in and no session for people and keeps no person\'s credential; everything people reach is public and safe for anyone. Any credential the element checks belongs to a calling system, never to a person. Anything that would need to know which person is calling is out of scope until this decision is superseded.',
      consequences: '• Nothing to steal at sign-in and nothing to revoke for people.\n• Any feature that depends on who the user is (their own data, rights, an audit of who did what) needs this decision superseded first.\n• Abuse is limited by what the element offers, not by who asks: rate limits and the shape of the operations matter more.',
      alternatives: '1. Sign-in through an external identity provider, kept for later.\n2. A shared secret for everyone: no real identity, and a secret everyone knows is not one.',
    },
    {
      id: 'adr-stepup', label: 'A second factor for risky operations', when: { ...SIGN_IN, STEP_UP: ['yes'] },
      decision: 'A second factor confirmed within the last 5 minutes is required before each of: {{PRIVILEGED_OPS}}. The operations are listed in one place in the code (a set the request pipeline checks), the time of the last second-factor confirmation is kept with the session, and the check runs on the server before the operation, never only in the interface. With an identity provider, the step-up is an OpenID Connect request with acr_values or max_age=300 and the id token\'s auth_time is checked; with our own store, the TOTP or passkey verification sets the confirmation time.',
      consequences: '• A stolen session alone cannot move money, change rights or export data.\n• Each listed operation gains a prompt; the list must stay short and known, or users learn to click through.\n• The confirmation time is part of the session state and travels with it across instances.',
      alternatives: '1. The session alone: no prompts, and a stolen session is worth everything the account may do.\n2. A second factor at every sign-in only: stronger sign-in, but a session stolen after it is as powerful as before.',
    },
    {
      id: 'adr-no-stepup', label: 'The session alone is enough', when: { ...SIGN_IN, STEP_UP: ['no'] },
      decision: 'No operation asks for a second factor beyond sign-in: a signed-in session may do everything its account may. This holds while no operation moves money, changes rights or exports data in bulk; the first such operation supersedes this decision.',
      consequences: '• Nothing to prompt for and nothing to keep about the second factor.\n• A stolen session is worth everything the account may do, so the idle and revocation limits carry the weight.\n• The first risky operation needs this decision superseded, not an exception.',
      alternatives: '1. A second factor for risky operations: one more prompt where it matters.\n2. Shorter sessions for everyone instead: cheaper to build, and annoying for everyone instead of for the few risky operations.',
    },
  ],
  fitness: [
    {
      id: 'ff-reject', label: 'Unauthenticated calls refused', when: SIGN_IN, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-idp', 'adr-own'], checks: ['req-reject'],
      threshold: 'Every operation not on the public list answers 401 without a credential, with an expired one and with a revoked one; 0 operations outside the public list answer anything else',
      description: 'A test lists the element\'s operations from its router (not from a list kept by hand), calls each without a credential, with an expired token and with a token of a session revoked in the test, and expects 401 from every one that is not on the public list. A new operation fails the test until it is protected or added to the public list, which shows up in the pull request.',
      tool: 'Vitest with supertest (or the test runner and HTTP client of your stack: JUnit with MockMvc, xUnit with WebApplicationFactory, RSpec request specs)',
      language: 'ts',
      snippet: `import request from 'supertest'
import { app, routes } from '../src/app'          // routes: the router's table
import { PUBLIC } from '../src/auth/publicRoutes' // the public list, in the code
import { EXPIRED, signIn, signOut } from './auth/fixtures'

const revoked = await signIn()
await signOut(revoked)

describe.each(routes.filter((r) => !PUBLIC.has(\`\${r.method} \${r.path}\`)))('$method $path', (route) => {
  it('refuses a call without a credential', async () => {
    await request(app)[route.method.toLowerCase()](route.example).expect(401)
  })
  it('refuses an expired token', async () => {
    await request(app)[route.method.toLowerCase()](route.example).set('Authorization', \`Bearer \${EXPIRED}\`).expect(401)
  })
  it('refuses a revoked session', async () => {
    await request(app)[route.method.toLowerCase()](route.example).set('Authorization', \`Bearer \${revoked}\`).expect(401)
  })
})`,
    },
    {
      id: 'ff-session', label: 'Session limits hold', when: SIGN_IN, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-idp', 'adr-own', 'adr-no-stepup'], checks: ['req-idle', 'req-revoke'],
      threshold: 'An idle session ends after {{SESSION_MINUTES}} minutes; a revoked one is refused within {{REVOKE_SECONDS}} seconds on every instance',
      description: 'An integration test signs in on two instances, revokes the session on one and polls the other until it refuses, failing past {{REVOKE_SECONDS}} seconds. A second test runs against instances started with the idle timeout set to 5 seconds (the same setting that is {{SESSION_MINUTES}} minutes in production, read from the environment), waits 6 seconds and expects the next request to be refused; fake timers cannot move the server\'s clock, so the limit itself is made short for the drill. Where the session alone is enough, these two limits are the whole control, so this test is what keeps that decision honest.',
      tool: 'Vitest against two instances started by Testcontainers or docker compose with SESSION_IDLE_SECONDS=5 (or the equivalent of your stack)',
      language: 'ts',
      snippet: `import { instanceA, instanceB, signIn, signOut, call, sleep } from './auth/instances' // started with SESSION_IDLE_SECONDS=5
import { REVOKE_SECONDS } from './auth/limits'                                        // {{REVOKE_SECONDS}}, from the decision

it('a revoked session stops on every instance in time', async () => {
  const token = await signIn(instanceA)
  await signOut(instanceA, token)
  const started = Date.now()
  while ((await call(instanceB, token)).status !== 401) {
    expect(Date.now() - started).toBeLessThan(REVOKE_SECONDS * 1000)
    await sleep(1000)
  }
})

it('an idle session ends after the idle limit', async () => {
  const token = await signIn(instanceA)
  expect((await call(instanceA, token)).status).toBe(200)
  await sleep(6_000)                        // past SESSION_IDLE_SECONDS=5 of the drill instances
  expect((await call(instanceA, token)).status).toBe(401)
})`,
    },
    {
      id: 'ff-audit', label: 'Sign-in events recorded, credentials not', when: { ...SIGN_IN, STEP_UP: ['yes', 'no'] }, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-idp', 'adr-own'], checks: ['req-audit'],
      threshold: 'Each of sign-in, failed sign-in, sign-out and revocation produces 1 audit record naming the account as its target, with time, client and source address; 0 occurrences of the password or token in the audit trail and the application log',
      description: 'An integration test performs the four events for one account with a password and token of a known random value, reads back the audit records whose target is the account and checks their fields (action, at, source.client and source.address, as in the Audit trail pack\'s record format), then searches them and the captured application log for the credential values.',
      tool: 'Vitest with supertest, the logs captured to a file by the test harness',
      language: 'ts',
      snippet: `import { readFileSync } from 'node:fs'
import { app } from '../src/app'
import { audit } from '../src/audit/store'
import { createAccount, signInAs, signOut, revokeAll } from './auth/fixtures'

it('audits the four sign-in events without the credential', async () => {
  const password = \`pw-\${crypto.randomUUID()}\`
  const account = await createAccount({ password })
  const token = await signInAs(app, account, password)
  await signInAs(app, account, 'wrong-' + password).catch(() => undefined)
  await signOut(app, token)
  await revokeAll(app, account)
  const records = await audit.find({ target: { type: 'account', id: account.id } })
  expect(records.map((r) => r.action).sort()).toEqual(['revoke', 'sign-in', 'sign-in-failed', 'sign-out'])
  for (const r of records) expect(r).toMatchObject({ at: expect.any(Date), source: { client: expect.any(String), address: expect.any(String) } })
  const logs = JSON.stringify(records) + readFileSync(process.env.APP_LOG_FILE!, 'utf8')
  expect(logs).not.toContain(password)
  expect(logs).not.toContain(token)
})`,
    },
    {
      id: 'ff-lockout', label: 'Guessing slowed', when: { IDENTITY: ['own'] }, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-own'], checks: ['req-lockout'],
      threshold: 'After 5 failed sign-ins within 15 minutes the 6th attempt on that account is refused or delayed by at least 1 second, and 1 notification to the account\'s owner is sent',
      description: 'An integration test fails five sign-ins for one account, measures the sixth (a 429 or a response at least 1 second slower than the first failure counts as delayed), and checks the outbox for the owner\'s notification.',
      tool: 'Vitest with supertest, with the mail or notification sender captured by the test harness',
      language: 'ts',
      snippet: `import request from 'supertest'
import { app } from '../src/app'
import { createAccount, notifications } from './auth/fixtures'

it('slows the sixth attempt and tells the owner', async () => {
  const account = await createAccount({ password: 'correct horse battery staple' })
  const attempt = () => request(app).post('/auth/sign-in').send({ email: account.email, password: 'wrong' })
  const first = Date.now()
  await attempt()
  const firstMs = Date.now() - first
  for (let i = 0; i < 4; i++) await attempt()
  const started = Date.now()
  const sixth = await attempt()
  const delayed = sixth.status === 429 || Date.now() - started >= firstMs + 1000
  expect(delayed).toBe(true)
  expect(await notifications.sentTo(account.email, 'sign-in-attempts')).toHaveLength(1)
})`,
    },
    {
      id: 'ff-passwords', label: 'Passwords hashed and checked', when: { IDENTITY: ['own'] }, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-own'], checks: ['req-passwords'],
      threshold: '100% of stored password hashes start with $argon2id$v=19$m=19456,t=2,p=1$ (or stronger parameters); a breached password and one of 7 or 65 characters are refused; one of 8 and one of 64 are accepted',
      description: 'An integration test sets passwords through the sign-up operation (a breached one from the Pwned Passwords range API, too short, too long, and two valid ones) and reads the stored hashes to check the algorithm and its parameters.',
      tool: 'Vitest with supertest and a direct database read',
      language: 'ts',
      snippet: `import request from 'supertest'
import { app } from '../src/app'
import { db } from './db'

const signUp = (password: string) => request(app).post('/auth/sign-up').send({ email: \`\${crypto.randomUUID()}@example.test\`, password })

it('refuses breached and mis-sized passwords, stores the rest as Argon2id', async () => {
  expect((await signUp('password123')).status).toBe(400)   // in Pwned Passwords
  expect((await signUp('abcdefg')).status).toBe(400)       // 7 characters
  expect((await signUp('x'.repeat(65))).status).toBe(400)  // 65 characters
  expect((await signUp('Aq7!tRw9')).status).toBe(201)      // 8 characters
  expect((await signUp(crypto.randomUUID().repeat(2).slice(0, 64))).status).toBe(201)
  const { rows } = await db.query('select password_hash from users')
  for (const { password_hash } of rows) expect(password_hash).toMatch(/^\\$argon2id\\$v=19\\$m=(1945[6-9]|194[6-9]\\d|19[5-9]\\d\\d|[2-9]\\d{4}|[1-9]\\d{5,}),t=([2-9]|\\d{2,}),p=\\d+\\$/)
})`,
    },
    {
      id: 'ff-stepup', label: 'Risky operations ask for a second factor', when: { ...SIGN_IN, STEP_UP: ['yes'] }, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-stepup'], checks: ['req-stepup'],
      threshold: 'Every operation on the step-up list refuses a session whose second factor is older than 5 minutes (401 or 403) and runs after a fresh confirmation; 0 listed operations run without one',
      description: 'A test reads the step-up list from the code, calls each listed operation with a session whose last second-factor confirmation is set to 6 minutes ago, expects a refusal, confirms the second factor and expects the operation to run.',
      tool: 'Vitest with supertest (or the test runner and HTTP client of your stack)',
      language: 'ts',
      snippet: `import request from 'supertest'
import { app } from '../src/app'
import { STEP_UP_OPERATIONS } from '../src/auth/stepUp'   // the operations of the decision: {{PRIVILEGED_OPS}}
import { sessionWithMfaAgeMinutes, confirmSecondFactor } from './auth/fixtures'

describe.each([...STEP_UP_OPERATIONS])('$method $path', (op) => {
  it('refuses a stale second factor and runs after a fresh one', async () => {
    const token = await sessionWithMfaAgeMinutes(6)
    const stale = await request(app)[op.method.toLowerCase()](op.example).set('Authorization', \`Bearer \${token}\`)
    expect([401, 403]).toContain(stale.status)
    await confirmSecondFactor(token)
    const fresh = await request(app)[op.method.toLowerCase()](op.example).set('Authorization', \`Bearer \${token}\`)
    expect(fresh.status).toBeLessThan(400)
  })
})`,
    },
    {
      id: 'ff-machine', label: 'Calling systems known and limited', when: MACHINES, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-idp', 'adr-own', 'adr-none'], checks: ['req-machine'],
      threshold: 'A call without a system credential and a call with one to an operation off the caller\'s list are refused (401 or 403); 0 system credentials older than 90 days in the credential registry',
      description: 'An integration test calls as a registered system (OAuth client, client certificate or API key, whichever the decision names) an operation on its list, one off it, and once without authenticating, and checks the registry of system credentials for any issued or rotated more than 90 days ago.',
      tool: 'Vitest with supertest, the system credential issued by the test fixture (an OAuth client, a client certificate or an API key, as decided)',
      language: 'ts',
      snippet: `import request from 'supertest'
import { app } from '../src/app'
import { systemCredentials } from '../src/auth/systemCredentials' // the registry: id, issued or rotated at, allowed operations
import { asSystem } from './auth/fixtures'                         // sets the credential of the decision on the request

it('lets a known system run only its operations', async () => {
  const partner = await asSystem('partner-billing', { operations: ['POST /invoices'] })
  expect((await partner(request(app).post('/invoices').send({}))).status).toBeLessThan(400)
  expect([401, 403]).toContain((await partner(request(app).delete('/orders/1'))).status)
  expect((await request(app).post('/invoices').send({})).status).toBe(401)
})

it('has no system credential older than 90 days', async () => {
  const limit = Date.now() - 90 * 86_400_000
  expect((await systemCredentials.all()).filter((c) => c.rotatedAt.getTime() < limit)).toEqual([])
})`,
    },
    {
      id: 'ff-none', label: 'Nothing to sign in to', when: { IDENTITY: ['none'] }, characteristic: 'security', scope: 'atomic', cadence: 'triggered', trigger: 'pull-request', invocation: 'automated', implements: ['adr-none'], checks: ['req-public'],
      threshold: 'No operation signs a person in, starts a session or reads a person\'s credential, and no sign-in or session library is a dependency',
      description: 'A dependency rule fails the build when a sign-in or session library is added, which would mean a sign-in arrived without its decision. Token validation libraries (jose, jsonwebtoken) stay allowed: calling systems authenticate as decided under Other systems.',
      tool: 'dependency-cruiser (or the equivalent for your stack: ArchUnit, NetArchTest, a RuboCop custom cop)',
      language: 'js',
      snippet: `// .dependency-cruiser.cjs
module.exports = {
  forbidden: [{
    name: 'no-sign-in',
    comment: 'ADR Nobody signs in: supersede it before adding sign-in or sessions for people',
    severity: 'error',
    from: {},
    to: { path: 'node_modules/(passport|next-auth|@auth/|express-session|iron-session|oidc-client-ts|better-auth|lucia)' },
  }],
}`,
    },
  ],
}

export default pack
