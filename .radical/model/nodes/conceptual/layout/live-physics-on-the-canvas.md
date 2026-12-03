---
id: "c61f6622-0ece-4ed6-83a3-d6b390b7b461"
type: "requirement"
label: "Live physics on the canvas"
action: "Studio shall run a live WebCoLa force layout that keeps containers wrapped around their children, makes room around elements that are added or shown by an expand, and arranges a diagram that has no positions yet when it has fewer than 150 elements."
ears_type: "state-driven"
precondition: "the Designer or Viewer perspective shows a canvas and no presentation is running"
rationale: "Light physics keeps a hand-arranged diagram tidy without a full re-layout. Evidence: packages/layout/src/liveColaEngine.ts; packages/ui/src/layout/liveColaLayout.ts; packages/ui/src/store/diagramStore.ts (startLiveLayout); manual#layout; README (webcola live physics) The limit of 150 elements is the model's decision."
---
