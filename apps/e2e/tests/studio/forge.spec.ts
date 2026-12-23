import type { Locator, Page, Route } from '@playwright/test'
import { test, expect, fixture } from '../../support/fixtures'
import { ModelFolder, test as folderTest } from '../../support/folder'
import { CHECK_RULES, FOLDER_RULES } from '@radical/common/check'
import { deserializeFromMdFolder } from '@radical/common/formats/mdFolder'

// Radical Forge asks for the view structure first: the Radical one (views of
// the viewpoints in folders, made as they fill) or the layer canvases. After
// each stage its Hub check asks what the model needs from the Hub's concern
// packs (those the model raises, those the AI proposes, as each group's scope
// rules pick them) and brings in what the user keeps; with
// layer canvases it files what each stage generates into the views
// Conceptual, Logical & physical and Governance, places it beside what the
// view already shows, and after the stage offers to keep it in a row, column
// or grid and to run Smart Layout. The AI provider is scripted: no network, no key.

interface ToolUse { name: string; input: Record<string, unknown> }

interface ScriptedStage {
  task: RegExp
  calls: ToolUse[] | ((prompt: string) => ToolUse[])
  /** Later rounds, each made from the whole conversation so far (the tool
   *  results included); none left, or an empty one, ends the stage. */
  followUps?: Array<(conversation: string) => ToolUse[]>
  /** The AI's last words, by the stage's prompt ("Done." by default). */
  answer?: (prompt: string) => string
}

/** What the scripted AI answers a Hub check with (hubCheck.ts): scope
 *  answers, packs it proposes, answers to the packs' questions. */
interface HubReply { scope?: unknown[]; packs?: unknown[]; answers?: unknown[] }

interface ScriptOptions {
  /** The Hub check's answer, by the prompt (which names the stage just
   *  finished). Without it the Hub's catalogue is empty for the run: no
   *  Hub check finds anything, and a test about something else goes from
   *  stage to stage as it did. */
  hub?: (prompt: string) => HubReply
  /** The clarify answer of the Requirements stage (none by default). */
  clarify?: unknown[]
}

/** Answers Anthropic Messages calls: no clarifying questions, and per stage
 *  one round of tool calls (or calls made from the stage's prompt), its
 *  follow-up rounds, then a summary; the Hub check as `options.hub` says. */
async function scriptAnthropic(page: Page, stages: ScriptedStage[], options: ScriptOptions = {}): Promise<string[]> {
  const stagePrompts: string[] = []
  // The Hub has no pack unless the test asks for the Hub check.
  if (!options.hub) await page.route(/\/hub\/v\d+\/index\.json$/, (route) => route.fulfill({ contentType: 'application/json', body: '[]' }))
  await page.addInitScript(() => {
    localStorage.setItem('radical-ai-settings', JSON.stringify({
      enabled: true,
      active: 'anthropic',
      providers: { anthropic: { apiKey: 'e2e', baseUrl: '', model: '' } },
    }))
  })
  await page.route('https://api.anthropic.com/v1/messages', async (route: Route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: Array<{ content: unknown }> }
    const reply = (content: unknown[], stop: string) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ model: 'claude-haiku-4-5', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 10 } }),
    })
    if (!body.tools) {
      const prompt = JSON.stringify(body.messages)
      // A wireframe: a small SVG.
      if (prompt.includes('wireframe')) return reply([{ type: 'text', text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect x="10" y="10" width="380" height="280" fill="none" stroke="#333"/><text x="20" y="40">Click & Collect</text></svg>' }], 'end_turn')
      // The Hub check after a stage.
      if (prompt.includes('Check what the model needs from the Hub')) {
        stagePrompts.push(prompt)
        return reply([{ type: 'text', text: JSON.stringify({ scope: [], packs: [], answers: [], ...(options.hub?.(prompt) ?? {}) }) }], 'end_turn')
      }
      // Clarify.
      const questions = options.clarify && prompt.includes('\\"Requirements\\" stage') ? options.clarify : []
      return reply([{ type: 'text', text: JSON.stringify(questions) }], 'end_turn')
    }
    const all = JSON.stringify(body.messages)
    if (all.includes('tool_result')) {
      // The stage by its task; a round is an assistant turn and the tool results after it.
      const stage = stages.find((s) => s.task.test(JSON.stringify(body.messages[0])))
      const followUp = stage?.followUps?.[(body.messages.length - 1) / 2 - 1]
      const calls = followUp?.(all) ?? []
      if (!calls.length) return reply([{ type: 'text', text: stage?.answer?.(JSON.stringify(body.messages[0])) ?? 'Done.' }], 'end_turn')
      return reply(calls.map((call, i) => ({ type: 'tool_use', id: `f${body.messages.length}-${i}`, name: call.name, input: call.input })), 'tool_use')
    }
    stagePrompts.push(all)
    const stage = stages.find((s) => s.task.test(all))
    if (!stage) return reply([{ type: 'text', text: 'Nothing to do.' }], 'end_turn')
    const calls = typeof stage.calls === 'function' ? stage.calls(all) : stage.calls
    if (!calls.length) return reply([{ type: 'text', text: stage.answer?.(all) ?? 'Done.' }], 'end_turn')
    return reply(calls.map((call, i) => ({ type: 'tool_use', id: `t${i}`, name: call.name, input: call.input })), 'tool_use')
  })
  return stagePrompts
}

/** The bar's main action after a stage: the Hub check, the next stage or the run's end. */
const ON = /^(Check the Hub|Go to .+|Finish the run) →$/
/** The bar's next pack of a Hub check. */
const NEXT_PACK = /^Next pack/

/** An item of the Forge panel's ⋯ menu. */
async function fromMenu(scope: Page | Locator, name: string): Promise<void> {
  await scope.getByRole('button', { name: /^More/ }).click()
  await scope.getByRole('menuitem', { name }).click()
}

/** Generates the stage once Forge has its questions (none: Generate). */
async function dropProposedPacks(scope: Page | Locator): Promise<void> {
  await scope.locator('button.forge-btn-primary:not([disabled])', { hasText: /^(Generate |Review the model$)/ }).click()
}

/** On to the Hub check's page of the questions of the pack named (one pack a
 *  page, after the project profile and the packs). */
async function hubPackPage(page: Page, name: string): Promise<Locator> {
  const hub = page.getByTestId('forge-hub')
  const next = page.getByRole('button', { name: NEXT_PACK })
  for (let i = 0; i < 40; i++) {
    if (await hub.locator('.forge-card-title', { hasText: `From the Hub — ${name}` }).count()) return hub
    await next.click()
  }
  throw new Error(`no page for the pack ${name}`)
}

/** On through the Hub check's pack pages left, then Bring in. */
async function bringIn(page: Page, twice = false): Promise<void> {
  const next = page.getByRole('button', { name: NEXT_PACK })
  while (await next.count()) await next.click()
  const button = page.getByRole('button', { name: 'Bring in' })
  if (twice) await button.evaluate((el: HTMLElement) => { el.click(); el.click() })
  else await button.click()
}

const requirement = (i: number): ToolUse => ({
  name: 'add_node',
  input: { tempId: `r${i}`, type: 'requirement', label: `Requirement ${i}`, properties: { ears_type: 'ubiquitous', action: `do thing ${i}` } },
})
const fitness = (i: number): ToolUse => ({
  name: 'add_node',
  input: { tempId: `f${i}`, type: 'fitness-fn', label: `Guardrail ${i}`, properties: { characteristic: 'performance-efficiency', metrics: `guardrail.duration <= ${i} s` } },
})

interface Doc {
  nodes: Array<{ id: string; type: string; label: string }>
  views: Array<{ id: string; name: string; nodeIds: string[]; layoutConstraints?: Array<{ type: string; columns?: number; nodeIds: string[] }> }>
}

test('Forge files each stage into its view and offers to arrange it', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  const stagePrompts = await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [1, 2, 3, 4, 5].map(requirement) },
    { task: /propose fitness functions/, calls: [1, 2].map(fitness) },
  ])
  await studio.open('v-context')

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()

  // The need opens the Conceptual view.
  const stored = async (): Promise<Doc> => await studio.storedDoc() as unknown as Doc
  const viewNamed = async (name: string) => (await stored()).views.find((v) => v.name === name)
  await expect.poll(async () => (await viewNamed('Conceptual'))?.nodeIds.length).toBe(1)
  const conceptual = (await viewNamed('Conceptual'))!
  await expect(page).toHaveURL(new RegExp(`/v/${conceptual.id}$`))

  // Requirements: into Conceptual, then the arrange questions.
  await dropProposedPacks(page)
  const arrange = page.locator('.forge-arrange')
  await expect(arrange).toContainText('Keep the 5 new elements on Conceptual in a')
  expect(stagePrompts[0]).not.toContain('Concerns already decided by Hub concern packs')
  await expect(arrange).toContainText('Run Smart Layout on Conceptual?')
  await expect.poll(async () => (await viewNamed('Conceptual'))!.nodeIds.length).toBe(6)
  const requirements = (await stored()).nodes.filter((n) => n.type === 'requirement').map((n) => n.id)
  expect((await viewNamed('Conceptual'))!.nodeIds).toEqual([conceptual.nodeIds[0], ...requirements])
  expect(await viewNamed('Governance')).toBeUndefined()
  // Placed beside the need in a block wider than tall.
  const boxes = await studio.boxes()
  const block = requirements.map((id) => boxes[id])
  const width = Math.max(...block.map((b) => b.x + b.width)) - Math.min(...block.map((b) => b.x))
  const height = Math.max(...block.map((b) => b.y + b.height)) - Math.min(...block.map((b) => b.y))
  expect(width).toBeGreaterThan(height)

  await arrange.getByRole('button', { name: 'Grid' }).click()
  await expect(arrange.getByRole('button', { name: '✓ Grid' })).toBeDisabled()
  await expect(arrange).toContainText('Conceptual: 5 elements in a grid of 3 columns.')
  await expect.poll(async () => (await viewNamed('Conceptual'))!.layoutConstraints)
    .toEqual([expect.objectContaining({ type: 'grid', columns: 3, nodeIds: requirements })])
  await arrange.getByRole('button', { name: 'Smart Layout' }).click()
  await expect(arrange.getByRole('button', { name: '✓ Smart Layout' })).toBeVisible({ timeout: 30_000 })

  // The domain model comes next; nothing to add here.
  await page.getByRole('button', { name: ON }).click()
  await page.getByRole('button', { name: 'Generate domain model' }).click()

  // Fitness functions: a Governance view of their own, made when they arrive.
  await page.getByRole('button', { name: ON }).click()
  await page.getByRole('button', { name: 'Generate fitness functions' }).click()
  await expect(arrange).toContainText('Keep the 2 new elements on Governance in a')
  await expect.poll(async () => (await viewNamed('Governance'))?.nodeIds.length).toBe(2)
  const guardrails = (await stored()).nodes.filter((n) => n.type === 'fitness-fn').map((n) => n.id)
  expect((await viewNamed('Governance'))!.nodeIds).toEqual(guardrails)
  await expect(page).toHaveURL(new RegExp(`/v/${(await viewNamed('Governance'))!.id}$`))
  await expect(studio.nodes).toHaveCount(2)
  await page.locator('.forge-panel').screenshot({ path: test.info().outputPath('forge-panel.png') })
  await page.screenshot({ path: test.info().outputPath('governance.png') })
})

