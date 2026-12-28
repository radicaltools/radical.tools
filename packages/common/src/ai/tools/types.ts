// ─── Tool handler plumbing ───────────────────────────────────────────────────

import { own } from '../../own'
import type { DiagramFacade } from '../diagramFacade'

/** A tool as offered to a model (an AI chat provider or an MCP client). */
export interface ToolDef {
  name: string
  description: string
  /** Conservative common-subset JSON Schema (type/properties/required/enum/
   *  items/description/additionalProperties) — kept identical across every
   *  adapter so none has to translate a provider-specific schema dialect. */
  inputSchema: Record<string, unknown>
}

export interface ToolRunContext {
  diagram: DiagramFacade
  /** tempId or real id -> real id (identity when not a known tempId). */
  resolveId(id: string): string
  /** Record a newly created real id under a model-chosen tempId, for later
   *  tool calls in the same run to reference. */
  registerTempId(tempId: string, realId: string): void
  /** Clears the tempId map — call after reset_diagram, since prior tempIds
   *  point at nodes that no longer exist. */
  resetTempIds(): void
  /** Placement for a newly created node under `parentId` (undefined = the
   *  root), relative to that parent. Studio places a run's nodes in a
   *  landscape block beside what the canvas shows; the MCP server right of
   *  the last sibling. */
  placeNext(parentId?: string): { x: number; y: number }
}

export interface ToolResult {
  ok: boolean
  /** Fed back to the model as this call's tool_result content. */
  resultText: string
  added?: Partial<{ nodes: number; relations: number; views: number }>
  updated?: Partial<{ nodes: number; relations: number; views: number }>
  deleted?: Partial<{ nodes: number; relations: number; views: number }>
  focusNodeId?: string
}

export type ToolHandler = (input: unknown, ctx: ToolRunContext) => ToolResult

/** A tool that has to wait, e.g. for a layout run. */
export type AsyncToolHandler = (input: unknown, ctx: ToolRunContext) => Promise<ToolResult>

export function fail(resultText: string): ToolResult {
  return { ok: false, resultText }
}

/** What `tempId` leads to already, as an add's refusal; null when it is
 *  free. A second add with it took the name over: the relations written
 *  later went to the new element and the first stayed without any, in
 *  silence (issue #463). One whose element is gone is free again. */
export function tempIdTaken(tool: string, tempId: string, ctx: ToolRunContext): ToolResult | null {
  const id = ctx.resolveId(tempId)
  // Own keys only: a tempId may be any word, "constructor" too.
  const node = own(ctx.diagram.getNodes(), id)
  const view = own(ctx.diagram.getViews?.(), id)
  const sequence = own(ctx.diagram.getSequences?.(), id)
  const what = node ? `${node.type} "${node.label}"` : view ? `view "${view.name}"` : sequence ? `sequence "${sequence.name}"` : null
  if (!what) return null
  return fail(`${tool}: tempId "${tempId}" is taken, it leads to ${what} (${id}). Nothing was added: use that id if you mean the same one, or give a new one another tempId.`)
}

/** What an error about an unknown id adds: why a tempId that worked before
 *  is unknown now. */
export const unknownIdHint = 'It is neither an id of the model nor a tempId of this session: a tempId lasts only for the AI run or the MCP server process that added it. Give the element\'s real id.'

/** How many steps the model's sequences have, all together. */
export function sequenceStepCount(ctx: ToolRunContext): number {
  return Object.values(ctx.diagram.getSequences?.() ?? {}).reduce((n, q) => n + q.relationIds.length, 0)
}

/** What a delete says of the sequence steps it took out with its relations. */
export const stepsGone = (n: number): string => (n > 0 ? ` and ${n} sequence step${n === 1 ? '' : 's'} along its relation${n === 1 ? '' : 's'}` : '')
