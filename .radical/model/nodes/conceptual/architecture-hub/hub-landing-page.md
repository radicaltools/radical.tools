---
id: "dc11fe2f-4be4-4548-a60c-0f429f1db53d"
type: "requirement"
label: "Hub landing page"
action: "The Hub shall show a landing page with the number of concern packs, a search box, the project profile's five questions and one tile per concern group with its pack count and what the group decides, open the catalogue with the search or the group the user picks, keep everything on the page in its place while the catalogue loads, and return to the landing page on the browser's Back, or when a pack opened from it is closed, where the reader left it."
ears_type: "event-driven"
rationale: "The landing page is the Hub's front door; a scenario (Hub landing shows categories) exists without a requirement. An empty hash is the landing page, #/browse the bare catalogue; leaving the landing pushes a history entry. Evidence: apps/hub/src/HubLanding.tsx, apps/hub/src/HubApp.tsx, apps/hub/src/hubRoute.ts, apps/e2e/tests/hub/hub.spec.ts That the profile asks five questions is the model's decision (ADR The Hub holds best practices, switched on by a project profile)."
trigger: "the user opens the Hub with no concept or filter in the link"
---
