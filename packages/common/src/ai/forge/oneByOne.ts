// ─── Radical Forge — one by one ─────────────────────────────────────────────
// The Review stage goes through the model's open gaps, and the Finish step
// through what radical check fails, one at a time: each gets an AI call of
// its own that fixes it or says why it does not apply, and the model is
// checked again after it. Whether it was fixed is read from the model, not
// from the AI's word: what is gone was fixed; what is still there was left,
// with the AI's reason when it said the item does not apply. The person
// reads the outcome of each at the end (the user, 2026-11-30: "it has to go
// one by one ... now it makes no sense because it leaves them anyway";
// changes made directly, a report at the end).

/** One gap or finding to go through. */
export interface OneItem {
  rule: string
  message: string
  nodeId?: string
}

/** What came of one item. */
export interface OneOutcome extends OneItem {
  status: 'fixed' | 'not-applicable' | 'left'
  /** The AI's words: what it changed, or why the item does not apply. */
  reason: string
}

/** An item's identity across checks: its rule and element, or its message. */
export const oneKey = (item: OneItem): string => `${item.rule}|${item.nodeId ?? item.message}`

/** The items, each once (one rule may find one element twice). */
export function distinctItems<T extends OneItem>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((i) => { const k = oneKey(i); if (seen.has(k)) return false; seen.add(k); return true })
}

/** The prompt of one item. */
export function buildOneFixPrompt(kind: 'gap' | 'finding', item: OneItem, index: number, total: number, description: string): string {
  const what = kind === 'gap' ? 'open gaps' : 'findings of radical check (the implementation left out)'
  return [
    `Radical Forge's review goes through the model's ${what} one at a time. This is ${index} of ${total}:`,
    `- ${item.message} (rule ${item.rule}${item.nodeId ? `, element ${item.nodeId}` : ''})`,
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
export function oneCounts(outcomes: OneOutcome[]): { fixed: number; notApplicable: number; left: number } {
  return {
    fixed: outcomes.filter((o) => o.status === 'fixed').length,
    notApplicable: outcomes.filter((o) => o.status === 'not-applicable').length,
    left: outcomes.filter((o) => o.status === 'left').length,
  }
}