test('Forge builds the domain model after the requirements and the state machines after the scenarios', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  const node = (tempId: string, type: string, label: string, parentId?: string, properties?: Record<string, unknown>): ToolUse =>
    ({ name: 'add_node', input: { tempId, type, label, ...(parentId ? { parentId } : {}), ...(properties ? { properties } : {}) } })
  const transition = (sourceId: string, targetId: string, properties: Record<string, unknown> = {}): ToolUse =>
    ({ name: 'add_relation', input: { sourceId, targetId, relationType: 'transition', properties } })
  const stagePrompts = await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    { task: /ubiquitous language/, calls: [
      node('lib', 'domain', 'Lending', undefined, { kind: 'core' }),
      node('loan', 'entity', 'Loan', 'lib', { kind: 'aggregate-root' }),
    ] },
    { task: /real lifecycle/, calls: [
      node('m', 'state-machine', 'Loan lifecycle', undefined, { subject: 'Loan' }),
      node('collected', 'event', 'BookCollected', 'm'),
      node('i', 'pseudostate', 'Start', 'm', { kind: 'initial' }),
      node('reserved', 'state', 'Reserved', 'm'),
      node('lent', 'state', 'Lent', 'm', { kind: 'final' }),
      transition('i', 'reserved'),
      transition('reserved', 'lent', { event: 'collected' }),
    ] },
  ])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()

  // Eleven steps on one line: description, the nine stages, finish.
  const steps = page.locator('.forge-step')
  // Description done: its dot carries ✓ (drawn, not text).
  await expect(steps.first()).toHaveClass(/done/)
  await expect(steps).toHaveText(['Description', 'Requirements', 'Domain', 'Fitness', 'Scenarios', 'States', 'Processes', 'Mockups', 'C4', 'Review', 'Finish'])
  const tops = await steps.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  // …without scrolling.
  expect(await page.locator('.forge-steps').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

  for (const stage of ['requirements', 'domain model', 'fitness functions', 'Gherkin scenarios']) {
    if (stage === 'requirements') await dropProposedPacks(page)
    else await page.getByRole('button', { name: `Generate ${stage}` }).click()
    await page.getByRole('button', { name: ON }).click()
  }
  await page.getByRole('button', { name: 'Generate state machines' }).click()
  await expect(page.locator('.forge-arrange')).toContainText('on States')

  const stored = async () => await studio.storedDoc() as unknown as Doc & { relations: Array<Record<string, unknown>> }
  await expect.poll(async () => (await stored()).views.find((v) => v.name === 'States')?.nodeIds.length).toBe(5)
  // The domain model is in a Domain view of its own, and in Conceptual.
  const domainView = (await stored()).views.find((v) => v.name === 'Domain')!
  expect(domainView.nodeIds).toHaveLength(2)
  expect((await stored()).views.find((v) => v.name === 'Conceptual')!.nodeIds).toEqual(expect.arrayContaining(domainView.nodeIds))
  const data = await stored()
  const id = (label: string) => data.nodes.find((n) => n.label === label)!.id
  expect(data.relations.find((r) => r.targetId === id('Lent'))!.event).toBe(id('BookCollected'))
  expect(stagePrompts.find((p) => p.includes('real lifecycle'))).toContain('Given is the source state')
  await expect(page).toHaveURL(new RegExp(`/v/${data.views.find((v) => v.name === 'States')!.id}$`))
  await expect(page.locator('.relation-label', { hasText: 'BookCollected' })).toBeVisible()
})

test('Forge asks for the view structure and files the run into the Radical one', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [1, 2].map(requirement) }])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()

  // Radical by default, in the radical model's folders; any viewpoint can be left out.
  const views = page.getByRole('group', { name: 'Views' })
  await expect(views.getByLabel(/Radical structure/)).toBeChecked()
  await expect(views).toContainText('in the folders Conceptual, Logical, Governance, made once something lands in it')
  // The whole-model viewpoints a view per element stands in for are left out.
  await views.getByRole('button', { name: 'Customise… (21 of 25 viewpoints)' }).click()
  await expect(views.getByRole('group', { name: 'Logical', exact: true }).getByLabel('Containers', { exact: true })).not.toBeChecked()
  await expect(views.getByRole('group', { name: 'Logical', exact: true }).getByRole('checkbox')).toHaveCount(8)
  await views.getByRole('group', { name: 'Conceptual', exact: true }).getByLabel('Specification').uncheck()
  await expect(views.getByRole('button', { name: 'Hide the viewpoints' })).toBeVisible()
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()

  type View = { id: string; name: string; folder?: string; viewpoint?: string; nodeIds: string[] }
  const made = async () => ((await studio.storedDoc()) as unknown as { views: View[] }).views
    .filter((v) => v.viewpoint).map((v) => [v.name, v.folder, v.nodeIds.length])
  // The need: a Traceability view in Conceptual, on screen; the architecture
  // already there: its views in Logical, the groups with a view of the
  // Bookstore system (none of the external Payment Provider) and of each of
  // its containers.
  const logical = [
    ['System context', 'Logical', 0],
    ['Containers of a system', 'Logical', 0], ['Bookstore', 'Logical', 0],
    ['Components of a container', 'Logical', 0], ['Web App', 'Logical', 0], ['API', 'Logical', 0],
    ['Container dependencies', 'Logical', 0],
  ]
  await expect.poll(made).toEqual([['Traceability', 'Conceptual', 0], ...logical])
  const traceability = ((await studio.storedDoc()) as unknown as { views: View[] }).views.find((v) => v.viewpoint === 'traceability')!
  await expect(page).toHaveURL(new RegExp(`/v/${traceability.id}$`))

  await dropProposedPacks(page)
  await expect(page.getByRole('button', { name: ON })).toBeVisible()
  // The views of requirements in Governance; nothing for Specification, which
  // was left out, or for viewpoints that show nothing yet.
  await expect.poll(made).toEqual([
    ['Traceability', 'Conceptual', 0],
    ...logical,
    ['Requirement coverage', 'Governance', 0],
    ['Requirement gaps', 'Governance', 0],
  ])
  await expect(page).toHaveURL(new RegExp(`/v/${traceability.id}$`))
  // No canvas shows the requirements: nothing to arrange.
  await expect(page.locator('.forge-arrange')).toHaveCount(0)
  // The structure is the run's: it cannot change once started.
  await page.locator('.forge-step', { hasText: 'Description' }).click()
  await expect(views.getByLabel(/Layer canvases/)).toBeDisabled()
})

