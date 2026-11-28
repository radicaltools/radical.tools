// The branches of the map of films (learn.html) on a wide screen.
//
// Every node with data-parent="<data-node of its parent>" hangs below that
// parent: a film below a film, a group (a box of films) below the film it
// follows. A parent's children share one elbow: down from the middle of the
// parent's bottom edge to half-way to its children, across, and down to the
// middle of each child's top edge. The trunk and the crossbar take the
// parent's colour, the last drop the child's (its --c); a node of class
// stop-soon hangs on a dashed line. On a phone (the CSS shows the lists as
// lines down the page) the drawing is hidden, and without script the cards
// stand without lines.
(() => {
  const map = document.querySelector('.metro')
  const svg = map && map.querySelector('.metro-branches')
  if (!svg) return
  const NS = 'http://www.w3.org/2000/svg'
  const wide = window.matchMedia('(min-width: 761px)')
  const R = 10 // radius of an elbow

  const colour = (el) => getComputedStyle(el).getPropertyValue('--c').trim() || getComputedStyle(map).getPropertyValue('--accent').trim()
  const box = (el, origin) => {
    const r = (el.querySelector(':scope > .stop-card') || el).getBoundingClientRect()
    return { x: r.left - origin.left + r.width / 2, top: r.top - origin.top, bottom: r.bottom - origin.top }
  }
  const path = (d, stroke, dashed) => {
    const p = document.createElementNS(NS, 'path')
    p.setAttribute('d', d)
    p.setAttribute('stroke', stroke)
    if (dashed) p.setAttribute('stroke-dasharray', '8 7')
    svg.append(p)
  }
  // From (x1, y1) down to y, across to x2, down to y2, with rounded elbows.
  const elbow = (x1, y1, y, x2, y2) => {
    if (Math.abs(x2 - x1) < 1) return `M${x1} ${y1} V${y2}`
    const s = Math.sign(x2 - x1), r = Math.max(0, Math.min(R, Math.abs(x2 - x1) / 2, y - y1, y2 - y))
    return `M${x1} ${y1} V${y - r} Q${x1} ${y} ${x1 + s * r} ${y} H${x2 - s * r} Q${x2} ${y} ${x2} ${y + r} V${y2}`
  }

  const draw = () => {
    svg.replaceChildren()
    if (!wide.matches) return
    const origin = map.getBoundingClientRect()
    svg.setAttribute('viewBox', `0 0 ${origin.width} ${origin.height}`)
    const nodes = new Map([...map.querySelectorAll('[data-node]')].map((el) => [el.dataset.node, el]))
    const children = new Map()
    for (const el of map.querySelectorAll('[data-parent]')) {
      const list = children.get(el.dataset.parent) ?? []
      list.push(el)
      children.set(el.dataset.parent, list)
    }
    for (const [id, kids] of children) {
      const parent = nodes.get(id)
      if (!parent) continue
      const p = box(parent, origin)
      const tops = kids.map((k) => box(k, origin))
      const y = p.bottom + (Math.min(...tops.map((t) => t.top)) - p.bottom) / 2
      const soon = (kid) => kid.classList.contains('stop-soon')
      // the shared trunk and crossbar in the parent's colour, then each drop in its child's
      kids.forEach((kid, i) => path(elbow(p.x, p.bottom, y, tops[i].x, tops[i].top), colour(parent), soon(kid)))
      kids.forEach((kid, i) => path(`M${tops[i].x} ${Math.min(y + R, tops[i].top)} V${tops[i].top}`, colour(kid), soon(kid)))
    }
  }

  let frame = 0
  const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) }
  new ResizeObserver(later).observe(map)
  wide.addEventListener('change', later)
  document.fonts?.ready.then(later)
  later()
})()
