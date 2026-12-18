// ─── Reading text in linear time ─────────────────────────────────────────────
//
// `text.replace(/-+$/, '')` looks at every run of dashes from each of its
// dashes: a label, a file or an AI's answer made of 100,000 of them holds the
// program for seconds (polynomial ReDoS). These read the text once.

/** `text` without the characters at its end that `one` matches: a pattern
 *  of one character, like /[-\s]/. */
export function trimEndOf(text: string, one: RegExp): string {
  let end = text.length
  while (end > 0 && one.test(text[end - 1])) end--
  return text.slice(0, end)
}

/** `text` without the characters at its start that `one` matches. */
export function trimStartOf(text: string, one: RegExp): string {
  let start = 0
  while (start < text.length && one.test(text[start])) start++
  return text.slice(start)
}

/** `text` without the characters at both its ends that `one` matches. */
export const trimOf = (text: string, one: RegExp): string => trimStartOf(trimEndOf(text, one), one)

/** `text` with each stretch from `open` to the next `close` replaced by what
 *  `to` makes of the text between them; an `open` nothing closes stays. */
export function replaceBetween(text: string, open: string, close: string, to: (inside: string) => string): string {
  let out = ''
  let at = 0
  for (;;) {
    const from = text.indexOf(open, at)
    const end = from < 0 ? -1 : text.indexOf(close, from + open.length)
    if (end < 0) return out + text.slice(at)
    out += text.slice(at, from) + to(text.slice(from + open.length, end))
    at = end + close.length
  }
}