test('Forge asks before it refines an earlier stage and applies only what the user accepts', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  // The id of a node the stage's model context lists, by its label.
  const idOf = (prompt: string, label: string): string => {
    const match = new RegExp(`\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\",\\\\"type\\\\":\\\\"requirement\\\\",\\\\"label\\\\":\\\\"${label}\\\\"`).exec(prompt)
    if (!match) throw new Error(`no ${label} in the prompt`)
    return match[1]
  }
  const conversations: string[] = []
  const stagePrompts = await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    {
      task: /ubiquitous language/,
      calls: (prompt) => [
        { name: 'add_node', input: { tempId: 'lib', type: 'domain', label: 'Lending', properties: { kind: 'core' } } },
        { name: 'add_node', input: { tempId: 'loan', type: 'entity', label: 'Loan', parentId: 'lib', properties: { kind: 'aggregate-root' } } },
        // Written directly, an earlier stage's element is refused.
        { name: 'add_node', input: { tempId: 'sneak', type: 'requirement', label: 'Sneaked in', properties: { ears_type: 'ubiquitous', action: 'appear unasked' } } },
        // A gap the domain model shows, and a vague requirement made precise: proposed.
        { name: 'propose_refinement', input: {
          reason: 'A loan ends with a return, which no requirement asks for.',
          changes: [
            { tool: 'add_node', input: { tempId: 'ret', type: 'requirement', label: 'Return books', properties: { ears_type: 'ubiquitous', action: 'take back a lent book' } } },
            { tool: 'update_node', input: { id: idOf(prompt, 'Requirement 1'), properties: { action: 'lend a book to a reader' } } },
          ],
        } },
      ],
      followUps: [
        (conversation) => {
          conversations.push(conversation)
          return [{ name: 'propose_refinement', input: {
            reason: 'Readers may want to keep a book longer.',
            changes: [{ tool: 'add_node', input: { tempId: 'renew', type: 'requirement', label: 'Renew loans', properties: { ears_type: 'ubiquitous', action: 'renew a loan' } } }],
          } }]
        },
        (conversation) => { conversations.push(conversation); return [] },
      ],
    },
  ])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()
  await dropProposedPacks(page)
  await expect(page.getByTestId('forge-refinements')).toHaveCount(0)
  await page.getByRole('button', { name: ON }).click()
  await page.getByRole('button', { name: 'Generate domain model' }).click()

  // The stage was told how to refine, with the gaps the requirements left.
  const domainPrompt = stagePrompts.find((p) => p.includes('ubiquitous language'))!
  expect(domainPrompt).toContain('Refine the whole model as you go.')
  expect(domainPrompt).toContain('propose it with propose_refinement')
  expect(domainPrompt).toMatch(/Requirement 1[\\"]+ derives from no need/)

  // The stage pauses on exactly what it would write.
  const proposal = page.getByTestId('forge-proposal')
  await expect(proposal).toContainText('A loan ends with a return, which no requirement asks for.')
  // A diff: each change with its element, each field by its label, old → new.
  const changes = proposal.locator('.forge-proposal-change')
  await expect(changes).toHaveCount(2)
  await expect(changes.nth(0)).toHaveAttribute('aria-label', 'Add requirement "Return books"')
  await expect(changes.nth(1)).toHaveAttribute('aria-label', 'Change requirement "Requirement 1"')
  await expect(changes.nth(0).locator('.forge-diff-op')).toHaveText('+ add')
  await expect(changes.nth(0).locator('.forge-pill-label')).toHaveText('Return books')
  await expect(changes.nth(0).locator('dt')).toHaveText(['EARS type', 'The system shall (action)'])
  await expect(changes.nth(0).locator('dd')).toHaveText(['ubiquitous', 'take back a lent book'])
  await expect(changes.nth(1).locator('.forge-diff-op')).toHaveText('~ change')
  await expect(changes.nth(1).locator('dd')).toHaveText(['do thing 1 → lend a book to a reader'])
  await expect(changes.nth(1).locator('.forge-diff-old')).toHaveText('do thing 1')
  // What the round did reads in full (the refused write wraps, no ellipsis),
  // and every step is in sight, the ✎ of the Domain step included.
  const refused = page.locator('.forge-progress-entry-text-inner', { hasText: 'refused' }).first()
  expect(await refused.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  const steps = (await page.locator('.forge-steps').boundingBox())!
  const finish = (await page.locator('.forge-step').last().boundingBox())!
  expect(finish.x + finish.width).toBeLessThanOrEqual(steps.x + steps.width + 1)
  // The step bar shows that the stage waits for the answer.
  const badge = page.locator('.forge-step', { hasText: 'Domain' }).getByTestId('forge-step-refined')
  await expect(badge).toHaveClass(/pending/)
  await expect(page.locator('.forge-step', { hasText: 'Domain' })).toHaveAttribute('title', /waiting for your answer to a proposed refinement/)
  const stored = async () => await studio.storedDoc() as unknown as { nodes: Array<Record<string, unknown>> }
  expect((await stored()).nodes.some((n) => n.label === 'Return books')).toBe(false)
  await page.locator('.forge-panel').screenshot({ path: test.info().outputPath('proposal.png') })
  await page.getByTestId('forge-bar').getByRole('button', { name: 'Make this change', exact: true }).click()

  // The next one is declined, with a reply.
  await expect(proposal).toContainText('Readers may want to keep a book longer.')
  await expect(badge).toHaveText('✎2')
  await proposal.getByLabel('Reply to the proposal').fill('Not for now: renewals come later.')
  await page.getByTestId('forge-bar').getByRole('button', { name: 'Leave it out' }).click()
  await expect(proposal).toHaveCount(0)

  // The AI was told: the direct write refused, the first proposal added, the second not, with the reply.
  await expect.poll(() => conversations.length).toBe(2)
  expect(conversations[0]).toContain('a requirement belongs to an earlier stage')
  expect(conversations[0]).toContain('The user added it.')
  expect(conversations[1]).toContain('The user did not add it')
  expect(conversations[1]).toContain('Not for now: renewals come later.')

  await expect.poll(async () => (await stored()).nodes.find((n) => n.label === 'Requirement 1')?.action).toBe('lend a book to a reader')
  const labels = (await stored()).nodes.map((n) => n.label)
  expect(labels).toContain('Return books')
  expect(labels).not.toContain('Renew loans')
  expect(labels).not.toContain('Sneaked in')

  // After the stage: no list to decide on, the refinements told as accepted.
  const refinements = page.getByTestId('forge-refinements')
  await expect(refinements.locator('summary')).toContainText('Refined 2 elements of earlier stages, as you accepted')
  await expect(refinements.locator('summary')).toContainText('1 proposal declined')
  await refinements.locator('summary').click()
  await expect(refinements.locator('li')).toHaveText(['added requirement "Return books"', 'changed requirement "Requirement 1" (action)'])
  await expect(page.locator('.forge-panel').getByRole('button', { name: /Reject/ })).toHaveCount(0)
  await expect(badge).toHaveText('✎2')
  await expect(badge).not.toHaveClass(/pending/)
  await expect(page.locator('.forge-step', { hasText: 'Domain' })).toHaveAttribute('title', /refined 2 elements of earlier stages \(requirement 2\)$/)
  await expect(page.getByTestId('forge-gaps').locator('summary')).toContainText(/\d+ open gaps? in the model/)
  await expect(page.getByTestId('forge-gaps').locator('summary')).toContainText('the next stage gets them')
  await page.locator('.forge-panel').screenshot({ path: test.info().outputPath('refinements-accepted.png') })
})

test('without an AI provider Radical Forge is offered disabled, with how to set one up, and asks nothing', async ({ page, studio }) => {
  await studio.seed()
  const asked: string[] = []
  page.on('request', (r) => { if (/index\.json|api\.anthropic\.com/.test(r.url())) asked.push(r.url()) })
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const item = page.getByRole('menuitem', { name: /Radical Forge…/ })
  await expect(item).toBeDisabled()
  await expect(item).toContainText('Needs an AI provider')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Open Radical Forge' })).toBeDisabled()
  await expect(page.locator('.forge-panel')).toHaveCount(0)
  expect(asked).toEqual([])
})

/** The bookstore with nothing in it but its views: a model Forge builds from scratch. */
const emptyRadical = async (studio: { seedDocument(json: string): Promise<void> }): Promise<void> => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  doc.nodes = []
  doc.relations = []
  for (const v of doc.views ?? []) { v.nodeIds = []; v.positions = {} }
  await studio.seedDocument(JSON.stringify(doc))
}

/** The C4 stage of a one-shop bookshop: readers use its storefront, which keeps the orders in a database. */
const bookshopC4: ToolUse[] = [
  { name: 'add_node', input: { tempId: 'reader', type: 'person', label: 'Reader' } },
  { name: 'add_node', input: { tempId: 'shop', type: 'system', label: 'Shop' } },
  { name: 'add_node', input: { tempId: 'web', type: 'webapp', label: 'Storefront', parentId: 'shop' } },
  { name: 'add_node', input: { tempId: 'db', type: 'database', label: 'Orders DB', parentId: 'shop' } },
  { name: 'add_relation', input: { sourceId: 'reader', targetId: 'web', relationType: 'interacts' } },
]

/** Through the stages to the one named, generating each and going on (the Hub checks between them find nothing). */
async function stagesTo(page: Page, last: string, first = 'domain model'): Promise<void> {
  const titles = ['domain model', 'fitness functions', 'Gherkin scenarios', 'state machines', 'processes', 'mockups', 'C4 model']
  for (const title of titles.slice(titles.indexOf(first))) {
    await page.getByRole('button', { name: ON }).click()
    await page.getByRole('button', { name: `Generate ${title}` }).click()
    await expect(page.getByRole('button', { name: ON })).toBeVisible({ timeout: 30_000 })
    if (title === last) return
  }
}

test('the Hub check before C4 brings in a pack the AI proposes, with its answers from the description, unbound; the stages before it are not checked, and C4 builds on it and binds it (Hub check before and after C4)', async ({ page, studio }) => {
  await emptyRadical(studio)
  const stagePrompts = await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    { task: /derive the C4/, calls: bookshopC4 },
  ], {
    hub: (prompt) => prompt.includes('finished the \\"Mockups\\" stage') ? {
      scope: [{ group: 'project', key: 'USERS', answer: 'public', because: 'Readers browse the catalogue' }, { group: 'project', key: 'DATA', answer: 'personal', because: 'a reservation needs a name' }],
      packs: [{ id: 'concern-authentication', because: 'readers reserve books, so who they are must be known' }],
      answers: [{ pack: 'concern-authentication', key: 'SIGN_IN', answer: 'own', because: 'an account in our shop' }],
    } : {},
  })
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await page.locator('.forge-textarea').fill('# Book shop\n\nReaders browse the catalogue and reserve books with an account in our shop.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()
  // Requirements asks no pack: its own questions only.
  await expect(page.locator('.forge-clarify-q', { hasText: /concern pack/i })).toHaveCount(0)
  await dropProposedPacks(page)
  // The stages that model what the system does go straight on: no Hub check between them.
  await expect(page.getByRole('button', { name: 'Go to Domain model →' })).toBeVisible()
  await stagesTo(page, 'mockups')
  await expect(page.getByTestId('forge-hub')).toHaveCount(0)
  await page.getByRole('button', { name: 'Check the Hub →' }).click()

  // The Hub check before C4: nothing in the model raises a pack yet; the AI proposes Authentication, with its reason.
  const hub = page.getByTestId('forge-hub')
  await expect(hub).toBeVisible()
  const auth = hub.locator('li[data-pack="concern-authentication"]')
  await expect(auth).toContainText('proposed: readers reserve books, so who they are must be known')
  // The project profile is asked, the AI's answer marked with the description's words; the pack's rule checks it.
  const users = hub.locator('.forge-clarify-q', { hasText: 'Who uses it?' })
  await expect(users.getByLabel('customers or anyone')).toBeChecked()
  await expect(users.locator('.forge-clarify-quote')).toHaveText('Readers browse the catalogue')
  // What it keeps about people, which the description implies and does not say: the AI's guess, shown as one.
  const data = hub.locator('.forge-clarify-q', { hasText: 'What does it keep about people?' })
  await expect(data.getByLabel('ordinary personal data')).toBeChecked()
  await expect(data.locator('.forge-guess')).toHaveText('A guess, not in your description: a reservation needs a name')
  await expect(data.locator('.forge-clarify-quote')).toHaveCount(0)
  await expect(auth.getByRole('checkbox')).toBeChecked()
  // A click on a pack's chip toggles it and moves nothing else: the page does not scroll away from Studio.
  await auth.locator('.forge-chip').click()
  await expect(auth.getByRole('checkbox')).not.toBeChecked()
  await auth.locator('.forge-chip').click()
  await expect(auth.getByRole('checkbox')).toBeChecked()
  expect(await page.evaluate(() => [window.scrollX, window.scrollY, document.documentElement.scrollTop, document.body.scrollTop, document.getElementById('root')?.getBoundingClientRect().top ?? 0])).toEqual([0, 0, 0, 0, 0])
  // Its own questions on a page of their own, the answers the description gives proposed.
  const page2 = await hubPackPage(page, 'Authentication')
  const sign = page2.locator('.forge-clarify-q', { hasText: 'How do people sign in?' })
  await expect(sign.getByLabel(/^our own accounts/)).toBeChecked()
  await expect(sign.locator('.forge-clarify-quote')).toHaveText('an account in our shop')
  await page.locator('.forge-panel').screenshot({ path: test.info().outputPath('hub-check.png') })
  await bringIn(page)
  await expect(page.locator('.forge-step.active')).toHaveText('C4')

  // In the model whole and unbound; the C4 stage is told it is decided.
  const stored = async () => await studio.storedDoc() as unknown as { nodes: Array<{ id: string; type: string; label: string; concern?: string }>; relations: Array<{ sourceId: string; targetId: string; relationType?: string }> }
  await expect.poll(async () => (await stored()).nodes.some((n) => n.type === 'adr')).toBe(true)
  const adr = (await stored()).nodes.find((n) => n.type === 'adr')!
  expect(adr).toMatchObject({ label: 'Authentication', concern: 'authentication' })
  expect((await stored()).relations.some((r) => r.sourceId === adr.id && r.relationType === 'constrains')).toBe(false)
  // C4 builds on it, makes what it is about, and binds it there.
  await page.getByRole('button', { name: 'Generate C4 model' }).click()
  await expect(page.getByRole('button', { name: ON })).toBeVisible({ timeout: 30_000 })
  const c4Prompt = stagePrompts.find((p) => p.includes('derive the C4'))!
  expect(c4Prompt).toContain('Authentication')
  expect(c4Prompt).toContain(adr.id)
  await expect.poll(async () => (await stored()).relations.some((r) => r.sourceId === adr.id && r.relationType === 'constrains')).toBe(true)
})

