---
id: "b2b7819e-de5f-4b7b-9edd-a0fdd70e3c78"
type: "requirement"
label: "Desktop app reaches AI providers"
action: "the system shall make the request from the app's main process, for http and https addresses with GET or POST only, so that a provider that sends no CORS headers answers as it does to a server; and the page's Content-Security-Policy shall let it connect over https, to a local server and to an export's data: and blob: addresses"
ears_type: "event-driven"
rationale: "The page of the desktop app is a file: its own requests come from the origin null, and its Content-Security-Policy (default-src 'self', no connect-src) refused every request to the network, so no provider worked in the packaged app. In a browser and in VS Code the page fetches, as before."
trigger: "the desktop app calls an AI provider's API (Test connection, the chat, Radical Forge)"
---
