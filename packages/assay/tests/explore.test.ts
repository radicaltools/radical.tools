import { describe, expect, it } from 'vitest'
import { generatedId, mockupFor, pageOf, pathTest, pathTestFile, pathTestId, screenWireframe, stepLabel, type PathFact, type ScreenFact } from '../src/index'

const screen = (n: number, route: string, headings: string[]): ScreenFact => ({ id: `explore:screen:${n}`, url: `http://localhost:3000${route}`, route, title: '', headings, controls: [], evidence: { file: `screens/00${n}.png`, line: 1 } })

const PATH: PathFact = {
  id: 'explore:path:place-an-order', name: 'Place an order', origin: 'http://localhost:3000', repository: 'shop',
  steps: [
    { action: 'goto', to: 'explore:screen:1' },
    { action: 'fill', control: { role: 'textbox', name: 'Password', locator: 'getByRole("textbox", { name: "Password", exact: true })' }, secret: true, from: 'explore:screen:1', to: 'explore:screen:2' },
    { action: 'select', control: { role: 'combobox', name: 'Size', locator: 'getByTestId("size")' }, value: 'L', from: 'explore:screen:2', to: 'explore:screen:3' },
    { action: 'click', control: { role: 'button', name: 'Order', locator: 'getByRole("button", { name: "Order", exact: true })' }, from: 'explore:screen:3', to: 'explore:screen:4' },
  ],
  evidence: { file: 'screens/001.png', line: 1 },
}
const SCREENS = new Map([screen(1, '/shop/`x`', ['Shop']), screen(2, '/shop/`x`', ['Shop']), screen(3, '/shop/`x`', ['Shop']), screen(4, '/orders/42?new=1', [])].map((s) => [s.id, s]))

