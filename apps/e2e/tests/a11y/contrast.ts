// The contrast of the texts a selection dims on a canvas (WCAG 1.4.3). axe
// leaves most of them undecided: an element of a view lies on the open
// containers round it, which are its siblings in the page, not its parents.
import type { Page } from '@playwright/test'

export interface DimmedText { text: string; ratio: number }

/** Every text of a dimmed element or relation label, with its contrast to
 *  what is painted under it: its own card, else the open containers it lies
 *  in, over the canvas. */
export async function dimmedTexts(page: Page): Promise<DimmedText[]> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number]
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
    /** Any CSS colour, as the browser paints it. */
    const rgba = (css: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const over = ([r, g, b, a]: Rgba, [r2, g2, b2]: Rgba): Rgba => [r * a + r2 * (1 - a), g * a + g2 * (1 - a), b * a + b2 * (1 - a), 1]
    const luminance = (c: Rgba) => {
      const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const canvas = rgba(getComputedStyle(document.querySelector('.react-flow__background')!).backgroundColor)
    const cards = [...document.querySelectorAll<HTMLElement>('.react-flow__node .c4-node')]
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)

    const found: { text: string; ratio: number }[] = []
    for (const root of document.querySelectorAll<HTMLElement>('.react-flow__node.focus-dim, .relation-label.focus-dim')) {
      for (const el of [root, ...root.querySelectorAll<HTMLElement>('*')]) {
        const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('').trim()
        if (!text || el.closest('svg, button') || !el.checkVisibility()) continue
        const at = el.getBoundingClientRect()
        const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
        // What it lies in, from the largest container in, then its own card and what is inside that.
        const own: HTMLElement[] = []
        for (let p: HTMLElement | null = el; p; p = p === root ? null : p.parentElement) own.unshift(p)
        const round = root.classList.contains('relation-label') ? [] : cards.filter((c) => !root.contains(c.el) && c.box.left <= x && c.box.right >= x && c.box.top <= y && c.box.bottom >= y).map((c) => c.el)
        let under = canvas
        for (const layer of [...round, ...own]) {
          under = over(rgba(getComputedStyle(layer).backgroundColor), under)
          // A database's or a queue's card is drawn, not a background.
          const shape = layer.matches('.c4-database-node, .c4-queue-node') ? layer.querySelector(':scope > svg') : null
          if (shape) for (const part of shape.querySelectorAll('*')) {
            const [r, g, b, a] = getComputedStyle(part).fill === 'none' ? [0, 0, 0, 0] : rgba(getComputedStyle(part).fill)
            under = over([r, g, b, a * Number(getComputedStyle(shape).opacity)], under)
          }
        }
        // Faded with any element round it, the root's page included.
        let opacity = 1
        for (let p: HTMLElement | null = el; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity)
        const [r, g, b, a] = rgba(getComputedStyle(el).color)
        const [light, dark] = [luminance(over([r, g, b, a * opacity], under)), luminance(under)].sort((m, n) => n - m)
        found.push({ text: text.slice(0, 40), ratio: Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100 })
      }
    }
    return found
  })
}
