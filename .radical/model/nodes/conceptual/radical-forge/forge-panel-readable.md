---
id: "0e31dc38-e8f6-45ac-9298-568b026cd595"
type: "need"
label: "Forge panel readable"
kind: "stakeholder-note"
---

Radical Forge's panel in Studio must be readable. Today it is all unreadable, and buttons keep appearing in different places: a replayed run showed the action bar in 11 different layouts (one row or two, the main action renamed at every step), the Hub check's buttons shown while its card was cut off below the stage's result, and a proposal's Add it / Don't add inside the card while the bar kept only Cancel.

The panel needs one action bar that keeps its place and layout through a run, as in the mock (https://claude.ai/artifact/1AsJhcdjzH57unN6rTDdTc). Its buttons need a name that says what will happen when clicked. The old "Skip questions" did not say that it generates the stage without answers, the AI deciding what they would have settled.

- At a stage's questions, Generate Fitness functions beside Generate without the answers makes no sense: if the person chooses nothing and clicks Generate Fitness functions, both do the same. So there is one button that changes: nothing chosen, Generate without answers; 2 of 4 chosen, Generate with 2 answers (Forge decides the rest); all of them, Generate with your answers; no second button.
- A proposal's button names no particular change: it is a generic Make this change button.

Deferred for now: an Other option in every question, and Forge asking back when it does not understand; Forge generates the stage right after the answers are confirmed.