test('the Forge panel has one action bar: one row at every step, the main action at its right end, each button saying what it does, the rare actions in the ⋯ menu, and what Forge asks on top (One action bar, Buttons say what happens, Asks stand first)', async ({ page, studio }) => {
  await emptyRadical(studio)
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [requirement(1)] }], {
    clarify: [
      { id: 'cancel', question: 'Can a reader cancel?', kind: 'select', options: ['Yes', 'No'] },
      { id: 'hold', question: 'How long is a book held?', kind: 'select', options: ['3 days', '7 days'] },
      { id: 'notify', question: 'How is a reader told?', kind: 'select', options: ['E-mail', 'SMS'] },
    ],
    hub: (prompt) => prompt.includes('finished the \\"Mockups\\" stage') ? {
      packs: [{ id: 'concern-authentication', because: 'readers reserve books, so who they are must be known' }],
      answers: [{ pack: 'concern-authentication', key: 'SIGN_IN', answer: 'own', because: 'nobody needs an account' }],
    } : {},
  })
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  const panel = page.locator('.forge-panel')
  const bar = page.getByTestId('forge-bar')
  // One row: every button on the bar's line, the last at its right end, the bar never taller.
  const heights: number[] = []
  const oneRow = async (labels: Array<string | RegExp>): Promise<void> => {
    await expect(bar.getByRole('button')).toHaveText(labels)
    const box = (await bar.boundingBox())!
    heights.push(Math.round(box.height))
    const rows = await bar.getByRole('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { mid: Math.round(r.top + r.height / 2), right: r.right } }))
    expect(new Set(rows.map((r) => r.mid)).size, 'the buttons sit on one line').toBe(1)
    // No label runs out of its button: it fits, or is cut with an ellipsis inside it; the main action fits whole.
    const spill = await bar.getByRole('button').evaluateAll((bs) => bs.filter((b, i) => {
      const fits = b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1
      const style = getComputedStyle(b)
      return !fits && (i === bs.length - 1 || style.overflowX !== 'hidden' || style.textOverflow !== 'ellipsis')
    }).map((b) => `${b.textContent} (${b.scrollWidth}×${b.scrollHeight} in ${b.clientWidth}×${b.clientHeight})`))
    expect(spill, 'labels that run out of their button').toEqual([])
    expect(rows[rows.length - 1].right).toBeGreaterThan(box.x + box.width - 3)
  }

  await page.locator('.forge-textarea').fill('# Book shop\n\nReaders browse the catalogue and reserve books; nobody needs an account.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await oneRow(['Start with Requirements →'])
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()

  // The questions: one button saying what goes to the stage, without answers until one is chosen; Back names the step it goes back to.
  await expect(bar.getByRole('button', { name: 'Generate without answers' })).toBeVisible()
  await oneRow(['← Description', 'Generate without answers'])
  await panel.screenshot({ path: test.info().outputPath('bar-480.png') })
  // At its narrowest the bar is still one row, the main action whole.
  await page.evaluate(() => document.documentElement.style.setProperty('--forge-dock-w', '380px'))
  await oneRow(['← Description', 'Generate without answers'])
  await panel.screenshot({ path: test.info().outputPath('bar-380.png') })
  await page.evaluate(() => document.documentElement.style.removeProperty('--forge-dock-w'))
  // 2 of 3 answered: Forge decides the rest; all answered: your answers.
  await page.locator('.forge-clarify-q', { hasText: 'Can a reader cancel?' }).getByText('Yes', { exact: true }).click()
  await page.locator('.forge-clarify-q', { hasText: 'How long is a book held?' }).getByText('3 days', { exact: true }).click()
  await oneRow(['← Description', 'Generate with 2 answers'])
  await page.locator('.forge-clarify-q', { hasText: 'How is a reader told?' }).getByText('E-mail', { exact: true }).click()
  await oneRow(['← Description', 'Generate with your answers'])
  await bar.getByRole('button', { name: 'Generate with your answers' }).click()

  // The result: on to the next stage, the Hub left for C4; generating again, finishing here and a new run are in the ⋯ menu.
  await expect(bar.getByRole('button', { name: 'Go to Domain model →' })).toBeVisible()
  await oneRow(['← Description', 'Go to Domain model →'])
  await panel.getByRole('button', { name: /^More/ }).click()
  await expect(panel.getByRole('menuitem')).toHaveText(['Generate Requirements again', 'Finish here', 'New run…'])
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('menu')).toHaveCount(0)
  await expect(panel).toBeVisible()
  // Through the stages that model what the system does, to the Hub check before C4.
  await stagesTo(page, 'mockups')
  await oneRow(['← Processes', 'Check the Hub →'])
  await bar.getByRole('button', { name: 'Check the Hub →' }).click()

  // The Hub check stands first, under the stage's result folded into one line.
  const hub = page.getByTestId('forge-hub')
  await expect(hub).toBeVisible()
  const order = await page.locator('.forge-stage-card > *').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? el.className))
  expect(order.indexOf('forge-folded-result')).toBe(order.indexOf('forge-hub') - 1)
  expect(order.slice(0, order.indexOf('forge-folded-result')).every((c) => /forge-stage-head|forge-live/.test(c))).toBe(true)
  const folded = page.getByTestId('forge-folded-result')
  await expect(folded).not.toHaveAttribute('open', '')
  await expect(folded.locator(':scope > summary')).toContainText('Mockups · done · ')
  await oneRow(['← Processes', 'Leave out every pack', 'Next pack: 1 of 1 →'])
  await bar.getByRole('button', { name: 'Next pack: 1 of 1 →' }).click()
  await expect(hub.locator('.forge-card-title')).toHaveText('From the Hub — Authentication')
  await oneRow(['← Processes', 'Leave out this pack', 'Bring in 1 pack'])
  await expect(hub.getByRole('button', { name: 'Back to the packs' })).toBeVisible()
  await bar.getByRole('button', { name: 'Bring in 1 pack' }).click()
  await expect(page.locator('.forge-step.active')).toHaveText('C4')
  await oneRow(['← Mockups', 'Generate C4 model'])
  expect(new Set(heights).size, `the bar's height at every step: ${heights.join(', ')}`).toBe(1)
})

test('after the C4 stage the Hub check asks the project profile, checks what it switches on, checks a pack again when its answer changes, and records what is on and left out in one ADR (Hub check before and after C4)', async ({ page, studio }) => {
  await emptyRadical(studio)
  await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    { task: /derive the C4/, calls: bookshopC4 },
  ], {
    hub: (prompt) => prompt.includes('finished the \\"C4 model\\" stage')
      ? { scope: [{ group: 'project', key: 'DATA', answer: 'none', because: 'pick it up in the shop' }] }
      : {},
  })
  await startForge(page, studio)
  await dropProposedPacks(page)
  await stagesTo(page, 'C4 model')
  await page.getByRole('button', { name: ON }).click()

  // The packs the model raises, each with what it is open for.
  const hub = page.getByTestId('forge-hub')
  await expect(hub).toBeVisible({ timeout: 30_000 })
  const auth = hub.locator('li[data-pack="concern-authentication"]')
  const personal = hub.locator('li[data-pack="concern-personal-data"]')
  await expect(auth).toContainText('open for')
  await expect(personal).toContainText('open for Orders DB')
  // Authentication is on once people other than its makers use it; personal data only where there is some.
  await expect(auth.getByRole('checkbox')).toBeChecked()
  await expect(personal.getByRole('checkbox')).not.toBeChecked()
  const data = hub.locator('.forge-clarify-q', { hasText: 'What does it keep about people?' })
  await expect(data.getByLabel('nothing')).toBeChecked()
  await expect(data.locator('.forge-clarify-quote')).toHaveText('pick it up in the shop')
  // Another answer switches the pack on; back, it is off again.
  await data.getByLabel('ordinary personal data').check()
  await expect(personal.getByRole('checkbox')).toBeChecked()
  await data.getByLabel('nothing').check()
  await expect(personal.getByRole('checkbox')).not.toBeChecked()
  // One that is on, left out by hand: the only one the record names.
  const input = hub.locator('li[data-pack="concern-code-quality"]')
  await expect(input.getByRole('checkbox')).toBeChecked()
  await input.locator('.forge-chip').click()
  await expect(input.getByRole('checkbox')).not.toBeChecked()
  const raised = await hub.locator('li[data-pack]').count()
  const kept = await hub.locator('li[data-pack] input:checked').count()
  expect(kept).toBeGreaterThan(0)
  expect(kept).toBeLessThan(raised)
  // Checking the last pack of a long list keeps it in sight: the panel does not scroll away to nothing.
  await page.setViewportSize({ width: 1440, height: 480 })
  await hub.locator('li[data-pack]').last().scrollIntoViewIfNeeded()
  const last = hub.locator('li[data-pack]').last()
  const wasOn = await last.getByRole('checkbox').isChecked()
  await last.locator('.forge-chip').click()
  await expect(last.getByRole('checkbox')).toBeChecked({ checked: !wasOn })
  const sight = await page.evaluate(() => {
    const body = document.querySelector('.forge-panel .forge-body')!.getBoundingClientRect()
    const chip = [...document.querySelectorAll('[data-testid="forge-hub"] li[data-pack] .forge-chip')].pop()!.getBoundingClientRect()
    return chip.top >= body.top - 1 && chip.bottom <= body.bottom + 1
  })
  expect(sight, 'the clicked chip is in sight').toBe(true)
  // The panel itself never scrolls: its head, steps and bar stay where they are (it went white with the bar at its top).
  expect(await page.locator('.forge-panel').evaluate((el) => [el.scrollTop, el.scrollLeft])).toEqual([0, 0])
  await expect(page.locator('.forge-title-row')).toBeInViewport()
  await last.locator('.forge-chip').click()
  await page.setViewportSize({ width: 1440, height: 900 })
  // Pressed twice, it brings each pack in once.
  await bringIn(page, true)
  await expect(page.locator('.forge-step.active')).toHaveText('Review', { timeout: 30_000 })

  // What was kept came in bound where it applies; what was left out is one ADR, marked with each.
  type Saved = { nodes: Array<Record<string, unknown>>; relations: Array<Record<string, unknown>> }
  await expect.poll(async () => (await studio.storedDoc() as unknown as Saved).nodes.some((n) => n.type === 'adr' && n.concern_outcome === 'not-needed')).toBe(true)
  const saved = await studio.storedDoc() as unknown as Saved
  const web = saved.nodes.find((n) => n.label === 'Storefront')!
  const authAdrs = saved.nodes.filter((n) => n.type === 'adr' && n.concern === 'authentication')
  expect(authAdrs).toHaveLength(1)
  const constrained = (id: unknown) => saved.relations.filter((r) => r.sourceId === id && r.relationType === 'constrains').map((r) => r.targetId)
  expect(authAdrs.some((a) => constrained(a.id).some((t) => t === web.id || t === web.parentId))).toBe(true)
  const notNeeded = saved.nodes.filter((n) => n.type === 'adr' && n.concern_outcome === 'not-needed')
  expect(notNeeded).toHaveLength(1)
  expect(notNeeded[0]).toMatchObject({ status: 'accepted', label: 'Concerns not needed' })
  // What the profile switches off needs no record.
  expect(notNeeded[0].concern).toBe('code-quality')
})

