#!/usr/bin/env node
import { McpServer, fromJsonSchema, type RegisteredTool } from '@modelcontextprotocol/server'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { FolderModel, PRESETS, type OpenOptions } from './folderModel'
import { FORGE_PROCEDURE } from './forge'
import { ASSAY_PROCEDURE } from './assay'
import { CRUCIBLE_PROCEDURE } from './crucible'
import { displayVersion } from '@radical/common/version'
import { findModelFolder } from '@radical/node-files/repositoryLayout'
import { toolAnnotations, toolTitle } from './annotations'
import { START_MODEL, START_MODEL_NAME, WAITING_INSTRUCTIONS, newModelFolder, projectDirectory } from './startModel'

const USAGE = `Usage: radical-mcp [--folder <model-folder>] [--metamodel ${Object.keys(PRESETS).join('|')}]
  --folder     the Markdown model folder, absolute or relative to the working directory;
               a missing or empty folder becomes a new model. Without it: the
               project (CLAUDE_PROJECT_DIR, else the working directory) when it
               is a model folder, else the repository's .radical/model (or
               architecture/ of the old layout); with none there, the server
               waits for start_model and writes nothing before it
  --metamodel  the metamodel of a new model (default: radical)
  --version    print the version`

function parseArgs(args: string[]): { folder?: string } & OpenOptions {
  const values = new Map<string, string>()
  // Both --folder <path> and --folder=<path>, the form the MCP Registry describes.
  args = args.flatMap((arg) => {
    const [, flag, value] = /^(--(?:folder|metamodel))=(.*)$/s.exec(arg) ?? []
    return flag ? [flag, value] : [arg]
  })
  for (let i = 0; i < args.length; i += 2) {
    const [flag, value] = [args[i], args[i + 1]]
    if ((flag !== '--folder' && flag !== '--metamodel') || !value || values.has(flag)) throw new Error(USAGE)
    values.set(flag, value)
  }
  const folder = values.get('--folder')
  const metamodel = values.get('--metamodel')
  if (metamodel !== undefined && !(metamodel in PRESETS)) throw new Error(USAGE)
  return { folder, metamodel: metamodel as OpenOptions['metamodel'] }
}

const INSTRUCTIONS = [
  'Reads and edits one Radical Markdown model folder (C4 architecture plus governance records such as ADRs and requirements).',
  'Call get_model_summary first: besides counts it returns the metamodel in brief, the context message the other tools refer to:',
  'each type with where it may go and its valid `properties` keys, and the node-type pairs each relation type allows;',
  'get_model_summary with types gives a type in full (every enum option, visibility, layout). Use search_model for exact model data',
  'before changing it: lists and traversals answer in brief (one sentence an element); GET NODE <id> gives an element whole, FULL at the end of a query every field.',
  'When the user refers to "the selected" element, mockup or view (or "this one") without naming it, call get_selection: it returns what is selected on Studio\'s canvas for this folder.',
  'New nodes appear only in Studio\'s All elements view until you list them in a view (create_view, set_view_nodes).',
  'move_node changes a node\'s parent. New and moved nodes get a simple placement; call smart_layout afterwards to arrange the model or one view.',
  'A `need` node keeps raw free-text input (brief, notes, raw requirements) in its description; derive EARS `requirement` nodes from it rather than rewriting it, linking each requirement → need with `derives`.',
  'State machines (state-machine, state, pseudostate, event; transition, emits, lifecycle-of) model the lifecycle of one entity with SCXML semantics; get_model_summary\'s modelling rules say how to build one, and a transition\'s `event` and `raises` hold the ids (or tempIds) of event nodes.',
  'When you are asked to implement a change made in the model (a new or changed requirement, scenario, ADR or component), call get_changes: it lists the elements and relations changed since the model\'s version in git, with old and new values and what each relates to; views and layout are left out.',
  'Writes report the warnings they bring in; get_issues lists every rule the model breaks now, as the Validation list in Studio\'s metamodel editor does. Call it before you report work as done.',
  'Sequences (create_sequence) are ordered relation flows that dynamic views play; presentations are slides over views.',
  'Milestones are named copies of the model at phases of the system (e.g. "As-is", "Target 2027"): create_milestone saves the current model as the latest one, compare_milestones says what changed, and a slide can show a milestone.',
  'Metamodel tools (upsert_node_type, upsert_relation_type, …) change the types; the tool schemas refresh after them.',
  'Keep the model current as you work: write into it what you learn and decide when you learn and decide it, a few elements at a time (a need for what a person asks for, the requirements you derive from it, the elements that satisfy them, an ADR for each decision, a scenario for a requirement you test), and the model before the code. Add each question you ask a person and their answer to the need word for word; after you change requirements and before you write their code, call review_requirements and correct each requirement that does not say what the person said.',
  'Run Radical Forge only when the user asks for it: it turns a free-text description into requirements, a domain model, fitness functions, scenarios, state machines, processes, mockups and a C4 model, each stage filling gaps in the ones before and a review of the whole model at the end, the way Studio\'s Radical Forge does. Start with forge_start and follow the steps it returns, and leave out with forge_skip_stage the stages a system of its size does not need.',
  'To find the model in existing code (Radical Assay: one or several local repositories, this folder being their central model), start with assay_start and follow the steps it returns: every element cites the facts it rests on, and requirements are written only when the user accepts them.',
  'To test the code against the model (Radical Crucible: fuzzing with the rules checked after every step, exploratory rounds of agents, findings turned into tests that must fail without their fix), start with crucible_start and follow the steps it returns: each crucible_* tool runs one command of the radical CLI in the model\'s repository and returns what it printed.',
].join(' ')

