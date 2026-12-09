---
id: "738eb5b7-6293-440e-bb82-1866af593142"
type: "need"
label: "Studio and agent at once"
kind: "stakeholder-note"
source: "Product owner, 2026-10-19"
---

When the MCP server and Radical Studio use the folder at the same time there is a concurrency problem, to be solved with known algorithms or libraries. Weighed: three-way merge, CRDTs (Automerge, Yjs), element locks, an operation log and presence.

The approach:

- merge at the level of files and entries;
- Studio holding its saves while an agent writes;
- CRDTs later, if live multi-user editing is wanted.
