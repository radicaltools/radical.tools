// A link to a section of the manual (manual.html#documents): the browser
// jumps before the web fonts arrive, and the text they reflow moves the
// section. docs.js, the manual's script, is run here as a browser runs it,
// against a page that has the section, a window that hears the reader and
// fonts that load when the test says so.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import vm from 'node:vm'

const WEB = resolve(import.meta.dirname, '../apps/web')
const MANUAL = readFileSync(join(WEB, 'manual.html'), 'utf8')

/** The script the manual loads at the end of its body. */
function manualScript() {
  const src = MANUAL.match(/<script src="(docs\.js)[^"]*"><\/script>\s*<\/body>/)?.[1]
  if (!src) throw new Error('manual.html does not load docs.js at the end of its body.')
  return readFileSync(join(WEB, src), 'utf8')
}

/** Opens the manual at `hash`: its sections by id, each recording when it
 *  is brought into view. `fontsLoaded()` lets the web fonts arrive. */
function openManual(hash) {
  const ids = [...MANUAL.matchAll(/<section class="doc-section" id="([^"]+)"/g)].map(([, id]) => id)
  const landings = []
  const sections = new Map(ids.map((id) => [id, { scrollIntoView: (options) => { landings.push({ id, options }) } }]))
  const window = new EventTarget()
  let fontsLoaded
  const document = {
    getElementById: (id) => sections.get(id) ?? null,
    // No contents list, no code blocks: the rest of docs.js has nothing to do.
    querySelector: () => null,
    querySelectorAll: () => [],
    fonts: { ready: new Promise((done) => { fontsLoaded = done }) },
  }
  vm.runInNewContext(manualScript(), { document, window, location: { hash } })
  return {
    landings,
    reader: (type) => window.dispatchEvent(new Event(type)),
    fontsLoaded: async () => { fontsLoaded(); await new Promise((r) => setTimeout(r, 0)) },
    pageLoaded: () => window.dispatchEvent(new Event('load')),
  }
}

describe('the manual opened with a link to a section', () => {
  it('brings the section to the top again once the web fonts have loaded', async () => {
    expect(MANUAL).toContain('<section class="doc-section" id="documents">')
    const manual = openManual('#documents')
    expect(manual.landings).toEqual([])
    await manual.fontsLoaded()
    expect(manual.landings).toEqual([{ id: 'documents', options: { block: 'start', behavior: 'instant' } }])
  })

  it('leaves the page where the reader scrolled it meanwhile, with the wheel, a touch or the keyboard', async () => {
    for (const moved of ['wheel', 'touchmove', 'keydown']) {
      const manual = openManual('#documents')
      manual.reader(moved)
      await manual.fontsLoaded()
      manual.pageLoaded()
      expect(manual.landings, moved).toEqual([])
    }
  })

  it('does nothing without a section in the link, or with one the manual does not have', async () => {
    for (const hash of ['', '#no-such-section']) {
      const manual = openManual(hash)
      await manual.fontsLoaded()
      manual.pageLoaded()
      expect(manual.landings, hash).toEqual([])
    }
  })
})
