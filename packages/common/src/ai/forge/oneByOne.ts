// ─── Radical Forge — one by one ─────────────────────────────────────────────
// The Review stage goes through the model's open gaps, and the Finish step
// through what radical check fails, one at a time: each gets an AI call of
// its own that fixes it or says why it does not apply, and the model is
// checked again after it. Whether it was fixed is read from the model, not
// from the AI's word: what is gone was fixed; what is still there was left,
// with the AI's reason when it said the item does not apply. The AI hears
// what the check says after its change, still there or what it brought in,
// and tries again (goOneByOne). The person
// reads the outcome of each at the end (the user, 2026-11-30: "it has to go
// one by one ... now it makes no sense because it leaves them anyway";
// changes made directly, a report at the end).

/** One gap or finding to go through. */
export interface OneItem {
  rule: string
  message: string
  nodeId?: string
  /** A warning is no item to fix, only a place the model had a finding at
   *  (none given: an error). */
  severity?: string
}

const isError = (item: OneItem): boolean => (item.severity ?? 'error') === 'error'

/** What came of one item. */
export interface OneOutcome extends OneItem {
  status: 'fixed' | 'not-applicable' | 'left'
  /** The AI's words: what it changed, or why the item does not apply. */
  reason: string
  /** How many new findings its change brought in and left; each was gone
   *  through as an item of its own. */
  broughtIn?: number
}

/** An item's identity across checks: its rule and element, or its message. */
export const oneKey = (item: OneItem): string => `${item.rule}|${item.nodeId ?? item.message}`

/** The items, each once (one rule may find one element twice). */
export function distinctItems<T extends OneItem>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((i) => { const k = oneKey(i); if (seen.has(k)) return false; seen.add(k); return true })
}

/** How a rule's finding is fixed in the model, where its message points
 *  outside it (a file of the repository the model cannot write). */
const MODEL_FIX: Record<string, string> = {
  'measure-with-arguments': 'In the model the fix is the sensor\'s name alone on the measure line (keep `playwright`, drop the files and options after it): the arguments are the repository\'s, in its .radical/sensors/sensors.json, set up when the code is written.',
}

/** The prompt of one item. */
export function buildOneFixPrompt(kind: 'gap' | 'finding', item: OneItem, index: number, total: number, description: string): string {
  const what = kind === 'gap' ? 'open gaps' : 'findings of radical check (the implementation left out)'
  return [
    `Radical Forge's review goes through the model's ${what} one at a time. This is ${index} of ${total}:`,
    `- ${item.message} (rule ${item.rule}${item.nodeId ? `, element ${item.nodeId}` : ''})`,
    ...(MODEL_FIX[item.rule] ? [MODEL_FIX[item.rule]] : []),
    '',
    'The system description:',
    '"""',
    description.trim(),
    '"""',
    '',
    'Fix this one in the model with the fewest tool calls: add what is missing (a relation, a scenario, a field, a quote in the words of the need), or correct what is wrong. Delete nothing the person made, never change the text of a need, and change nothing that is not about this one.',
    'If the description does not call for it, or the model is right as it is, change nothing.',
    'Then answer with one line: "FIXED: <what you changed>" or "NOT APPLICABLE: <why it does not apply to this system>".',
  ].join('\n')
}

/** What the AI said of an item: fixed, not applicable, or nothing clear. */
export function readOneAnswer(text: string): { claim: 'fixed' | 'not-applicable' | 'unclear'; reason: string } {
  const m = /\b(FIXED|NOT APPLICABLE)\s*:\s*([^\n]*)/i.exec(text)
  if (!m) return { claim: 'unclear', reason: text.trim().split('\n').filter(Boolean).pop()?.slice(0, 300) ?? '' }
  return { claim: m[1].toUpperCase() === 'FIXED' ? 'fixed' : 'not-applicable', reason: m[2].trim().slice(0, 300) }
}

/** An item's outcome, read from the model checked again after its call. */
export function oneOutcome(item: OneItem, stillThere: boolean, answer: string): OneOutcome {
  const said = readOneAnswer(answer)
  if (!stillThere) return { ...item, status: 'fixed', reason: said.claim === 'fixed' ? said.reason : said.reason || 'Gone from the model.' }
  return { ...item, status: said.claim === 'not-applicable' ? 'not-applicable' : 'left', reason: said.reason }
}

/** The outcomes counted, for a card's head. */
export function oneCounts(outcomes: OneOutcome[]): { fixed: number; notApplicable: number; left: number; broughtIn: number } {
  return {
    fixed: outcomes.filter((o) => o.status === 'fixed').length,
    notApplicable: outcomes.filter((o) => o.status === 'not-applicable').length,
    left: outcomes.filter((o) => o.status === 'left').length,
    broughtIn: outcomes.filter((o) => o.broughtIn).length,
  }
}

/** How many times the AI hears back about one item: what the check says
 *  after its change (still there, or what the change brought in), to try
 *  again in the same conversation. */
export const ONE_ITEM_RETRIES = 2

/** The prompt that tells the AI what came of its change to one item, read
 *  from the model checked again (the user, 2026-11-30: does the AI hear
 *  whether its fix worked? "now instead of going down, the count of errors
 *  grows"). */
