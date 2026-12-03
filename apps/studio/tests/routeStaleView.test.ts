/**
 * A deep link #/m/viewer/v/<id> whose view is not in the open model (a link kept from before
 * the view was deleted, or opened where another model is the open one)
 * still opens: the link is a route, so the Welcome screen stays away
 * (App.tsx shows it only for an address that is none), the perspective is
 * the link's, and the view is All elements, the whole-model view, not an id
 * that leads nowhere.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { applyRoute, parseHash } from '../src/renderer/src/route'

const s = useDiagramStore.getState

beforeEach(() => {
  s().setAppMode('designer')
  s().setActiveView(s().addView('Containers', 'static'))
})

describe('a deep link to a view the open model does not have', () => {
  it('is a route, opens the perspective it names and shows All elements', () => {
    expect(s().appMode).toBe('designer')
    expect(s().activeViewId).not.toBeNull()
    expect(s().views['v-gone']).toBeUndefined()

    const route = parseHash('#/m/viewer/v/v-gone')
    // A route: the address is not one the Welcome screen is shown for.
    expect(route).toMatchObject({ mode: 'viewer', view: 'v-gone' })
    applyRoute(route!)

    expect(s().appMode).toBe('viewer')
    // All elements: no view is the active one.
    expect(s().activeViewId).toBeNull()
  })

  it('opens the view when the model has it', () => {
    const view = s().addView('Context', 'static')
    applyRoute(parseHash(`#/m/viewer/v/${view}`)!)
    expect(s().appMode).toBe('viewer')
    expect(s().activeViewId).toBe(view)
  })
})
