/// <reference lib="dom" />
// Takes files out of a zip archive, as GitHub gives a run's artifact, in a browser or in Node: only the
// files asked for are inflated.

const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8)
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** The text of the files of `archive` that `wanted` names. A file stored in a way this does not read is left out. */
export async function unzip(archive: Uint8Array, wanted: (name: string) => boolean): Promise<{ name: string; text: string }[]> {
  // The directory is at the end: its last record says where it starts, and how many files it lists.
  let end = -1
  for (let at = archive.length - 22; at >= Math.max(0, archive.length - 66_000); at--) if (u32(archive, at) === 0x06054b50) { end = at; break }
  if (end === -1) return []
  const decoder = new TextDecoder()
  const found: { name: string; text: string }[] = []
  let at = u32(archive, end + 16)
  for (let i = 0; i < u16(archive, end + 10) && u32(archive, at) === 0x02014b50; i++) {
    const [method, size, nameLength, extraLength, commentLength, header] = [u16(archive, at + 10), u32(archive, at + 20), u16(archive, at + 28), u16(archive, at + 30), u16(archive, at + 32), u32(archive, at + 42)]
    const name = decoder.decode(archive.subarray(at + 46, at + 46 + nameLength))
    at += 46 + nameLength + extraLength + commentLength
    if (!wanted(name) || name.endsWith('/') || u32(archive, header) !== 0x04034b50) continue
    const start = header + 30 + u16(archive, header + 26) + u16(archive, header + 28)
    const data = archive.subarray(start, start + size)
    try {
      if (method === 0) found.push({ name, text: decoder.decode(data) })
      else if (method === 8) found.push({ name, text: decoder.decode(await inflate(data)) })
    } catch { /* Not what its record says: left out. */ }
  }
  return found
}
