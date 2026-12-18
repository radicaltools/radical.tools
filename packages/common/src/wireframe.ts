// ─── Mockup wireframes ───────────────────────────────────────────────────────
// A Mockup node may carry a low-fi SVG wireframe in its `wireframe` property.
// The SVG is only ever rendered through an <img> data URI (see MockupNode),
// which never runs scripts or fetches external resources; sanitizeWireframeSvg
// still strips the obvious active content so the stored markup is inert even
// if something later inlines it.

export const WIREFRAME_WIDTH = 400
export const WIREFRAME_HEIGHT = 300

/** Upper bound on stored markup — keeps a model full of mockups from turning
 *  into megabytes of eagerly-loaded frontmatter. */
export const MAX_WIREFRAME_CHARS = 20_000

/** A bare & (one that starts no entity) makes the SVG's XML invalid, and an
 *  <img> then draws nothing at all, with no error: "Click & Collect" in a
 *  screen's title was enough to leave a mockup blank. */
export const escapeBareAmpersands = (svg: string): string =>
  svg.replace(/&(?!(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);)/g, '&amp;')

/** `svg` without its elements of a name (what they hold too): a closed one
 *  with its end tag, however it is spaced; a self-closed or an unclosed one's
 *  tag. */
function withoutElements(svg: string, name: string): string {
  const start = new RegExp(`<${name}`, 'i')
  const end = new RegExp(`</${name}[^>]*>`, 'i')
  let out = ''
  let rest = svg
  let closed = true
  for (;;) {
    const from = rest.search(start)
    if (from < 0) return out + rest
    out += rest.slice(0, from)
    rest = rest.slice(from)
    const tagEnd = rest.indexOf('>') + 1 || rest.length
    const close = closed && rest[tagEnd - 2] !== '/' ? end.exec(rest) : null
    if (!close && rest[tagEnd - 2] !== '/') closed = false
    rest = rest.slice(close ? close.index + close[0].length : tagEnd)
  }
}

/** What stripping gives once it finds nothing more: taking one element or
 *  attribute out can put another together from what stood around it. */
function stripActiveContent(svg: string): string {
  for (;;) {
    // codeql[js/incomplete-multi-character-sanitization] Repeated until nothing more is found.
    const left = withoutElements(withoutElements(svg, 'script'), 'foreignObject')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s(?:xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    if (left === svg) return svg
    svg = left
  }
}

/** Pulls the first <svg>…</svg> out of a model response and strips active
 *  content. Returns null when the response has no usable SVG. */
export function sanitizeWireframeSvg(text: string): string | null {
  const from = text.search(/<svg/i)
  const length = from < 0 ? -1 : text.slice(from).search(/<\/svg>/i)
  // What is stripped is little: far more than a wireframe may be is none.
  if (length < 0 || length > 10 * MAX_WIREFRAME_CHARS) return null
  let svg = stripActiveContent(text.slice(from, from + length + '</svg>'.length))
  if (!/\sxmlns=/.test(svg.slice(0, svg.indexOf('>')))) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  svg = escapeBareAmpersands(svg)
  if (svg.length > MAX_WIREFRAME_CHARS) return null
  return svg
}

/** Data URI for rendering a stored wireframe through <img>; a wireframe
 *  stored before its ampersands were escaped is drawn too. */
export function wireframeDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(escapeBareAmpersands(svg))}`
}
