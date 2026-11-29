---
id: "f6cdc29b-aaae-4432-aec9-0872f6b98cee"
type: "scenario"
label: "Forge closed while generating"
given: "Studio's Forge wizard generating the Requirements stage, the AI's answer held back"
then: "the panel is hidden, the Forge button says \"Radical Forge is generating Requirements — click to open it\"; once the AI answers the stage's 2 requirements are in the model and the button says \"Radical Forge waits for you at Requirements — click to open it\"; clicked, the panel opens on Requirements with Continue, and New run starts afresh on an empty Description"
when: "the user presses Esc"
---
