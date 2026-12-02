// The server without a model (ADR MCP server waits for a model): one tool,
// start_model, and no file written before it is called.
import { homedir } from 'node:os'
import { isAbsolute, join, parse, resolve } from 'node:path'
import { realpath } from 'node:fs/promises'
import { MODEL_FOLDER, findModelFolder, repositoryRoot } from '@radical/node-files/repositoryLayout'

export const START_MODEL_NAME = 'start_model'

export const START_MODEL = {
  description: 'This project has no Radical model yet. Call this only when the user asks for a model (an architecture model, ADRs, requirements, Radical Forge or Radical Assay). It opens the project\'s model, or starts a new empty one in .radical/model of the project, and the other Radical tools are listed after it.',
  inputSchema: {
    type: 'object',
    properties: {
      folder: { type: 'string', description: 'Where the model goes instead: an absolute path of a missing, empty or model folder. Give it only when the user names one.' },
    },
    additionalProperties: false,
  },
}

export const WAITING_INSTRUCTIONS =
  'This project has no Radical model yet, and only start_model is listed. Call it only when the user asks for a model; the tools named below are listed after it.'

/** The project the client works in. Claude Code names it; a variable the
 *  client left as it was written ("${CLAUDE_PROJECT_DIR}") names none. */
export function projectDirectory(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  const named = env.CLAUDE_PROJECT_DIR
  return named && isAbsolute(named) ? named : cwd
}

const real = (path: string): Promise<string> => realpath(path).catch(() => resolve(path))

/** The folder start_model opens or starts a model in. */
export async function newModelFolder(project: string, folder?: unknown): Promise<string> {
  if (folder !== undefined) {
    if (typeof folder !== 'string' || !isAbsolute(folder)) throw new Error('start_model: folder must be an absolute path')
    return folder
  }
  const found = await findModelFolder(project)
  if (found) return found
  const root = await repositoryRoot(project) ?? resolve(project)
  const path = await real(root)
  if (path === parse(path).root || path === await real(homedir())) {
    throw new Error(`start_model: ${root} is no project. Ask the user where the model goes and pass folder.`)
  }
  return join(root, MODEL_FOLDER)
}
