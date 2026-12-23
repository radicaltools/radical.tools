---
id: "81aeb9d5-a134-408a-9c36-91a5c341b015"
type: "requirement"
label: "Preview a pack before importing it"
action: "The Hub shall show the concern pack as a page to read, a canvas, a wiki or a table, opening it as the page, offer a selector for its named views of the current mode, and keep the pack, mode and named view in the page link."
ears_type: "event-driven"
rationale: "Users judge a concept before importing it. It opened as three boxes and two arrows, whose texts took a second mode to find. The other modes are rendered by the same engine as Studio. Evidence: apps/hub/src/HubApp.tsx, apps/hub/src/PackPage.tsx, apps/hub/src/conceptToDiagram.ts; manual#hub"
trigger: "the user opens a concept from the catalogue or a link"
---
