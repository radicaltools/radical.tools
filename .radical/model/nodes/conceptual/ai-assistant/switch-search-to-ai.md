---
id: "2231ab77-408c-4649-881a-c1497cef7efd"
type: "scenario"
label: "Switch search to AI"
given: "AI is enabled with an Anthropic key, a model is open and the Quick Search box is empty"
then: "Tab and the ✨ button each switch Quick Search to AI mode and back, Tab with words typed does not, and the typed question goes straight to the assistant, whose answer shows under the box; with no provider set up there is no ✨ button and neither key reaches the assistant"
when: "the user presses Tab in the box, then clicks the ✨ button, then types a question in search mode and presses Ctrl/Cmd+Enter"
---
