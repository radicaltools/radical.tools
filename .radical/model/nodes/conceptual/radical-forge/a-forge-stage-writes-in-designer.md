---
id: "1006dc6d-6613-498f-b1dd-22b3f477f053"
type: "requirement"
label: "A Forge stage writes in Designer"
action: "Studio shall grey out Viewer and Presentations, saying that they open once the run ends, refuse any other switch away from Designer, and switch to Designer before a stage, its wireframes or its arrangement writes"
ears_type: "event-driven"
rationale: "Viewer and Presenter keep no edit: what a stage wrote there was gone when the user came back to Designer, while the run took it as made; the user wants the model left alone during a run."
trigger: "a Radical Forge run is in progress in Studio, from Start to its end (Finish here or the Finish step, once the model's check there and its rounds of fixes are done, or New run), its panel shown or hidden"
---