const FORGE_ARGS = fromJsonSchema({
  type: 'object',
  properties: { description: { type: 'string', description: 'The system to forge, in plain language. Leave empty to be asked, or to start from an existing need.' } },
})

/** The `forge` prompt: Radical Forge as one command (a slash command in Claude Code). */
function forgePrompt(description: string): string {
  return [
    'Run Radical Forge on the model of the radical MCP server.',
    description
      ? `The system:\n"""\n${description}\n"""`
      : 'Ask me to describe the system first, or offer the needs already in the model (search_model: LIST NODES WHERE type = "need").',
    '',
    FORGE_PROCEDURE,
  ].join('\n')
}

const ASSAY_ARGS = fromJsonSchema({
  type: 'object',
  properties: { directories: { type: 'string', description: 'The code repositories\' directories, or a directory holding them. Leave empty to be asked.' } },
})

/** The `assay` prompt: Radical Assay as one command (a slash command in Claude Code). */
function assayPrompt(directories: string): string {
  return [
    'Run Radical Assay on the model of the radical MCP server: find the model in existing code.',
    directories ? `The code repositories: ${directories}` : 'Ask me for the code repositories\' directories first.',
    '',
    ASSAY_PROCEDURE,
  ].join('\n')
}

/**
 * The element and relation types a tool's schema lists come from the
 * metamodel the server saw last. The SDK checks a call against that schema
 * before the server reads the folder again, so a type that Studio, another
 * server or a hand edit had just added was refused until some other call
 * refreshed the schemas. Clients still see the lists; the call is checked
 * against the schema without them, and the handlers check the type against
 * the metamodel the call runs on.
 */
function openTypeEnums(schema: Record<string, unknown>): Record<string, unknown> {
  const properties = schema.properties as Record<string, Record<string, unknown>> | undefined
  if (!properties) return schema
  const open: Record<string, Record<string, unknown>> = {}
  for (const [key, prop] of Object.entries(properties)) {
    if ((key === 'type' || key === 'relationType') && Array.isArray(prop.enum)) {
      const { enum: _allowed, ...rest } = prop
      open[key] = { ...rest, type: 'string' }
    } else {
      open[key] = prop
    }
  }
  return { ...schema, properties: open }
}

