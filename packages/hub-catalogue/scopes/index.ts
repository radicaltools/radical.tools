// The scope of every concern group, by group id (./types.ts). ADR Each
// concern group scopes its packs.
import type { GroupScope } from './types'
import api from './api'
import architecture from './architecture'
import coding from './coding'
import compliance from './compliance'
import operability from './operability'
import sdlc from './sdlc'
import security from './security'
import technology from './technology'
import ux from './ux'

export const GROUP_SCOPES: Partial<Record<string, GroupScope>> = Object.fromEntries(
  [security, operability, compliance, api, architecture, coding, sdlc, technology, ux].map((s) => [s.group, s]),
)
