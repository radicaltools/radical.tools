/**
 * The Welcome screen shows, and holds back the model, for an address that is
 * no route: welcomeGate.ts tells that before the store exists, without the
 * router, and must agree with the router's parseHash on every address.
 */
import { describe, it, expect } from 'vitest'
import { hashHasRoute } from '../src/renderer/src/persistence/welcomeGate'
import { parseHash } from '../src/renderer/src/route'

const addresses = [
  '', '#', '#/', '#/hub/a,b', '#/x/1', '#/m', '#/m/viewer', '#/v/view-ctx', '#/d/ls%3Aabc',
  '#/d/ls%3Aabc/m/designer/v/v-context', '#/m/inspector/t/settings', '#/s/snap-1', '#/p/pres/play/1',
]

describe('the Welcome screen gate', () => {
  it.each(addresses)('agrees with the router on %j', (hash) => {
    expect(hashHasRoute(hash)).toBe(parseHash(hash) !== null)
  })
})
