// ─── radical check: the Hub it asked ─────────────────────────────────────────
//
// Three rules compare the model with the concern packs of the project's Hub.
// The check reads them from the Hub each time (hubReader.ts), so they may be
// missing: then these rules did not run, and the check says so in a finding
// of its own instead of passing (ADR One Hub address, read live).

import type { Metamodel } from '../metamodel'
import type { CheckConfig, RuleSetting } from './index'
import { holdsConcerns } from '../concerns'
import { hubKnown, hubNote, type CheckedHub } from '../hubReader'
import type { CheckSeverity, RuleFinding } from './rules'

/** The rules that read the Hub's packs. */
export const HUB_READERS = ['concern-unaddressed', 'concern-unbound', 'project-profile'] as const

export const HUB_RULE = {
  id: 'hub-not-read',
  description: '**The Hub of the project could be read, or its packs were kept from before**, so open decisions were checked. As severe as concern-unaddressed is for the project, unless check.json sets it. The Hub is "hub" of .radical/radical.json, or hub.radical.tools.',
  severity: 'warning' as CheckSeverity,
  dimension: 'decisions' as const,
}

const severityOf = (setting: RuleSetting | undefined): CheckSeverity | 'off' | undefined => typeof setting === 'object' ? setting.severity : setting

/** Whether a check of a model with `metamodel` needs the Hub's packs: its
 *  metamodel has decisions to mark with a concern, and check.json does not
 *  switch off every rule that reads them. */
export const readsHub = (metamodel: Metamodel | undefined, config: CheckConfig): boolean =>
  holdsConcerns(metamodel) && HUB_READERS.some((id) => severityOf(config.rules?.[id]) !== 'off')

/** The finding of HUB_RULE when the packs are not known. */
export function hubFindings(hub: CheckedHub | undefined, config: CheckConfig): RuleFinding[] {
  const as = severityOf(config.rules?.['concern-unaddressed'])
  if (hubKnown(hub) || as === 'off') return []
  return [{
    severity: as === 'error' ? 'error' : 'warning',
    message: hubNote(hub!),
  }]
}