/** Whether every button of `dialog` is the one a click at its centre hits. */
const clickable = (dialog: Locator): Promise<string[]> => dialog.getByRole('button').evaluateAll((buttons) => buttons
  .filter((b) => (b as HTMLElement).offsetParent)
  .filter((b) => {
    const r = b.getBoundingClientRect()
    return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })
  .map((b) => (b as HTMLElement).innerText.split('\n')[0] || b.getAttribute('aria-label') || '?'))

test('a dialog opened over Radical Forge is drawn over its panel, and Esc closes only that dialog', async ({ page, studio }) => {
  // F-0168: the panel's own layer (z-index 4000) lay over the Delete prompt,
  // the Models dialog, AI providers and About opened after it: none of their
  // buttons could be clicked. Esc closed Forge with the dialog over it.
  await studio.seed()
  await page.addInitScript(() => {
    localStorage.setItem('radical-ai-settings', JSON.stringify({ enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'e2e', baseUrl: '', model: '' } } }))
  })
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await expect(forge).toBeVisible()

  // The Delete prompt of an element selected beside the panel (the camera
  // settled first, and the click made again until it selects).
  await studio.settle()
  await expect(async () => {
    const at = await studio.nodes.evaluateAll((nodes) => {
      const panel = document.querySelector('.forge-panel')!.getBoundingClientRect()
      for (const node of nodes) {
        const b = node.getBoundingClientRect()
        for (const [x, y] of [[b.x + 8, b.y + 8], [b.right - 8, b.y + 8], [b.x + 8, b.bottom - 8], [b.right - 8, b.bottom - 8]]) {
          const beside = x < panel.left || x > panel.right || y < panel.top || y > panel.bottom
          if (beside && document.elementFromPoint(x, y)?.closest('.react-flow__node') === node) return { x, y, id: (node as HTMLElement).dataset.id! }
        }
      }
      return null
    })
    expect(at, 'an element beside the Forge panel').not.toBeNull()
    await page.mouse.click(at!.x, at!.y)
    await expect(studio.node(at!.id)).toHaveClass(/selected/, { timeout: 1000 })
  }).toPass()
  await page.keyboard.press('Delete')
  const prompt = page.locator('.milestone-modal', { has: page.locator('.milestone-modal-title', { hasText: /^Delete / }) })
  await expect(prompt).toBeVisible()
  expect(await clickable(prompt)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(prompt).toHaveCount(0)
  await expect(forge).toBeVisible()

  // Models, AI providers and About, from the toolbar and the rail's Settings.
  for (const { menu, item, name } of [
    { menu: 'Models', item: /Manage models/, name: 'Models' },
    { menu: 'Settings', item: 'AI providers…', name: 'AI provider settings' },
    { menu: 'Settings', item: 'About Radical Studio', name: 'About Radical Studio' },
  ]) {
    await page.getByRole('button', { name: menu, exact: true }).click()
    await page.getByRole('menuitem', { name: item }).click()
    const dialog = page.getByRole('dialog', { name })
    await expect(dialog).toBeVisible()
    expect(await clickable(dialog), name).toEqual([])
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(forge, name).toBeVisible()
  }
})

folderTest('Radical Forge put aside for the agent\'s Assay panel between two stages comes back where it was', async ({ page, studio }) => {
  // F-0169: the Assay button replaced Forge's panel, and the Forge button
  // then opened a new run on an empty Description: the run was lost.
  const folder = new ModelFolder(page)
  await folder.install()
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [1, 2].map(requirement) }])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await models.getByRole('button', { name: 'Actions for E2E' }).click()
  await models.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  await expect(models.locator('.docmgr-badge.md')).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await forge.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await forge.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await forge.getByRole('button', { name: 'Start with Requirements →' }).click()
  await dropProposedPacks(forge)
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  await expect(forge.locator('.forge-step.active')).toHaveText('Requirements')

  // An agent runs Assay with this folder as its central model.
  const now = new Date().toISOString()
  await folder.write('.state/assay-run.json', JSON.stringify({
    version: 1, client: 'claude-code', repositories: [{ name: 'orders', units: 1, facts: 12 }], sources: 0, startedAt: now, updatedAt: now, state: 'active',
    stages: ['c4', 'explore', 'documents', 'domain', 'processes', 'states', 'scenarios'].map((id, i) => ({ id, status: i === 0 ? 'working' : 'pending' })),
    proposals: { waiting: 0, accepted: 0, rejected: 0 },
  }))
  const assayButton = page.locator('.qs-assay-toggle')
  await expect(assayButton).toHaveAttribute('data-agent-phase', 'working', { timeout: 10_000 })
  await assayButton.click()
  const assay = page.getByRole('dialog', { name: 'Radical Assay — agent run' })
  await expect(assay).toBeVisible()
  await expect(forge).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(assay).toHaveCount(0)

  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await expect(forge.locator('.forge-step.active')).toHaveText('Requirements')
  // The run goes on: the next stage is offered.
  await forge.getByRole('button', { name: ON }).click()
  await expect(forge.getByRole('button', { name: 'Generate domain model' })).toBeVisible()
  await expect(forge.locator('.forge-step.done', { hasText: 'Requirements' })).toHaveCount(1)
  // Closed, it comes back where it was too; New run starts afresh.
  await forge.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await expect(forge.getByRole('button', { name: 'Generate domain model' })).toBeVisible()
  await fromMenu(forge, 'New run…')
  await expect(forge.locator('.forge-step.active')).toHaveText('Description')
  await expect(forge.locator('.forge-textarea')).toHaveValue('')
})

test('closing Radical Forge while a stage is generated hides it: the stage goes on, the Forge button says so, and it comes back where it was', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [1, 2].map(requirement) }])
  // The AI answers the stage's first round slowly: registered last, this
  // route runs first (Playwright runs routes in the reverse order), then
  // falls back to the script.
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: unknown[] }
    if (body.tools && body.messages.length === 1) await held
    await route.fallback()
  })
  await startForge(page, studio)
  await dropProposedPacks(page)
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await expect(forge.getByRole('button', { name: 'Stop this stage' })).toBeVisible()

  // Closed while it works: hidden, the stage still running.
  await page.keyboard.press('Escape')
  await expect(forge).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Open Radical Forge' })
  await expect(button).toHaveAttribute('data-run-phase', 'working')
  await expect(button).toHaveAttribute('title', 'Radical Forge is generating Requirements — click to open it')
  release()
  await expect.poll(async () => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'requirement').length).toBe(2)
  // Done, it waits for the user to review the stage.
  await expect(button).toHaveAttribute('data-run-phase', 'waiting')
  await expect(button).toHaveAttribute('title', 'Radical Forge waits for you at Requirements — click to open it')

  await button.click()
  await expect(forge.locator('.forge-step.active')).toHaveText('Requirements')
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  await expect(forge.getByTestId('forge-made').locator('.forge-pill')).toHaveCount(2)
  await expect(button).not.toHaveAttribute('data-run-phase', /.+/)
})

/** Opens Radical Forge on the bookstore with the Radical metamodel and starts a run. */
async function startForge(page: Page, studio: { seedDocument(json: string): Promise<void>; open(view: string): Promise<void> }): Promise<void> {
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await page.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()
}

const seedRadical = async (studio: { seedDocument(json: string): Promise<void> }): Promise<void> => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
}

test('skipped questions bring in no concern pack, and the stage is told the languages, as over MCP', async ({ page, studio }) => {
  await seedRadical(studio)
  const stagePrompts = await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [requirement(1)] }], {
    clarify: [{ id: 'cancel', question: 'Can a reader cancel?', kind: 'select', options: ['Yes', 'No'] }],
  })
  await startForge(page, studio)
  // The stage's own question, and no concern pack: the Hub check after the stage brings those in.
  await expect(page.locator('.forge-clarify-q', { hasText: 'Can a reader cancel?' })).toBeVisible()
  await expect(page.locator('.forge-clarify-q', { hasText: /concern pack/i })).toHaveCount(0)
  await page.getByRole('button', { name: 'Generate without answers' }).click()
  await expect(page.getByRole('button', { name: ON })).toBeVisible()
  const nodes = async () => (await studio.storedDoc() as unknown as Doc).nodes
  await expect.poll(async () => (await nodes()).filter((n) => n.type === 'requirement').map((n) => n.label)).toEqual(['Requirement 1'])
  expect((await nodes()).filter((n) => n.type === 'adr')).toEqual([])
  expect(stagePrompts[0]).not.toContain('Concerns already decided by Hub concern packs')
  // The languages, as the MCP brief says them: Studio asks for none, so the defaults.
  expect(stagePrompts[0]).toContain('Talk to the user in the language the description is written in')
  expect(stagePrompts[0]).toContain('Write the model in English, whatever language the description and the answers are in')
})

