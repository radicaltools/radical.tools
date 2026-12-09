---
id: "0874f047-e2ab-47f0-803a-c92eb4dbbee8"
type: "need"
label: "AI providers fail in the desktop app"
kind: "stakeholder-note"
source: "GitHub issue #398, VladimirCores"
---

Users of the desktop app on Linux need to connect OpenAI- or Anthropic-compatible AI providers, so that Radical Forge works there.

Issue #398, "[Bug] AI providers - Failed to fetch" (2026-11-28):
"Can't connect OpenAI/Anthropic compatible models on Fedora 45 desktop version of Radical Tools installed from AppImage."
Steps: "Go to 'Gear Icon'", "Click on 'AI providers'", "OpenAI (ChatGPT)", "Add model/url/key from DeepSeek Platform", "Click on 'Test connection'", "See error".
Expected: "Models are connected, Radical Forge works"
Actual: ""Failed to fetch", Radical Forge does not work"
Environment: Fedora 45, commit 6b160c8, Electron desktop.
