// Gives the diagram store Studio's documents to start from. Must be evaluated
// before the store module, so it imports nothing that imports the store.

import { configureDocumentBackend } from '@radical/ui/store/documentBackend'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { documents, readLocalDocument } from '../store/documentStore'
import { welcomePending } from './welcomeGate'

configureDocumentBackend({
  openActive(seed) {
    const { meta } = documents.ensureActive(seed)
    // The Welcome screen asks which model to open: none shows under it.
    if (welcomePending()) return { nodes: [], relations: [], metamodel: builtInGovernanceMetamodel() }
    return meta.source === 'ls' ? readLocalDocument(meta.id) : null
  },
  getActiveId: () => documents.getActiveId(),
})
