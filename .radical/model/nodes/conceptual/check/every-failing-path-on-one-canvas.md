---
id: "35074b09-a11d-4c3c-9b80-95b5a5b4f8e6"
type: "scenario"
label: "Every failing path on one canvas"
given: "a model with a need, a requirement, a scenario whose test fails, a scenario whose test passes, and test results beside it"
then: "the canvas shows by default only the need, the requirement, the failing scenario and its test marked as where it fails; with Only errors off it shows the passing scenario too, folded; it keeps only the elements whose name holds the words typed and what leads to them; it moves under the drag; the clicked scenario's path is drawn alone with exactly what does not pass listed above it; and Path on a card opens the same tab with that element's path"
when: "the user opens the Inspector's Paths tab, turns Only errors off and on, types part of a name, drags the canvas, clicks the failing scenario, and later clicks Path on a properties card"
---
