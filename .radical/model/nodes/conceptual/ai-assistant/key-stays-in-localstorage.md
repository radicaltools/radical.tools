---
id: "33b44b98-3352-43fd-99b8-558da51e5557"
type: "scenario"
label: "Key stays in localStorage"
given: "the AI providers dialog is open in a browser with no AI settings yet"
then: "the dialog warns that the settings are stored in this browser's localStorage and against shared machines for sensitive keys; the key is held under `radical-ai-settings` in localStorage and nowhere else (not in sessionStorage, a cookie, the model's document or any request), and the dialog shows it again after the reload"
when: "the user pastes an API key for OpenAI and reloads the page"
---
