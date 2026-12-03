// A model that is only read (one read from GitHub): Studio offers no way to change it, and should one be
// found all the same, the perspective goes back to Viewer, where nothing of a model is edited or saved.
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { useDocumentsStore } from '../store/documentStore'

export const READ_ONLY_NOTICE = 'This model is read from GitHub and cannot be changed here. To edit it, clone its repository and open the folder.'

const readOnlyIn = (s: { activeId: string | null; docs: { id: string; source: string }[] }): boolean => !!s.activeId && s.docs.find((d) => d.id === s.activeId)?.source === 'gh'

/** Whether the open model is one Studio only reads. */
export const isReadOnlyDocument = (): boolean => readOnlyIn(useDocumentsStore.getState())
export const useReadOnlyDocument = (): boolean => useDocumentsStore(readOnlyIn)

let started = false
/** Keeps a read-only model in Viewer (or Presenter): Designer and the metamodel editor edit. */
export function startReadOnlyGuard(): void {
  if (started) return
  started = true
  const settle = (): void => {
    const mode = useDiagramStore.getState().appMode
    if (isReadOnlyDocument() && (mode === 'designer' || mode === 'metamodel')) useDiagramStore.getState().setAppMode('viewer')
  }
  useDiagramStore.subscribe((s, p) => { if (s.appMode !== p.appMode) settle() })
  useDocumentsStore.subscribe((s, p) => { if (s.activeId !== p.activeId || s.docs !== p.docs) settle() })
  settle()
}
