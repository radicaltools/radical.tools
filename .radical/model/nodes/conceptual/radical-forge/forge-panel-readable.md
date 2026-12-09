---
id: "0e31dc38-e8f6-45ac-9298-568b026cd595"
type: "need"
label: "Forge panel readable"
kind: "stakeholder-note"
---

Radical Forge's panel in Studio must be readable. Today "it is all unreadable" and "buttons keep appearing in different places": a replayed run showed the action bar in 11 different layouts (one row or two, the main action renamed at every step), the Hub check's buttons shown while its card was cut off below the stage's result, and a proposal's Add it / Don't add inside the card while the bar kept only Cancel.

The panel needs one action bar that keeps its place and layout through a run, as in the mock (https://claude.ai/artifact/1AsJhcdjzH57unN6rTDdTc). Its buttons are named by what happens when clicked: "I want a button name that says what will happen". The old "Skip questions" did not say that it generates the stage without answers, the AI deciding what they would have settled.

Deferred, with no requirement for now: an Other option in every question, and Forge asking back when it does not understand. (no requirement)
Q: When should Forge ask back? Today it generates the stage right after Confirm answers.
A: "ok for now do not implement Other" (no requirement)

Then, on the mock: "Skip questions - what does that mean?" Told it generates the stage without answers, the AI deciding what they would have settled. Then: "and that is exactly it, I want a button name that says what will happen ..."

Then: "the mock is ok ..... yes implement it"

Q: (No question: the person's own remark on the questions of a stage, 2026-11-30.)
A: "Generate Fitness functions and Generate without the answers make no sense ... because what if I choose nothing and click Generate Fitness functions?"
Q: How should the buttons at a stage's questions look, since with no answer chosen both do the same?
A: "One button that changes": nothing chosen, Generate without answers; 2 of 4 chosen, Generate with 2 answers (Forge decides the rest); all of them, Generate with your answers; no second button.

Q: (No question: the person's own remark on the proposal's button, 2026-11-30.)
A: "one more ... now the button's name talks about the change ... I want it to be a generic make this change or something similar ..."