/** A tool's schema as clients see it, checked without its type lists. */
function toolSchema(inputSchema: Record<string, unknown>): ReturnType<typeof fromJsonSchema> {
  const shown = fromJsonSchema(inputSchema)
  const checked = fromJsonSchema(openTypeEnums(inputSchema))
  return { '~standard': { ...checked['~standard'], jsonSchema: shown['~standard'].jsonSchema } }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (args.length === 1 && (args[0] === '--version' || args[0] === '-v')) {
    process.stdout.write(`${displayVersion()}\n`)
    return
  }
  const { folder: named, metamodel } = parseArgs(args)
  const project = projectDirectory()
  const folder = named ?? await findModelFolder(project)
  let model = folder ? await FolderModel.open(folder, { metamodel }) : undefined
  const server = new McpServer(
    { name: 'radical-folder', version: displayVersion() },
    { instructions: model ? INSTRUCTIONS : `${WAITING_INSTRUCTIONS} ${INSTRUCTIONS}` },
  )
  const registered = new Map<string, RegisteredTool>()
  const gone = new AbortController()
  const advertise = (model: FolderModel): void => {
    for (const tool of model.tools) {
      const existing = registered.get(tool.name)
      const schema = toolSchema(tool.inputSchema)
      if (existing) {
        existing.update({ description: tool.description, paramsSchema: schema })
        continue
      }
      registered.set(tool.name, server.registerTool(tool.name, {
        title: toolTitle(tool.name),
        description: tool.description,
        inputSchema: schema,
        annotations: toolAnnotations(tool.name),
      }, async (input, ctx) => {
        // Progress goes out only to a client that asked for it with a token.
        const token = ctx.mcpReq._meta?.progressToken
        const onProgress = token === undefined ? undefined : ({ progress, message }: { progress: number; message: string }) => {
          void ctx.mcpReq.notify({ method: 'notifications/progress', params: { progressToken: token, progress, message } })
        }
        const outcome = await model.call(tool.name, input, { onProgress, signal: AbortSignal.any([ctx.mcpReq.signal, gone.signal]) })
        if (outcome.toolsChanged) advertise(model)
        return { content: [{ type: 'text', text: outcome.text }], isError: !outcome.ok }
      }))
    }
  }
  // The Forge run status Studio shows names the client driving the run.
  const serve = (opened: FolderModel): void => {
    model = opened
    opened.clientName = () => server.server.getClientVersion()?.name
    advertise(opened)
  }
  if (model) {
    serve(model)
  } else {
    // ADR MCP server waits for a model: nothing is written before this call.
    let starting: Promise<{ text: string; ok: boolean }> | undefined
    const start = async (input: unknown): Promise<{ text: string; ok: boolean }> => {
      try {
        const target = await newModelFolder(project, (input as { folder?: unknown } | undefined)?.folder)
        serve(await FolderModel.open(target, { metamodel }))
        waiting.remove()
        return { ok: true, text: `The model is in ${target}. The other tools are listed now: call get_model_summary first.` }
      } catch (error) {
        return { ok: false, text: (error as Error).message }
      }
    }
    const waiting = server.registerTool(START_MODEL_NAME, {
      title: toolTitle(START_MODEL_NAME),
      description: START_MODEL.description,
      inputSchema: fromJsonSchema(START_MODEL.inputSchema),
      annotations: toolAnnotations(START_MODEL_NAME),
    }, async (input) => {
      // Two calls at once start one model.
      starting ??= start(input).finally(() => { starting = undefined })
      const { ok, text } = await starting
      return { content: [{ type: 'text', text }], isError: !ok }
    })
  }
  server.registerPrompt('forge', {
    title: 'Radical Forge',
    description: 'Turn a system description into requirements, a domain model, fitness functions, Gherkin scenarios, state machines, processes, mockups and a C4 model, one reviewed stage at a time.',
    argsSchema: FORGE_ARGS,
  }, (args) => {
    const { description } = (args ?? {}) as { description?: unknown }
    return { messages: [{ role: 'user', content: { type: 'text', text: forgePrompt(typeof description === 'string' ? description.trim() : '') } }] }
  })
  server.registerPrompt('assay', {
    title: 'Radical Assay',
    description: 'Find the model in existing code: C4 elements from the repositories\' units and the links between them, then scenarios from their tests with the requirements they verify, every element citing its evidence.',
    argsSchema: ASSAY_ARGS,
  }, (args) => {
    const { directories } = (args ?? {}) as { directories?: unknown }
    return { messages: [{ role: 'user', content: { type: 'text', text: assayPrompt(typeof directories === 'string' ? directories.trim() : '') } }] }
  })
  server.registerPrompt('crucible', {
    title: 'Radical Crucible',
    description: 'Test the code against the model: fuzz the rules after every step, explore with agents, and turn each finding into a test that fails without its fix, one command at a time.',
  }, () => ({ messages: [{ role: 'user', content: { type: 'text', text: `Run a cycle of Radical Crucible in the repository of the radical MCP server's model. Call crucible_start first.\n\n${CRUCIBLE_PROCEDURE}` } }] }))
  await server.connect(new StdioServerTransport())
  // The client is gone: stop instead of computing (and writing) a result nobody
  // will read. A running Smart Layout notices at its next step.
  process.stdin.once('end', () => {
    gone.abort()
    void Promise.resolve(model?.close()).then(() => process.exit(0))
  })
}

main().catch((error: unknown) => {
  process.stderr.write(`radical-mcp: ${(error as Error).message}\n`)
  process.exitCode = 1
})
