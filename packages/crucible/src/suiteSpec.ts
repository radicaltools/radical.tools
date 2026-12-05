// ─── A fuzz suite's spec: .radical/crucible/suites/<name>.json ───────────────
//
// The spec is the source of truth of a suite: what it runs on (its worlds,
// each with the seed and runs of CI), what it does (its actions, each with
// its weight) and what it checks (its rules, each with the model element it
// verifies). The TypeScript file it names is its implementation, and gives
// each action and rule by name (suiteFromSpec). Reading a spec needs nothing
// but JSON: Studio reads it in a browser, radical check reads its rules.

/** Where a repository keeps its suites' specs, from its root. */
export const CRUCIBLE_SUITES = '.radical/crucible/suites'

/** A world a suite's runs start from, with its plan in CI. */
export interface WorldSpec {
  name: string
  /** The seed of CI's runs. */
  seed: number
  /** How many sequences CI runs. */
  runs: number
  /** The longest sequence of actions. */
  length: number
  description?: string
}

/** Something a user, an agent or the system does, as a step of a sequence. */
export interface ActionSpec {
  name: string
  /** How often it is drawn against the others (a positive integer). */
  weight: number
  description?: string
  /** What it takes, by name: a word on what each is (for a reader). */
  parameters?: Record<string, string>
}

/** What must hold after every step. */
export interface RuleSpec {
  name: string
  description?: string
  /** The id of the model's scenario or fitness function the rule checks:
   *  radical check counts the rule's test cases as its verification. */
  verifies?: string
}

export interface SuiteSpec {
  /** The suite's name, in findings and summaries. */
  suite: string
  /** The TypeScript file that implements it, from the repository's root. */
  implementation: string
  description?: string
  /** The describe block's title of its tests (default: the suite's name). */
  title?: string
  /** A world's case name, {world} its name (default "in world {world}"). */
  worldTitle?: string
  worlds: WorldSpec[]
  actions: ActionSpec[]
  rules: RuleSpec[]
}

/** A name a spec gives an action, a rule or a world: an identifier. */
const NAME = /^[A-Za-z_][\w-]*$/

/** A spec read from its JSON, and what is wrong with it: a spec with any
 *  problem is not run. */
export function parseSuiteSpec(input: string | unknown, file = 'suite spec'): { spec: SuiteSpec | null; problems: string[] } {
  const problems: string[] = []
  let raw: unknown = input
  if (typeof input === 'string') {
    try { raw = JSON.parse(input) } catch (error) { return { spec: null, problems: [`${file} is no JSON: ${(error as Error).message}`] } }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { spec: null, problems: [`${file} is no JSON object.`] }
  const o = raw as Record<string, unknown>
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
  const suite = text(o.suite)
  const implementation = text(o.implementation)
  if (!suite) problems.push(`${file}: "suite" names no suite.`)
  if (!implementation) problems.push(`${file}: "implementation" names no file.`)

  const list = <T>(key: string, read: (item: Record<string, unknown>, at: string) => T | null): T[] => {
    const value = o[key]
    if (!Array.isArray(value)) { problems.push(`${file}: "${key}" is no list.`); return [] }
    const seen = new Set<string>()
    const items: T[] = []
    value.forEach((item, i) => {
      const at = `${file}: ${key}[${i}]`
      if (!item || typeof item !== 'object') { problems.push(`${at} is no object.`); return }
      const name = (item as Record<string, unknown>).name
      if (typeof name !== 'string' || !NAME.test(name)) { problems.push(`${at} has no name (letters, digits, _ and -).`); return }
      if (seen.has(name)) { problems.push(`${at}: ${name} is named twice.`); return }
      seen.add(name)
      const read1 = read(item as Record<string, unknown>, `${file}: ${key.replace(/s$/, '')} ${name}`)
      if (read1) items.push(read1)
    })
    return items
  }
  const count = (v: unknown, at: string, what: string, min: number): number | null => {
    if (typeof v === 'number' && Number.isInteger(v) && v >= min) return v
    problems.push(`${at}: "${what}" is no whole number of at least ${min}.`)
    return null
  }

  const worlds = list<WorldSpec>('worlds', (w, at) => {
    const seed = count(w.seed, at, 'seed', 0), runs = count(w.runs, at, 'runs', 1), length = count(w.length, at, 'length', 1)
    if (seed === null || runs === null || length === null) return null
    return { name: w.name as string, seed, runs, length, ...(text(w.description) ? { description: w.description as string } : {}) }
  })
  const actions = list<ActionSpec>('actions', (a, at) => {
    const weight = count(a.weight, at, 'weight', 1)
    if (weight === null) return null
    let parameters: Record<string, string> | undefined
    if (a.parameters !== undefined) {
      if (!a.parameters || typeof a.parameters !== 'object' || Array.isArray(a.parameters) || Object.values(a.parameters).some((p) => typeof p !== 'string')) problems.push(`${at}: "parameters" is no object of texts.`)
      else parameters = a.parameters as Record<string, string>
    }
    return { name: a.name as string, weight, ...(text(a.description) ? { description: a.description as string } : {}), ...(parameters ? { parameters } : {}) }
  })
  const rules = list<RuleSpec>('rules', (r) => ({
    name: r.name as string,
    ...(text(r.description) ? { description: r.description as string } : {}),
    ...(text(r.verifies) ? { verifies: r.verifies as string } : {}),
  }))
  if (Array.isArray(o.worlds) && !o.worlds.length) problems.push(`${file}: "worlds" is empty: a suite runs on at least one world.`)
  if (Array.isArray(o.actions) && !o.actions.length) problems.push(`${file}: "actions" is empty: a suite does at least one action.`)
  if (Array.isArray(o.rules) && !o.rules.length) problems.push(`${file}: "rules" is empty: a suite checks at least one rule.`)
  const worldTitle = text(o.worldTitle)
  if (worldTitle && !worldTitle.includes('{world}')) problems.push(`${file}: "worldTitle" has no {world}.`)

  if (problems.length || !suite || !implementation) return { spec: null, problems }
  return {
    spec: {
      suite, implementation,
      ...(text(o.description) ? { description: o.description as string } : {}),
      ...(text(o.title) ? { title: o.title as string } : {}),
      ...(worldTitle ? { worldTitle } : {}),
      worlds, actions, rules,
    },
    problems,
  }
}

/** The describe block's title of a suite's tests. */
export const specTitle = (spec: SuiteSpec): string => spec.title ?? spec.suite

/** A world's case name. */
export const specWorldTitle = (spec: SuiteSpec, world: string): string => (spec.worldTitle ?? 'in world {world}').replace(/\{world\}/g, world)

/** The test cases of a rule, one per world, as test reports name them
 *  ("<file> › <title> › <world title>: <rule> holds"). */
export function ruleCaseIds(spec: SuiteSpec, rule: string): string[] {
  return spec.worlds.map((w) => `${spec.implementation} › ${specTitle(spec)} › ${specWorldTitle(spec, w.name)}: ${rule} holds`)
}

/** The test case that checks the implementation against its spec. */
export const specCaseId = (spec: SuiteSpec): string => `${spec.implementation} › ${specTitle(spec)} › the implementation follows the spec`

/** What each rule of a spec verifies, as .radical/radical.json binds tests:
 *  the element, its test cases, and where the binding is from (the spec
 *  and the rule, for a report). */
export function specBindings(spec: SuiteSpec, file: string): Array<{ element: string; tests: string[]; from: string }> {
  return spec.rules.flatMap((r) => (r.verifies ? [{ element: r.verifies, tests: ruleCaseIds(spec, r.name), from: `${file} (rule ${r.name})` }] : []))
}