describe('radical assay: a path as a test', () => {
  it('replays the path with the locators recorded, checks each screen it reaches, and keeps no password', () => {
    const test = pathTest(PATH, SCREENS, '2026-11-07')
    expect(test).toContain("// Written by Radical Assay from the path \"Place an order\", explored on 2026-11-07 at http://localhost:3000.")
    expect(test).toContain('const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000"')
    expect(test).toContain('await page.goto(`${BASE}/shop/\\`x\\``)')
    expect(test).toContain("await expect(page.getByRole('heading', { name: \"Shop\", exact: true }).first()).toBeVisible()")
    expect(test).toContain("const PASSWORD = process.env.E2E_PASSWORD ?? ''")
    expect(test).toContain('.fill(PASSWORD)')
    expect(test).toContain('await page.getByTestId("size").selectOption("L")')
    expect(test).toContain('await page.getByRole("button", { name: "Order", exact: true }).click()')
    // A screen with no heading is checked by its address, the query aside, whichever order this run made.
    expect(test).toContain('await expect(page).toHaveURL(new RegExp("/orders/[^/]+(\\\\?|#|$)"))')
    expect(pathTestFile(PATH)).toBe('e2e/assay/place-an-order.spec.ts')
    expect(pathTestId(PATH)).toBe('e2e/assay/place-an-order.spec.ts › Place an order')
    expect(stepLabel(PATH.steps[3])).toBe('clicks button "Order"')
    expect(pathTestFile({ ...PATH, name: '../../etc' })).toBe('e2e/assay/etc.spec.ts')
  })

  it('checks a heading with a number by any number, and once for a screen that did not change', () => {
    const created = new Map([screen(1, '/orders/new', ['New order']), screen(2, '/orders/3', ['Order 3'])].map((x) => [x.id, x]))
    const path: PathFact = { ...PATH, steps: [
      { action: 'goto', to: 'explore:screen:1' },
      { action: 'fill', control: { role: 'spinbutton', name: 'Quantity', locator: 'getByRole("spinbutton", { name: "Quantity", exact: true })' }, value: '2', from: 'explore:screen:1', to: 'explore:screen:1' },
      { action: 'click', control: { role: 'button', name: 'Place order', locator: 'getByRole("button", { name: "Place order", exact: true })' }, from: 'explore:screen:1', to: 'explore:screen:2' },
    ] }
    const test = pathTest(path, created, '2026-11-07')
    expect(test.match(/New order/g)).toHaveLength(1)
    expect(test).toContain("await expect(page.getByRole('heading', { name: /^Order \\d+$/ }).first()).toBeVisible()")
  })

  it('takes the routes of one page as one, whatever their data', () => {
    expect(pageOf('/orders/42?tab=items#top')).toBe('/orders/{id}')
    expect(pageOf('/users/5f2b3c1d9e8a7b6c5d4e3f2a/edit')).toBe('/users/{id}/edit')
    expect(pageOf('/a/123e4567-e89b-12d3-a456-426614174000')).toBe('/a/{id}')
    expect(pageOf('/')).toBe('/')
    expect(pageOf('/orders/')).toBe('/orders')
    expect(pageOf('/orders///?x=1')).toBe('/orders')
    expect(pageOf('//')).toBe('/')
  })

  it('checks a heading that holds data with a pattern that matches the heading itself', () => {
    const heading = 'Order 3 (a/b\\c)'
    const test = pathTest(PATH, new Map([...SCREENS, ['explore:screen:4', screen(4, '/orders/42', [heading])]]), '2026-11-07')
    const pattern = /name: \/(\^Order.*\$)\/ \}/.exec(test)?.[1]
    expect(pattern).toBe('^Order \\d+ \\(a\\/b\\\\c\\)$')
    expect(new RegExp(pattern!).test(heading)).toBe(true)
    expect(new RegExp(pattern!).test('Order 71 (a/b\\c)')).toBe(true)
  })

  it('tells an id an application made up from a name', () => {
    for (const id of ['79e3c1fe-fbea-4191-8687-dc6eb078ac99', '5f2b3c1d9e8a7b6c5d4e3f2a', 'V1StGXR8_Z5jdHi6B-myT', 'table_5SF_NV4KlLvNfFnbxahLx']) expect(generatedId(id), id).toBe(true)
    for (const name of ['getUserByIdAndName', 'customer_address_line_2', 'Import', 'order-confirmation-page', 'Auth0Integration2']) expect(generatedId(name), name).toBe(false)
    expect(pageOf('/boards/V1StGXR8_Z5jdHi6B-myT/cards')).toBe('/boards/{id}/cards')
  })

  it('finds the mockup of a screen by its page, then its dialog, then what it holds', () => {
    const of = (n: number, route: string, controls: string[], dialog?: string): ScreenFact => ({ ...screen(n, route, []), ...(dialog ? { dialog } : {}), controls: controls.map((name, i) => ({ ref: `e${i}`, role: 'button', name })) })
    const mockups = [of(1, '/editor', ['Share', 'Add table', 'Tables (0)']), of(2, '/editor', ['Share', 'Copy code']), of(3, '/editor', ['Share', 'Continue'], 'Choose a database')].map((s, i) => ({ id: `m${i + 1}`, screen: s }))
    expect(mockupFor(of(7, '/editor', ['Share', 'Add table', 'Tables (2)']), mockups)?.id).toBe('m1')
    expect(mockupFor(of(8, '/editor?x=1', ['Share', 'Copy code', 'Wrap']), mockups)?.id).toBe('m2')
    expect(mockupFor(of(9, '/editor', ['Share', 'Continue', 'Back'], 'Choose a database'), mockups)?.id).toBe('m3')
    // A dialog no mockup was made of is something on the page; another page is another mockup's.
    expect(mockupFor(of(10, '/editor', ['Share', 'Add table'], 'Are you sure?'), mockups)?.id).toBe('m1')
    expect(mockupFor(of(11, '/editor', ['Share']), mockups.slice(2))).toBeUndefined()
    expect(mockupFor(of(12, '/templates', []), mockups)).toBeUndefined()
  })

  it('draws a wireframe within its bounds, and keeps the controls when there is too much', () => {
    expect(screenWireframe({})).toBeNull()
    const box = (kind: 'text' | 'button', i: number, label?: string) => ({ kind, ...(label ? { label } : {}), left: (i % 40) * 30, top: Math.floor(i / 40) * 20, width: 28, height: 18 })
    const svg = screenWireframe({ layout: { width: 1280, height: 800, boxes: [...Array.from({ length: 900 }, (_, i) => box('text', i)), { ...box('button', 5, 'Save & close'), width: 200 }] } })!
    expect(svg.length).toBeLessThanOrEqual(16_000)
    expect(svg).toContain('>Save &amp; close</text>')
    expect(svg.endsWith('</svg>')).toBe(true)
  })
})
