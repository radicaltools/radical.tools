---
id: "d93917dd-8d0b-4dcc-9974-10c0d7e703b1"
type: "need"
label: "Where an element is built"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

The mapping of the model's elements to the repository's code is today a script of this repository's sensors (elements.mjs). It should not be for the sensors only: it belongs higher, under .radical, where Crucible and the other tools reach it too.

- The mapping is one file of the repository, .radical/radical.json (the name already chosen for a central model's repositories).
- It comes in steps: the first step gives the paths to the sensors and checks the file, with Studio, the MCP server, Crucible and the tests a change touches to follow.
- The same pull request moves the sensors into .radical/sensors/.
