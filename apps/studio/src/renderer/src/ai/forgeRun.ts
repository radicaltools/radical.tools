// ─── Studio's own Radical Forge run, while its panel is hidden ──────────────
// Closing the Forge panel hides it: the run goes on (a stage being generated
// included), as an agent's run over MCP goes on whatever Studio shows. The
// Forge button shows what the hidden run is doing, as it shows an agent's
// run: working, or waiting for the user (questions to answer, a proposed
// refinement, a stage to review).

import { create } from 'zustand'
import { useDiagramStore } from '@radical/ui/store/diagramStore'

export type LocalForgePhase = 'working' | 'waiting'

export interface LocalForgeState {
  /** What the run does now; null with no run begun or the run finished. */
  phase: LocalForgePhase | null
  /** The title of the stage it is on. */
  stage: string | null
  /** Whether the panel is hidden with the run in it. */
  hidden: boolean
  /** A stage (or its wireframes) is being generated: it writes Designer's
   *  model, so Viewer and Presenter, which keep no edit, wait for it. */
  writing: boolean
}

export const useLocalForgeStore = create<LocalForgeState>(() => ({ phase: null, stage: null, hidden: false, writing: false }))

/** What is said when Viewer or Presenter is refused during a run. */
export const FORGE_WRITING_NOTICE = 'Radical Forge is running: Viewer and Presenter open once the run ends (Finish).'

/** Whether a run holds Studio in Designer: from Start to the run's end, its
 *  panel shown or hidden (a stage writes Designer's model; Viewer and
 *  Presenter keep no edit). */
export function forgeRunning(state: LocalForgeState = useLocalForgeStore.getState()): boolean {
  return state.phase !== null || state.writing
}

/** Whether a switch away from Designer must wait: it is refused, and said, during a run. */
export function forgeHoldsDesigner(): boolean {
  if (!forgeRunning()) return false
  useDiagramStore.getState().pushNotification(FORGE_WRITING_NOTICE, 'info')
  return true
}

/** The Forge button's title for a hidden run. */
export function localForgeTitle(state: LocalForgeState): string | null {
  if (!state.hidden || !state.phase) return null
  return state.phase === 'working'
    ? `Radical Forge is generating ${state.stage ?? 'a stage'} — click to open it`
    : `Radical Forge waits for you${state.stage ? ` at ${state.stage}` : ''} — click to open it`
}