test('a stage that runs into the round limit is marked as stopped, to keep generating, generate again or go on with what it made', async ({ page, studio }) => {
  await seedRadical(studio)
  // Searches past the 40 rounds of a batch; kept going, the stage is told so and ends.
  const search = (conversation: string): ToolUse[] => conversation.includes('the user asked it to keep going') ? [] : [{ name: 'search_model', input: { query: 'LIST NODES WHERE type = "requirement"' } }]
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [requirement(1)], followUps: Array.from({ length: 45 }, () => search) }])
  await startForge(page, studio)
  await dropProposedPacks(page)
  const panel = page.locator('.forge-panel')
  const bar = page.getByTestId('forge-bar')
  await expect(panel.getByTestId('forge-stage-stopped')).toHaveText('This stage stopped after 40 rounds without finishing. Keep generating it, generate it again, or go on with what it made (⋯).', { timeout: 60_000 })
  const step = panel.locator('.forge-step', { hasText: 'Requirements' })
  await expect(step).toHaveClass(/stopped/)
  await expect(step.locator('.forge-step-dot')).toHaveAttribute('data-mark', '!')
  await expect(step).toHaveAttribute('title', /stopped after 40 rounds without finishing/)
  // The bar: generate it again, or keep generating it; going on with what it made is in the ⋯ menu.
  await expect(bar.getByRole('button')).toHaveText(['← Description', 'Generate Requirements again', 'Keep generating Requirements'])
  await panel.getByRole('button', { name: /^More/ }).click()
  await expect(panel.getByRole('menuitem', { name: 'Go on with what it made' })).toBeEnabled()
  await page.keyboard.press('Escape')
  // What it made stays: the requirement of its first round.
  const reqs = async () => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'requirement')
  await expect.poll(async () => (await reqs()).length).toBe(1)
  const first = (await reqs())[0]
  // Kept going, it goes on with what it made and ends; nothing of the first batch is taken out.
  await bar.getByRole('button', { name: 'Keep generating Requirements' }).click()
  await expect(bar.getByRole('button', { name: 'Go to Domain model →' })).toBeVisible({ timeout: 60_000 })
  await expect(step).not.toHaveClass(/stopped/)
  expect((await reqs()).map((n) => (n as unknown as { id: string }).id)).toContain((first as unknown as { id: string }).id)
})

test('a stage fixes the issues it brought in, in one more round, as the agent does over MCP with get_issues', async ({ page, studio }) => {
  await seedRadical(studio)
  const stagePrompts = await scriptAnthropic(page, [
    // The round of fixes: its prompt lists what the stage broke.
    { task: /it did not have before/, calls: (prompt) => {
      const machine = /"id":"([^"]+)","type":"state-machine"/.exec(prompt.replace(/\\"/g, '"'))![1]
      const open = /"id":"([^"]+)","type":"state","label":"Open"/.exec(prompt.replace(/\\"/g, '"'))![1]
      return [
        { name: 'add_node', input: { tempId: 'start', type: 'pseudostate', label: 'Start', parentId: machine, properties: { kind: 'initial' } } },
        { name: 'add_relation', input: { sourceId: 'start', targetId: open, relationType: 'transition' } },
      ]
    } },
    { task: /that have a real lifecycle/, calls: [
      { name: 'add_node', input: { tempId: 'sm', type: 'state-machine', label: 'Reservation lifecycle' } },
      { name: 'add_node', input: { tempId: 'open', type: 'state', label: 'Open', parentId: 'sm' } },
    ] },
  ])
  await startForge(page, studio)
  await dropProposedPacks(page)
  for (const title of ['requirements', 'domain model', 'fitness functions', 'gherkin scenarios']) {
    if (title !== 'requirements') await page.getByRole('button', { name: `Generate ${title}` }).click()
    await page.getByRole('button', { name: ON }).click()
  }
  await page.getByRole('button', { name: 'Generate state machines' }).click()
  await expect(page.getByRole('button', { name: ON })).toBeVisible({ timeout: 30_000 })
  const fixPrompt = stagePrompts.find((p) => p.includes('it did not have before'))!
  expect(fixPrompt).toContain('The \\"State machines\\" stage of Radical Forge is done, but it left the model with 2 issues')
  expect(fixPrompt).toContain('has child states but no initial pseudostate to enter them')
  // The issue it fixed is gone; the one it left is said.
  await expect(page.locator('.forge-stage-result')).toContainText('Fixed 1 of the 2 issues it brought in; 1 left.')
  await expect.poll(async () => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'pseudostate').map((n) => n.label)).toEqual(['Start'])
  await expect(page.getByTestId('forge-stage-stopped')).toHaveCount(0)
})

test('a proposal that would not apply is never put to the user: the AI is told to fix it', async ({ page, studio }) => {
  await seedRadical(studio)
  const conversations: string[] = []
  await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    {
      task: /ubiquitous language/,
      calls: [{ name: 'propose_refinement', input: {
        reason: 'A requirement that is not there.',
        changes: [
          { tool: 'add_node', input: { tempId: 'ret', type: 'requirement', label: 'Return books', properties: { ears_type: 'ubiquitous', action: 'take back a lent book' } } },
          { tool: 'update_node', input: { id: 'no-such-node', properties: { action: 'lend a book' } } },
        ],
      } }],
      followUps: [(conversation) => { conversations.push(conversation); return [] }],
    },
  ])
  await startForge(page, studio)
  await dropProposedPacks(page)
  await page.getByRole('button', { name: ON }).click()
  await page.getByRole('button', { name: 'Generate domain model' }).click()
  await expect(page.getByRole('button', { name: ON })).toBeVisible()
  // Never asked: no proposal card, nothing written, and the AI told why.
  await expect(page.getByTestId('forge-proposal')).toHaveCount(0)
  expect(conversations[0]).toContain('Change 2 (update_node) failed, so nothing was written')
  expect(conversations[0]).toContain('Fix the proposal before you ask the user.')
  await expect.poll(async () => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'requirement').length).toBe(1)
  expect((await studio.storedDoc() as unknown as Doc).nodes.map((n) => n.label)).not.toContain('Return books')
})

test('after the Mockups stage Forge asks, on top of the result, to draw the wireframes of the new screens', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [
    { task: /user-facing screens/i, calls: [
      { name: 'add_node', input: { tempId: 'm1', type: 'mockup', label: 'Reserve screen' } },
      { name: 'add_node', input: { tempId: 'm2', type: 'mockup', label: 'Pick-up screen' } },
    ] },
  ])
  await startForge(page, studio)
  await dropProposedPacks(page)
  for (const title of ['domain model', 'fitness functions', 'gherkin scenarios', 'state machines', 'processes', 'mockups']) {
    await page.getByRole('button', { name: ON }).click()
    await page.getByRole('button', { name: `Generate ${title}` }).click()
  }
  // Asked where it is seen: the first thing of the result.
  const ask = page.getByTestId('forge-wireframes')
  await expect(ask).toHaveClass(/forge-ask/)
  await expect(ask.locator('.forge-card-title')).toHaveText('Draw the wireframes of the 2 screens?')
  const first = await page.locator('.forge-stage-card > *').evaluateAll((els) => els.findIndex((el) => el.matches('[data-testid="forge-wireframes"]')))
  const tiles = await page.locator('.forge-stage-card > *').evaluateAll((els) => els.findIndex((el) => el.matches('.forge-stage-result')))
  expect(first).toBeLessThan(tiles)
  // Skipped, it stays as a quiet card, to draw them later.
  await page.getByTestId('forge-bar').getByRole('button', { name: 'Skip the wireframes' }).click()
  await expect(ask).not.toHaveClass(/forge-ask/)
  await ask.getByRole('button', { name: 'Draw 2 wireframes' }).click()
  await expect(ask.locator('.forge-card-meta')).toHaveText('2 of 2 drawn')
  await expect(ask.locator('.forge-pill')).toHaveText(['MOCKUPReserve screen', 'MOCKUPPick-up screen'].map((t) => t.replace('MOCKUP', 'UI')))
  await expect.poll(async () => (await studio.storedDoc() as unknown as { nodes: Array<{ type: string; wireframe?: string }> }).nodes.filter((n) => n.type === 'mockup' && n.wireframe?.startsWith('<svg')).length).toBe(2)
  // A wireframe whose title has a bare & ("Click & Collect") is drawn on the canvas, not left blank.
  const drawn = page.locator('.react-flow__node img[src^="data:image/svg+xml"]')
  await expect(drawn).toHaveCount(2)
  await expect.poll(async () => drawn.evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).naturalWidth))).toEqual([expect.any(Number), expect.any(Number)])
  expect(await drawn.evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))).toBe(true)
})

test('during a run Studio stays in Designer: Viewer and Presentations are greyed from Start to the end of the run', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [1, 2].map(requirement) }])
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: unknown[] }
    if (body.tools && body.messages.length === 1) await held
    await route.fallback()
  })
  const viewer = page.getByRole('button', { name: 'Viewer', exact: true })
  const presentations = page.getByRole('button', { name: /^Presentations/ })
  const designer = page.getByRole('button', { name: 'Designer', exact: true })
  await startForge(page, studio)
  await dropProposedPacks(page)
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await expect(forge.getByRole('button', { name: 'Stop this stage' })).toBeVisible()
  // While a stage writes, and between stages too: greyed, saying why.
  await expect(viewer).toBeDisabled()
  await expect(viewer).toHaveAttribute('title', /Radical Forge is running/)
  await expect(presentations).toBeDisabled()
  release()
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  await expect(viewer).toBeDisabled()
  await expect(designer).toHaveClass(/active/)
  await expect.poll(async () => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'requirement').length).toBe(2)
  // Hidden, the run goes on, and holds Designer still.
  await page.keyboard.press('Escape')
  await expect(viewer).toBeDisabled()
  // The run's end lets Viewer and Presentations open again.
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await fromMenu(forge, 'Finish here')
  await expect(viewer).toBeEnabled()
  await expect(presentations).toBeEnabled()
  await viewer.click()
  await expect(viewer).toHaveClass(/active/)
})

test('Radical Forge is a column at the right by default: the rest of the window narrows instead of being covered, and it floats on request', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  const forge = page.locator('.forge-panel')
  const width = page.viewportSize()!.width
  // Docked: the panel at the right edge, the app beside it.
  await expect(forge).toHaveClass(/docked/)
  const panel = (await forge.boundingBox())!
  const app = (await page.locator('.app-layout').boundingBox())!
  expect(Math.round(panel.x + panel.width)).toBe(width)
  expect(Math.round(app.x + app.width)).toBeLessThanOrEqual(Math.round(panel.x) + 1)
  // Floated: over the middle, the app the whole width again; the choice is kept.
  await page.getByRole('button', { name: 'Float over the model' }).click()
  await expect(forge).not.toHaveClass(/docked/)
  expect(Math.round((await page.locator('.app-layout').boundingBox())!.width)).toBe(width)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  await expect(page.locator('.forge-panel')).not.toHaveClass(/docked/)
  await page.getByRole('button', { name: 'Dock to the right' }).click()
  await expect(page.locator('.forge-panel')).toHaveClass(/docked/)
})

