---
id: "ff316abd-3bc9-4bb2-b357-441d307d880d"
type: "requirement"
label: "Batch-draw missing wireframes"
action: "Radical Forge shall ask, first in the stage's result, whether to draw the wireframes of those screens, with Draw and Not now; on Draw, or later on the same card, it shall draw a wireframe, one mockup at a time, for every mockup in the model that has none, show which it draws, and report how many failed."
ears_type: "event-driven"
rationale: "The button under the stage's result was easy to miss, and the stage's text promises the wireframes; drawing them unasked would spend an AI call a screen (2026-11-28)."
trigger: "the Mockups stage of Studio's Radical Forge wizard has made screens without a wireframe"
---
