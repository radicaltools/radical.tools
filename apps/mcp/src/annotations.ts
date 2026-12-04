import type { ToolAnnotations } from '@modelcontextprotocol/server'
import { READ_ONLY_TOOLS } from './folderModel'

/** Writing tools that change nothing already in the model or the run. */
const ADDING = new Set([
  'start_model',
  'add_node', 'add_relation', 'create_view', 'create_sequence', 'create_presentation', 'create_milestone',
  'assay_procedure', 'assay_read', 'assay_search', 'assay_facts', 'assay_add_sources',
])

const FAMILIES: Record<string, string> = { forge: 'Radical Forge', assay: 'Radical Assay', crucible: 'Radical Crucible' }

/** A tool's name for people: "add_node" is "Add node", "forge_start" is "Radical Forge: start". */
export function toolTitle(name: string): string {
  const [first, ...rest] = name.split('_')
  if (FAMILIES[first] && rest.length) return `${FAMILIES[first]}: ${rest.join(' ')}`
  const words = name.split('_').join(' ')
  return words[0].toUpperCase() + words.slice(1)
}

/** What a tool may do, for a client that asks before some of them. A writing
 *  tool counts as one that can remove, unless it only adds. Assay reads code,
 *  documents and running applications outside the model's repository. */
export function toolAnnotations(name: string): ToolAnnotations {
  const readOnlyHint = READ_ONLY_TOOLS.has(name)
  return {
    title: toolTitle(name),
    readOnlyHint,
    destructiveHint: !readOnlyHint && !ADDING.has(name),
    openWorldHint: name.startsWith('assay_'),
  }
}