test('a run is kept across a reload: it comes back on its stage, and a stage the reload cut off is made again without doubling what it made', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [1, 2].map(requirement) },
    { task: /ubiquitous language/, calls: [{ name: 'add_node', input: { tempId: 'd', type: 'domain', label: 'Lending', properties: { kind: 'core' } } }] },
  ])
  // The domain stage's last answer is held: the reload comes while it is generated.
  let holdDomain = true
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: unknown[] }
    if (holdDomain && body.tools && body.messages.length > 1 && JSON.stringify(body.messages).includes('ubiquitous language')) return
    await route.fallback()
  })
  await startForge(page, studio)
  await dropProposedPacks(page)
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  const nodes = async () => (await studio.storedDoc() as unknown as Doc).nodes
  await expect.poll(async () => (await nodes()).filter((n) => n.type === 'requirement').length).toBe(2)

  // Reloaded between stages: the run is there, on Requirements, its result shown.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Open Radical Forge' })).toHaveAttribute('data-run-phase', 'waiting')
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await expect(forge.locator('.forge-step.active')).toHaveText('Requirements')
  await expect(forge.getByTestId('forge-made').locator('.forge-pill')).toHaveCount(2)
  await forge.getByRole('button', { name: ON }).click()
  await forge.getByRole('button', { name: 'Generate domain model' }).click()
  await expect.poll(async () => (await nodes()).filter((n) => n.type === 'domain').length).toBe(1)

  // Reloaded while the domain stage is generated: it says so, and Generate takes out what it made first.
  await page.waitForTimeout(400)
  await page.reload()
  holdDomain = false
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await expect(forge.getByTestId('forge-interrupted')).toBeVisible()
  await forge.getByRole('button', { name: 'Generate domain model' }).click()
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  await expect(forge.getByTestId('forge-interrupted')).toHaveCount(0)
  await expect.poll(async () => (await nodes()).filter((n) => n.type === 'domain').length).toBe(1)
  expect((await nodes()).filter((n) => n.type === 'requirement')).toHaveLength(2)

  // Done forgets the run: the next opening starts afresh.
  await fromMenu(forge, 'Finish here')
  await forge.getByRole('button', { name: 'Close Forge' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  await expect(forge.locator('.forge-step.active')).toHaveText('Description')
})

test('a requirement rests on the words of the need: the answers go into the need, a missing quote is fixed in the round of fixes, and the quote shows', async ({ page, studio }) => {
  await seedRadical(studio)
  await page.addInitScript(() => {
    localStorage.setItem('radical-ai-settings', JSON.stringify({ enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'e2e', baseUrl: '', model: '' } } }))
  })
  const prompts: string[] = []
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: unknown[] }
    const all = JSON.stringify(body.messages).replace(/\\"/g, '"')
    const reply = (content: unknown[], stop: string) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ model: 'm', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } }) })
    if (!body.tools) {
      const questions = /"Requirements" stage/.test(all) ? [{ id: 'cancel', question: 'Can a reader cancel?', kind: 'select', options: ['Yes, until it is ready', 'No'] }] : []
      return reply([{ type: 'text', text: JSON.stringify(questions) }], 'end_turn')
    }
    if (body.messages.length > 1) return reply([{ type: 'text', text: 'Done.' }], 'end_turn')
    prompts.push(all)
    if (all.includes('it did not have before')) {
      // The round of fixes: the quote the requirement lacks.
      const req = /"id":"([^"]+)","type":"requirement","label":"Cancel a reservation"/.exec(all)![1]
      const relId = new RegExp(`"id":"([^"]+)","sourceId":"${req}"`).exec(all)![1]
      return reply([{ type: 'tool_use', id: 'q', name: 'update_relation', input: { id: relId, properties: { quote: 'Yes, until it is ready' } } }], 'tool_use')
    }
    if (all.includes('extract its functional requirements')) {
      const need = /"id":"([^"]+)","type":"need"/.exec(all)![1]
      return reply([
        { type: 'tool_use', id: 'a', name: 'add_node', input: { tempId: 'r1', type: 'requirement', label: 'Cancel a reservation', properties: { ears_type: 'ubiquitous', action: 'let a reader cancel a reservation until it is ready' } } },
        { type: 'tool_use', id: 'b', name: 'add_relation', input: { sourceId: 'r1', targetId: need, relationType: 'derives' } },
      ], 'tool_use')
    }
    return reply([{ type: 'text', text: 'Done.' }], 'end_turn')
  })
  await startForge(page, studio)
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await forge.locator('.forge-clarify-q', { hasText: 'Can a reader cancel?' }).getByText('Yes, until it is ready').click()
  await forge.getByRole('button', { name: 'Generate with your answers' }).click()
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()

  // The question and the answer in the need, word for word.
  const nodes = async () => (await studio.storedDoc() as unknown as { nodes: Array<{ type: string; label: string; description?: string }> }).nodes
  await expect.poll(async () => (await nodes()).find((n) => n.type === 'need')?.description).toContain('Q: Can a reader cancel?\nA: Yes, until it is ready')
  // The stage was asked for the quote, and the round of fixes was told it lacks one.
  expect(prompts[0]).toContain('set `properties.quote` to the words of the')
  expect(prompts.find((p) => p.includes('it did not have before'))).toContain('derives from need "Click & collect" without quoting the words it rests on')
  // The quote, in the stage's result and on the requirement's card.
  await expect(forge.getByTestId('forge-made').locator('.forge-quote')).toHaveText('Yes, until it is ready')
  await forge.getByTestId('forge-made').getByRole('button', { name: /Cancel a reservation/ }).click()
  const restsOn = page.locator('[data-fold="rests-on"]')
  await expect(restsOn).toContainText('Rests on · 1')
  await expect(restsOn).toContainText('quoted')
  await restsOn.getByRole('button', { name: /Rests on/ }).click()
  await expect(restsOn.locator('.pp-rests-quote')).toHaveText('Yes, until it is ready')
})

test('the Review goes through the open gaps one at a time, fixing each or saying why it does not apply, and reports what came of each (Review goes one by one)', async ({ page, studio }) => {
  await seedRadical(studio)
  const stagePrompts = await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    // One gap a call: a requirement without a scenario gets one, at the
    // second try, once the AI hears its first did not fix it; any other
    // does not apply.
    { task: /goes through the model's open gaps one at a time/, calls: (prompt) => {
      const m = /\(rule requirement-without-scenario, element ([^)]+)\)/.exec(unescape(prompt))
      return m && prompt.includes('It is still there, so your change did not fix it') ? [
        { name: 'add_node', input: { tempId: 'sc', type: 'scenario', label: `Scenario of ${m[1]}`, properties: { given: 'a reader', when: 'they reserve', then: 'it is held' } } },
        { name: 'add_relation', input: { sourceId: 'sc', targetId: m[1], relationType: 'verifies' } },
      ] : []
    }, answer: (prompt) => /requirement-without-scenario/.test(prompt) ? 'FIXED: added a scenario.' : 'NOT APPLICABLE: the description does not ask for it.' },
  ])
  await startForge(page, studio)
  await dropProposedPacks(page)
  await stagesTo(page, 'C4 model')
  await page.getByRole('button', { name: ON }).click()
  await expect(page.locator('.forge-step.active')).toHaveText('Review', { timeout: 30_000 })
  await dropProposedPacks(page)
  await expect(page.getByRole('button', { name: ON })).toBeVisible({ timeout: 60_000 })
  // One prompt a gap, each naming only its own.
  const gapPrompts = stagePrompts.filter((p) => p.includes('goes through the model\'s open gaps one at a time') && !p.includes('The model was checked again after your change'))
  expect(gapPrompts.length).toBeGreaterThan(1)
  for (const p of gapPrompts) expect((p.match(/\(rule [a-z-]+(, element [^)]+)?\)/g) ?? []).length).toBe(1)
  // What came of each: the missing scenario fixed, the rest not applicable with the AI's reason.
  const outcomes = page.getByTestId('forge-review-outcomes')
  await expect(outcomes.locator(':scope > summary')).toContainText(`${gapPrompts.length} gaps, one by one`)
  await expect(outcomes.locator('li[data-outcome="fixed"]').first()).toContainText('No scenario verifies requirement "Requirement 1". added a scenario.')
  await expect(outcomes.locator('li[data-outcome="not-applicable"]').first()).toContainText('the description does not ask for it')
  await expect(page.getByTestId('forge-notes')).toContainText('one by one')
  // The first try said fixed and changed nothing: the AI heard so in the
  // same conversation, and its second try fixed it.
  const tries = stagePrompts.filter((p) => p.includes('The model was checked again after your change'))
  expect(tries).toHaveLength(1)
  expect(tries[0].replace(/\\"/g, '"')).toMatch(/It is still there, so your change did not fix it: No scenario verifies requirement "Requirement 1"\. \(rule requirement-without-scenario, element /)
  expect(tries[0]).toContain('FIXED: added a scenario.')
})

