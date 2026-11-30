// ─── A concern group's scope ────────────────────────────────────────────────
// The questions a group asks of a system, and for each of its packs the rule
// that says whether the system needs to consider it at all: 'always', [] (no
// answers bring it in: only a description that calls for it), or conditions
// on the group's answers (any of them; each of every key it names). The
// build copies both into every pack of the group (hub.concern.scope).
// ADR Each concern group scopes its packs.

import type { ScopeCondition, ScopeQuestion } from '@radical/common/concernScope'
import type { ConcernGroupId } from '@radical/common/concerns'

export interface GroupScope {
  group: ConcernGroupId
  questions: ScopeQuestion[]
  /** Every pack of the group, by id. */
  packs: Record<string, 'always' | ScopeCondition[]>
}
