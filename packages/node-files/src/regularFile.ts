// ─── Regular files only ──────────────────────────────────────────────────────
//
// A symbolic link in a model folder could show a file from anywhere, or send
// a write there. Looking first (lstat) and opening after leaves a moment in
// which a link takes the file's place, so the file is opened without
// following one, and what was opened is what is read or written.

import { constants } from 'node:fs'
import { lstat, open, type FileHandle } from 'node:fs/promises'

/** Windows has no such flag, and there a link is looked for first. */
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0

/** Thrown for a path that is a symbolic link, a folder or a device. */
export class NotARegularFile extends Error {
  constructor(path: string) { super(`not a regular file: ${path}`) }
}

async function openRegular(path: string, flags: number): Promise<FileHandle> {
  if (!NO_FOLLOW && await lstat(path).then((s) => s.isSymbolicLink(), () => false)) throw new NotARegularFile(path)
  // codeql[js/file-system-race] Looked at first only on Windows, which cannot open a file without following a link.
  const file = await open(path, flags | NO_FOLLOW).catch((error: NodeJS.ErrnoException) => {
    throw error.code === 'ELOOP' || error.code === 'EISDIR' ? new NotARegularFile(path) : error
  })
  if (await file.stat().then((s) => s.isFile(), () => false)) return file
  await file.close()
  throw new NotARegularFile(path)
}

/** The text of the regular file at `path`, null when there is none; throws
 *  NotARegularFile for anything else. */
export async function readRegularFile(path: string): Promise<string | null> {
  let file: FileHandle
  // Without O_NONBLOCK, opening a pipe waits for someone to write to it.
  try { file = await openRegular(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)) }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error }
  try { return await file.readFile('utf8') } finally { await file.close() }
}

/** Writes `content` to the regular file at `path`, made when missing;
 *  throws NotARegularFile for anything else, and writes nothing. */
export async function writeRegularFile(path: string, content: string): Promise<void> {
  const file = await openRegular(path, constants.O_WRONLY | constants.O_CREAT)
  try { await file.truncate(0); await file.writeFile(content, 'utf8') } finally { await file.close() }
}