folderTest('a run ends with the model passing its check.json: the Hub check brings in the packs kept, records those left out as not needed, and at Finish what is left failing goes to the AI, the implementation left out', async ({ page, studio }) => {
  const folder = new ModelFolder(page)
  await folder.install()
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  const unescape = (prompt: string) => prompt.replace(/\\"/g, '"')
  const stagePrompts = await scriptAnthropic(page, [
    // What the check fails, one finding at a time: the AI satisfies the requirement it names.
    { task: /goes through the model's findings of radical check/, calls: (prompt) => {
      const text = unescape(prompt).replace(/\\n/g, '\n')
      const container = (doc.nodes as Array<{ id: string; type: string }>).find((n) => n.type === 'container')!.id
      return [...text.matchAll(/\(rule requirement-unsatisfied, element ([^)]+)\)/g)].map((m) => ({ name: 'add_relation', input: { sourceId: container, targetId: m[1], relationType: 'satisfies' } }))
    } },
    { task: /extract its functional requirements/, calls: [requirement(1)] },
    // A scenario without tests: they come with the code, so the check leaves it out.
    { task: /write 1-3 Gherkin/, calls: (prompt) => {
      const found = /"id":"([^"]+)","type":"requirement","label":"Requirement 1"/.exec(unescape(prompt))
      if (!found) return []
      return [
        { name: 'add_node', input: { tempId: 's1', type: 'scenario', label: 'Do thing 1', properties: { given: 'a shopper', when: 'they do thing 1', then: 'it is done' } } },
        { name: 'add_relation', input: { sourceId: 's1', targetId: found[1], relationType: 'verifies' } },
      ]
    } },
  ], { hub: () => ({}) })
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await models.getByRole('button', { name: 'Actions for E2E' }).click()
  await models.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  await expect(models.locator('.docmgr-badge.md')).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
  // The project's gate: every rule off but three errors.
  const rules = Object.fromEntries([...CHECK_RULES, ...FOLDER_RULES].map((r) => [r.id, 'off']))
  await folder.write('check.json', JSON.stringify({ rules: { ...rules, 'requirement-unsatisfied': 'error', 'scenario-without-metrics': 'error', 'concern-unaddressed': 'error' } }))

  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await forge.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await forge.getByRole('group', { name: 'Views' }).getByLabel(/Layer canvases/).check()
  await forge.getByRole('button', { name: 'Start with Requirements →' }).click()
  await dropProposedPacks(forge)
  // The stages that model what the system does go straight on, the Hub left for C4.
  for (const title of ['Domain', 'Fitness', 'Scenarios', 'States', 'Processes', 'Mockups']) {
    await forge.getByRole('button', { name: ON }).click({ timeout: 30_000 })
    await expect(forge.locator('.forge-step.active')).toHaveText(title, { timeout: 30_000 })
    await dropProposedPacks(forge)
  }
  // The bookstore's C4 model raises packs at once: the Hub check before the C4 stage asks about them.
  await forge.getByRole('button', { name: 'Check the Hub →' }).click({ timeout: 30_000 })
  const hub = forge.getByTestId('forge-hub')
  await expect(hub).toBeVisible({ timeout: 30_000 })
  const boxes = await hub.locator('li[data-pack] input[type="checkbox"]').all()
  const on = await hub.locator('li[data-pack] input:checked').count()
  expect(on).toBeGreaterThan(1)
  // Keep the first checked pack; uncheck the other checked ones.
  let kept = false
  for (const box of boxes) {
    if (!(await box.isChecked())) continue
    if (!kept) { kept = true; continue }
    await box.evaluate((el) => (el as HTMLInputElement).click())
    await expect(box).not.toBeChecked()
  }
  await bringIn(page)
  await expect(forge.locator('.forge-step.active')).toHaveText('C4', { timeout: 30_000 })
  await dropProposedPacks(forge)
  // After C4, the second Hub check: the packs decided are not asked about again.
  await forge.getByRole('button', { name: 'Check the Hub →' }).click({ timeout: 30_000 })
  await expect(forge.locator('.forge-step.active', { hasText: 'Review' }).or(hub)).toBeVisible({ timeout: 30_000 })
  if (await hub.isVisible()) await bringIn(page)
  await expect(forge.locator('.forge-step.active')).toHaveText('Review', { timeout: 30_000 })
  await dropProposedPacks(forge)
  await forge.getByRole('button', { name: ON }).click({ timeout: 30_000 })
  // At Finish the model's check, and the rounds that fix what fails.
  const check = forge.getByTestId('forge-check')
  await expect(check).toContainText('The model passes its check.json', { timeout: 60_000 })
  await expect(check).not.toContainText('Open concerns')
  // The packs left out are one accepted ADR saying they are not needed, marked with each, bound where they were open.
  await expect.poll(async () => Object.values(deserializeFromMdFolder(await folder.files()).data.nodes as unknown as Record<string, Record<string, unknown>>)
    .filter((n) => n.type === 'adr' && n.concern_outcome === 'not-needed').length).toBe(1)
  const saved = deserializeFromMdFolder(await folder.files()).data as unknown as { nodes: Record<string, Record<string, unknown>>; relations: Record<string, Record<string, unknown>> }
  const notNeeded = Object.values(saved.nodes).filter((n) => n.type === 'adr' && n.concern_outcome === 'not-needed')
  expect(notNeeded[0]).toMatchObject({ status: 'accepted', label: 'Concerns not needed' })
  expect(String(notNeeded[0].concern).split(',').map((c) => c.trim())).toHaveLength(on - 1)
  // The project profile the check went by is in check.json.
  expect(Object.keys(JSON.parse((await folder.files())['check.json']).profile)).toEqual(['SIZE', 'USERS', 'DATA', 'API', 'DOWNTIME'])
  expect(Object.values(saved.relations).some((r) => r.sourceId === notNeeded[0].id && r.relationType === 'constrains')).toBe(true)
  // One finding at a time: its prompt names that one, and the card says what came of each.
  const checkPrompt = stagePrompts.find((p) => p.includes('goes through the model\'s findings of radical check'))!
  expect(checkPrompt).toContain('This is 1 of ')
  expect(checkPrompt).toContain('(rule requirement-unsatisfied, element ')
  expect(checkPrompt).toContain('Requirement 1')
  expect(checkPrompt).not.toContain('scenario-without-metrics')
  await expect(forge.getByTestId('forge-check-outcomes').locator(':scope > summary')).toContainText('fixed')
  await expect(check).toContainText(/fixed \d+ on the way/)
})

folderTest('a Forge run in a new folder model writes each stage to the folder as it goes, and keeps it there to the end', async ({ page, studio }) => {
  // 2026-11-29: a run in a model made by New model → In a folder wrote no
  // element to the folder for ten minutes, then lost all but the mockups.
  const folder = new ModelFolder(page)
  await folder.install()
  const node = (tempId: string, type: string, label: string, parentId?: string, properties?: Record<string, unknown>): ToolUse =>
    ({ name: 'add_node', input: { tempId, type, label, ...(parentId ? { parentId } : {}), ...(properties ? { properties } : {}) } })
  await scriptAnthropic(page, [
    { task: /extract its functional requirements/, calls: [requirement(1), requirement(2)] },
    { task: /ubiquitous language/, calls: [node('lib', 'domain', 'Lending', undefined, { kind: 'core' }), node('loan', 'entity', 'Loan', 'lib', { kind: 'aggregate-root' })] },
    { task: /screens/i, calls: [node('m1', 'mockup', 'Catalogue screen'), node('m2', 'mockup', 'Reservation screen')] },
  ])
  await page.goto('/')
  await page.getByRole('button', { name: 'New model' }).click()
  await page.getByRole('radio', { name: /In a folder/ }).check()
  await page.getByRole('button', { name: 'Choose folder and create' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  const labels = async (): Promise<string[]> => deserializeFromMdFolder(await folder.files()).data.nodes.map((n) => n.label).sort()

  await page.getByRole('button', { name: 'Open Radical Forge' }).click()
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await forge.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop.')
  await forge.getByRole('button', { name: 'Start with Requirements →' }).click()
  await dropProposedPacks(forge)
  await expect.poll(labels, { timeout: 15_000 }).toEqual(expect.arrayContaining(['Requirement 1', 'Requirement 2']))
  await forge.getByRole('button', { name: ON }).click()
  await dropProposedPacks(forge)
  await expect.poll(labels, { timeout: 15_000 }).toEqual(expect.arrayContaining(['Requirement 1', 'Lending', 'Loan']))
  for (let i = 0; i < 8; i++) {
    const step = (await forge.locator('.forge-step.active').textContent()) ?? ''
    if (/Mockups/.test(step)) break
    await forge.getByRole('button', { name: ON }).click({ timeout: 30_000 })
    await dropProposedPacks(forge)
  }
  await expect.poll(labels, { timeout: 15_000 }).toEqual(expect.arrayContaining(['Requirement 1', 'Lending', 'Loan', 'Catalogue screen', 'Reservation screen']))
  // Settled a while: the model, mockups and all, stays in the folder.
  await page.waitForTimeout(5000)
  expect(await labels()).toEqual(expect.arrayContaining(['Requirement 1', 'Requirement 2', 'Lending', 'Loan', 'Catalogue screen', 'Reservation screen']))
  await expect(studio.page.locator('body')).not.toContainText('changed on disk')
})


test('a text file picked with Upload .txt / .md file… replaces the description', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [])
  await studio.open('v-context')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Forge…' }).click()
  const description = page.locator('.forge-textarea')
  await description.fill('An old description, typed by hand.')

  // A Markdown brief: its text is the description, whole, and what was typed is gone.
  const brief = '# Click & collect\n\nReaders reserve a book online and pick it up in the shop.\n\n- A reservation is held for 3 days.\n'
  const upload = page.getByRole('button', { name: 'Upload .txt / .md file…' })
  let chooser = page.waitForEvent('filechooser')
  await upload.click()
  await (await chooser).setFiles({ name: 'brief.md', mimeType: 'text/markdown', buffer: Buffer.from(brief, 'utf8') })
  await expect(description).toHaveValue(brief)

  // A plain-text one replaces that in turn.
  const notes = 'A lending library for a school: pupils borrow up to 2 books.'
  chooser = page.waitForEvent('filechooser')
  await upload.click()
  await (await chooser).setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from(notes, 'utf8') })
  await expect(description).toHaveValue(notes)
  // The run starts from it.
  await expect(page.getByRole('button', { name: 'Start with Requirements →' })).toBeEnabled()
})

test('Finish here after the requirements: the finish step lists Requirements with what it added and every later stage as skipped, and the requirements stay in the model', async ({ page, studio }) => {
  await seedRadical(studio)
  await scriptAnthropic(page, [{ task: /extract its functional requirements/, calls: [1, 2].map(requirement) }])
  await startForge(page, studio)
  await dropProposedPacks(page)
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await expect(forge.getByRole('button', { name: ON })).toBeVisible()
  const requirements = async (): Promise<string[]> => (await studio.storedDoc() as unknown as Doc).nodes.filter((n) => n.type === 'requirement').map((n) => n.label).sort()
  await expect.poll(requirements).toEqual(['Requirement 1', 'Requirement 2'])

  await fromMenu(forge, 'Finish here')

  const finish = forge.locator('.forge-finish')
  await expect(finish.locator('.forge-stage-title').first()).toHaveText('Run finished early')
  const rows = finish.locator('.forge-finish-summary > li')
  // Requirements, with its counts.
  await expect(rows.first().locator('.forge-finish-stage')).toHaveText('Requirements')
  await expect(rows.first().locator('.forge-finish-result')).toHaveText(/^\+2 nodes · \+\d+ relations?$/)
  await expect(rows.first()).not.toHaveClass(/forge-finish-skipped/)
  // Every stage after it: skipped.
  const later = await rows.count() - 1
  expect(later).toBeGreaterThan(0)
  await expect(finish.locator('.forge-finish-summary > li.forge-finish-skipped')).toHaveCount(later)
  await expect(finish.locator('.forge-finish-summary > li.forge-finish-skipped .forge-finish-result')).toHaveText(Array.from({ length: later }, () => 'skipped'))
  await expect(rows.nth(1).locator('.forge-finish-stage')).toHaveText('Domain model')
  // What the run made stays, also once the panel is closed.
  expect(await requirements()).toEqual(['Requirement 1', 'Requirement 2'])
  await forge.getByRole('button', { name: 'Close Forge' }).click()
  await expect(forge).toBeHidden()
  expect(await requirements()).toEqual(['Requirement 1', 'Requirement 2'])
})