export function buildOneFeedbackPrompt(item: OneItem, stillThere: boolean, broughtIn: OneItem[], said: ReturnType<typeof readOneAnswer>['claim']): string {
  const lines = ['The model was checked again after your change.']
  if (stillThere) {
    lines.push(said === 'not-applicable'
      ? `- What you said does not apply is still found, as you said: ${item.message}`
      : `- It is still there, so your change did not fix it: ${item.message} (rule ${item.rule}${item.nodeId ? `, element ${item.nodeId}` : ''})`)
  } else {
    lines.push('- It is gone.')
  }
  if (broughtIn.length) {
    lines.push(`- Your change brought in ${broughtIn.length} new finding${broughtIn.length === 1 ? '' : 's'}:`)
    lines.push(...broughtIn.slice(0, 10).map((b) => `  - ${b.message} (rule ${b.rule}${b.nodeId ? `, element ${b.nodeId}` : ''})`))
    if (broughtIn.length > 10) lines.push(`  - … and ${broughtIn.length - 10} more`)
  }
  lines.push(
    '',
    stillThere && said !== 'not-applicable'
      ? `Fix it ${broughtIn.length ? 'and what your change brought in ' : ''}another way, or undo what did not help; or, if it does not apply to this system, change nothing more for it.`
      : 'Fix what your change brought in, or undo the part of your change that brought it in.',
    'Delete nothing the person made, never change the text of a need, and change nothing that is not about this.',
    'Then answer with one line: "FIXED: <what you changed>" or "NOT APPLICABLE: <why it does not apply to this system>".',
  )
  return lines.join('\n')
}

/** Whether the AI should hear back about an item: its change did not fix it
 *  (and it did not say it does not apply), or the change brought in new
 *  findings. */
export function needsFeedback(stillThere: boolean, broughtIn: OneItem[], said: ReturnType<typeof readOneAnswer>['claim']): boolean {
  return broughtIn.length > 0 || (stillThere && said !== 'not-applicable')
}

/** Goes through the items one at a time (see the head of this file). After
 *  each change the model is checked again and the AI hears, in the same
 *  conversation, whether it worked and what it brought in, up to `retries`
 *  times. What a change brought in and left is queued as an item of its
 *  own, each item once, so the count goes down instead of up. */
export async function goOneByOne<H>(opts: {
  kind: 'gap' | 'finding'
  description: string
  /** The items the model has now, checked afresh: its errors, and its
   *  warnings, so that a goal or baseline turning a rule's warnings into
   *  errors all at once is not told as what a change brought in. */
  itemsNow: () => OneItem[] | Promise<OneItem[]>
  /** One AI call: the prompt, after the conversation of this item so far. */
  ask: (prompt: string, history: H[]) => Promise<{ summary: string; history: H[] }>
  onNow?: (what: string | null) => void
  signal?: AbortSignal
  retries?: number
  /** At most this many items, those brought in counted. */
  limit?: number
}): Promise<OneOutcome[]> {
  const retries = opts.retries ?? ONE_ITEM_RETRIES
  let current = distinctItems(await opts.itemsNow())
  const queue = current.filter(isError)
  const limit = opts.limit ?? Math.max(20, queue.length * 2)
  let total = queue.length
  const handled = new Set<string>()
  const outcomes: OneOutcome[] = []
  while (queue.length && outcomes.length < limit) {
    if (opts.signal?.aborted) break
    const item = queue.shift()!
    const key = oneKey(item)
    if (handled.has(key)) continue
    handled.add(key)
    const before = new Set(current.map(oneKey))
    if (!current.some((c) => isError(c) && oneKey(c) === key)) { outcomes.push({ ...item, status: 'fixed', reason: 'Gone with an earlier fix.' }); continue }
    opts.onNow?.(`${outcomes.length + 1} of ${total}: ${item.message}`)
    let history: H[] = []
    let answer = ''
    let stillThere = true
    let broughtIn: OneItem[] = []
    for (let attempt = 0; ; attempt++) {
      const said = readOneAnswer(answer).claim
      const prompt = attempt === 0
        ? buildOneFixPrompt(opts.kind, item, outcomes.length + 1, total, opts.description)
        : buildOneFeedbackPrompt(item, stillThere, broughtIn, said)
      const r = await opts.ask(prompt, history)
      history = [...history, ...r.history]
      answer = r.summary
      current = distinctItems(await opts.itemsNow())
      stillThere = current.some((c) => isError(c) && oneKey(c) === key)
      broughtIn = current.filter((c) => isError(c) && !before.has(oneKey(c)))
      if (attempt >= retries || opts.signal?.aborted || !needsFeedback(stillThere, broughtIn, readOneAnswer(answer).claim)) break
    }
    const outcome = oneOutcome(item, stillThere, answer)
    if (broughtIn.length) outcome.broughtIn = broughtIn.length
    outcomes.push(outcome)
    const fresh = broughtIn.filter((b) => !handled.has(oneKey(b)))
    queue.push(...fresh)
    total += fresh.length
  }
  opts.onNow?.(null)
  return outcomes
}
