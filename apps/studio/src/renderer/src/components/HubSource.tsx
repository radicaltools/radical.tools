// ─── Which Hub the packs come from ───────────────────────────────────────────
//
// The open model's Hub (hub/projectHub.ts), wherever its packs are shown: its
// name, what is to know of it (it was not read, or its packs are those kept
// from before), and what the person can do about it. The Radical Hub dialog,
// from Settings, shows and changes the address.

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DEFAULT_HUB, hubName, hubNote } from '@radical/common/hubReader'
import { useHubStore } from '@radical/ui/store/hubStore'
import { keysOnTop } from '@radical/ui/components/keysHere'
import { acceptHub, changeHub, hubPlace, settingsHub, type HubPlace } from '../hub/projectHub'
import { closeHubDialog, openHubDialog, useHubDialog } from '../hub/hubDialog'
import { useDialogFocus } from './dialogKeys'

/** What is to know of the Hub, with what the person can do; nothing when it
 *  was read whole. `inDialog`: beside the address itself, which needs no way to it. */
export function HubStatus({ inDialog = false }: { inDialog?: boolean }): React.ReactElement | null {
  const hub = useHubStore((s) => s.hub)
  const loading = useHubStore((s) => s.loading)
  const fetchConcepts = useHubStore((s) => s.fetchConcepts)
  if (!hub || (hub.state === 'read' && !hub.problem)) return null
  const other = hub.state === 'not-accepted'
  return (
    <div className={`hub-status${hub.state === 'read' || hub.state === 'kept' ? '' : ' warn'}`} role="status">
      <p>{other
        ? <>Open decisions were not checked: this project takes its packs from the Hub <strong>{hubName(hub.hub)}</strong>, which you have not accepted in this Studio. The texts of its packs go into the model and to your AI provider.</>
        : hubNote(hub)}</p>
      <div className="hub-status-actions">
        {other
          ? <button type="button" className="nw-btn primary" onClick={() => void acceptHub(hub.hub)}>Accept this Hub</button>
          : <button type="button" className="nw-btn secondary" disabled={loading} onClick={() => void fetchConcepts(true)}>{loading ? 'Asking the Hub…' : 'Try again'}</button>}
        {!inDialog && <button type="button" className="nw-btn ghost" onClick={openHubDialog}>Another Hub…</button>}
      </div>
    </div>
  )
}

/** The Hub's name after a dot, which opens the dialog. */
export function HubName(): React.ReactElement | null {
  const hub = useHubStore((s) => s.hub)
  if (!hub?.hub) return null
  return <> · <button type="button" className="hub-name" title="The Hub this model takes its concern packs from. Change it…" onClick={openHubDialog}>{hubName(hub.hub)}</button></>
}

const WHERE: Record<HubPlace, string> = {
  repository: 'Kept in the repository\'s .radical/radical.json: everyone in the project, radical check and AI agents use it.',
  settings: 'This model is in no repository, so the address is kept in this Studio, for all such models.',
  unreachable: 'Studio cannot write this repository\'s .radical/radical.json, which names the Hub ("hub"). Change it there, or with radical hub use <address>.',
}

/** The address of the open model's Hub (Settings → Radical Hub…). */
export function HubDialog(): React.ReactElement | null {
  const open = useHubDialog((s) => s.open)
  return open ? <HubAddress /> : null
}

/** Before the dialogs under this one: Esc closes the top one only. */
function useCloseOnEscape(dialog: React.RefObject<HTMLDivElement>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || !keysOnTop(dialog.current, e)) return
      e.stopPropagation()
      closeHubDialog()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dialog])
}

function PackCount(): React.ReactElement | null {
  const read = useHubStore((s) => s.hub?.state === 'read')
  const packs = useHubStore((s) => s.concepts.length)
  return read ? <p className="hub-dialog-where" role="status">It has {packs} pack{packs === 1 ? '' : 's'}.</p> : null
}

function HubActions({ busy, ours, changed, onDefault }: { busy: boolean; ours: boolean; changed: boolean; onDefault: () => void }): React.ReactElement {
  return (
    <div className="hub-dialog-actions">
      {!ours && <button type="button" className="nw-btn ghost" disabled={busy} onClick={onDefault}>Use {hubName(DEFAULT_HUB)}</button>}
      <button type="submit" className="nw-btn primary" disabled={busy || !changed}>{busy ? 'Asking the Hub…' : 'Use this Hub'}</button>
    </div>
  )
}

function HubAddress(): React.ReactElement {
  const hub = useHubStore((s) => s.hub)
  const [place, setPlace] = useState<HubPlace | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, true)
  useCloseOnEscape(dialogRef)
  useEffect(() => {
    void hubPlace().then(setPlace)
    void useHubStore.getState().fetchConcepts()
  }, [])
  const now = hub?.hub || (place === 'settings' ? settingsHub() : '')
  const value = text ?? now
  const save = async (address: string): Promise<void> => {
    setBusy(true)
    setProblem(null)
    try { await changeHub(address); setText(null) } catch (error) { setProblem((error as Error).message) }
    setBusy(false)
  }
  return createPortal(
    <div className="milestone-modal-backdrop hub-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeHubDialog() }}>
      <div className="milestone-modal hub-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label="Radical Hub">
        <button type="button" className="ai-settings-close" onClick={closeHubDialog} aria-label="Close" title="Close (Esc)">✕</button>
        <h3 className="milestone-modal-title">Radical Hub</h3>
        <p className="hub-dialog-about">The Hub this model takes its concern packs from: ours, or one your company serves.</p>
        <form onSubmit={(e) => { e.preventDefault(); void save(value) }}>
          <label className="hub-dialog-field">
            <span>Address</span>
            <input className="nw-input" type="text" inputMode="url" spellCheck={false} autoComplete="off" value={value} readOnly={place === 'unreachable'}
              placeholder={DEFAULT_HUB} aria-describedby="hub-dialog-where" onChange={(e) => { setText(e.target.value); setProblem(null) }} />
          </label>
          {place && <p id="hub-dialog-where" className="hub-dialog-where">{WHERE[place]}</p>}
          {problem && <p className="hub-dialog-problem" role="alert">{problem}</p>}
          {!problem && text === null && <PackCount />}
          <HubStatus inDialog />
          {place !== 'unreachable' && <HubActions busy={busy} ours={now === DEFAULT_HUB} changed={!!place && !!text?.trim() && text !== now} onDefault={() => void save('')} />}
        </form>
      </div>
    </div>,
    document.body,
  )
}
