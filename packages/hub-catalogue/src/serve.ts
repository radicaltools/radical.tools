// ─── The catalogue on this computer ──────────────────────────────────────────
//
// Serves a Hub over http for the tests and for the repository's own check
// (tools/with-hub.mjs): this repository's catalogue, or a folder made by
// radical hub build. Any web server does the same for a company.

import { createServer, type Server } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { AddressInfo } from 'node:net'
import { HUB_DIR, HUB_INDEX_FILE } from '@radical/common/hubFormat'
import { CATALOGUE_DIR, buildIndex, readCatalogue } from './catalogue'

export interface ServedHub {
  /** Its address, as radical.json and RADICAL_HUB name it. */
  address: string
  close(): Promise<void>
}

/** Serves the Hub in `folder`, or this repository's catalogue without one. */
export async function serveHub(folder?: string, port = 0): Promise<ServedHub> {
  const index = folder ? undefined : JSON.stringify(buildIndex(readCatalogue()))
  const root = resolve(folder ?? CATALOGUE_DIR)
  const server: Server = createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? '').split('?')[0])
    res.setHeader('Access-Control-Allow-Origin', '*')
    const send = (body: string | Buffer) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(body) }
    if (index && url === `/${HUB_DIR}/${HUB_INDEX_FILE}`) return send(index)
    const path = resolve(join(root, folder ? url : url.replace(`/${HUB_DIR}/`, '/')))
    if ((folder || url.startsWith(`/${HUB_DIR}/`)) && path.startsWith(root + sep)) {
      try { return send(readFileSync(path)) } catch { /* no such file */ }
    }
    res.statusCode = 404
    res.end()
  })
  await new Promise<void>((done, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', done) })
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections() }),
  }
}
