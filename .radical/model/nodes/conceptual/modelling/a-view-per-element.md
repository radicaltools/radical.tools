---
id: "4e06f252-2145-4ea4-bbaf-979ca09fe83e"
type: "need"
label: "A view per element"
kind: "stakeholder-note"
source: "Product owner, 2026-10-19"
---

The aim is to improve the views Forge makes: one view holding every state machine, process or container is hard to read.

Problems:
1. There is no structure view of the state machines at all; there should be one view per machine, not one with all of them.
2. There is a process view, but there should be one per process.
3. The same for C4: the container view should be per container, and the same applies wherever it makes sense.

Solution: a viewpoint drawn for one element, its views scoped to that element; State machine, Process, Containers of a system, Components of a container, Entities of a domain.

Expected outcome:
- Keep the views of the whole model in New view but have Forge make only the per-element ones, for the domains too.
- Let a view's name follow its element's until it is renamed.
- The per-element views form a group: still one view, but when I click it I get, say, 5 views, and when I add a container a 6th appears there by itself.
- The group makes a view as soon as the element is added (not external ones), and only the group, no single picked element, can be chosen as the scope of these views.
