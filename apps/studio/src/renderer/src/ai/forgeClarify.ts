// ─── Radical Forge — clarifying questions ───────────────────────────────────
// Studio's clarify call: the prompt and the parsing live in
// @radical/common/ai/forge. This is a SEPARATE, tool-less call to the provider
// adapter, not a tool inside the runAIPrompt loop: that loop (ai/runner.ts)
// runs every tool call to completion with no mechanism to pause mid-run for
// human input, and teaching it to do so would mean real surgery on
// already-shipped infrastructure. A plain second call is simpler and
// provider-agnostic — same pattern AISettingsModal.tsx already uses for its
// "Test connection" button: getAdapter(id).chat({...}, cfg) then textOf(res.content).

import { buildClarifyPrompt, forgeLanguageRules, parseClarifyReply, readHubProposal, type ClarifyStageQuestion, type HubProposal } from '@radical/common/ai/forge'
import type { ConcernPack } from '@radical/common/concerns'
import { getAdapter } from './registry'
import { textOf, type AISettings, type TokenUsage } from './types'

export interface ClarifyResult {
  questions: ClarifyStageQuestion[]
  /** From this call alone — the caller sums it into whatever running total
   *  it's tracking (the clarify call is real token spend too, same as any
   *  generation round; it just doesn't touch the diagram). */
  usage?: TokenUsage
}

/** Fires the clarify call and returns parsed questions (never throws for a
 *  malformed model response — only for a genuine network/auth failure,
 *  which the caller surfaces the same way a generation failure would).
 *  Concern packs are no part of it: the Hub check before and after C4 brings
 *  them in (askHubCheck). */
export async function askClarifyingQuestions(
  stageTitle: string,
  description: string,
  settings: AISettings,
  signal?: AbortSignal,
  priorQA?: string,
): Promise<ClarifyResult> {
  const adapter = getAdapter(settings.active)
  const cfg = settings.providers[settings.active]
  // Deliberately ignores cfg.model (the user's chosen *generation* model,
  // which may be a pricier tier for quality) — clarify is a small, cheap,
  // structured-output task, and every adapter's defaultModel is already
  // that provider's fast/cheap tier (see providers/*.ts), so this always
  // routes clarify there regardless of what generation is configured to use.
  const res = await adapter.chat({
    model: adapter.defaultModel,
    // The languages as over MCP; Studio asks for none, so the defaults.
    messages: [{ role: 'user', content: [buildClarifyPrompt(stageTitle, description, priorQA, 'json'), '', ...forgeLanguageRules()].join('\n') }],
    maxTokens: 900,
    temperature: 0.3,
    signal,
  }, cfg)
  // A reply that is no JSON array asks nothing.
  return { questions: parseClarifyReply(textOf(res.content)) ?? [], usage: res.usage }
}

/** The Hub check's AI call after a stage: one cheap, tool-less call on the
 *  prompt buildHubCheckPrompt made, whose answer proposes the scope answers,
 *  the packs the triggers cannot see yet, and the woken packs' answers. An
 *  answer it cannot read proposes nothing; one that quotes no words of the
 *  description is dropped (readHubProposal). */
export async function askHubCheck(prompt: string, packs: ConcernPack[], description: string, settings: AISettings, signal?: AbortSignal): Promise<{ proposal: HubProposal; usage?: TokenUsage }> {
  const adapter = getAdapter(settings.active)
  const cfg = settings.providers[settings.active]
  const res = await adapter.chat({
    model: adapter.defaultModel,
    messages: [{ role: 'user', content: prompt }],
    maxTokens: 2000,
    temperature: 0.2,
    signal,
  }, cfg)
  return { proposal: readHubProposal(textOf(res.content), packs, description), usage: res.usage }
}
