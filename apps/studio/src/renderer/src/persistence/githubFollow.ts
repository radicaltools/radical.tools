// A model read from GitHub is read again when the person asks, and, where a token is given, when a check
// made each minute finds the model on the branch changed: only the files that changed are asked for, and
// the model on screen is replaced in place, as after an edit made outside Studio.
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { documents } from '../store/documentStore'
import { loadingDocumentId, reloadActiveDocumentInPlace } from './autosave'
import { githubProblem, githubToken, refreshGithubModel } from './github'
import { welcomePending } from './welcomeGate'

/** How often a model read with a token is looked at again. Without one every look counts against
 *  GitHub's 60 requests an hour, so it is read again only when asked. */
export const FOLLOW_MS = 60_000

let busy = false

/** Reads the open model again from GitHub. `quiet` (the check each minute) says nothing unless it changed. */
export async function readAgainFromGitHub({ quiet = false }: { quiet?: boolean } = {}): Promise<void> {
  const id = documents.getActiveId()
  const meta = documents.listDocuments().find((d) => d.id === id)
  // Under the Welcome screen no model is open yet.
  if (!meta || meta.source !== 'gh' || !meta.repo || busy || loadingDocumentId() === id || welcomePending()) return
  busy = true
  const say = useDiagramStore.getState().pushNotification
  try {
    const { changed, files } = await refreshGithubModel(meta.repo, meta.ref)
    // Another model may be open by now: the next opening of this one reads it as it is.
    if (changed && documents.getActiveId() === id) {
      reloadActiveDocumentInPlace()
      say(`Read again from GitHub: ${files} ${files === 1 ? 'file' : 'files'} changed.`, 'info')
    } else if (!changed && !quiet) say(`${meta.repo} has not changed on GitHub since it was read.`, 'info')
  } catch (error) {
    if (!quiet) say(githubProblem(error), 'error')
  } finally {
    busy = false
  }
}

let following = false
/** Looks each minute whether the model on GitHub changed, while the page is on screen and a token is given. */
export function startGithubFollow(): void {
  if (following || typeof window === 'undefined') return
  following = true
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && githubToken()) void readAgainFromGitHub({ quiet: true })
  }, FOLLOW_MS)
}

startGithubFollow()
