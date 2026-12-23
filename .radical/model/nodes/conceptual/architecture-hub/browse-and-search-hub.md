---
id: "c0b14ec9-a738-44b5-b900-7207232b8f67"
type: "requirement"
label: "Browse and search Hub"
action: "The Hub shall show only the packs of that category or whose name, description, tags, search words or sources contain every word of the search text, count in each category the packs the search finds, and keep the category in the page link."
ears_type: "event-driven"
rationale: "Finding the concern among the packs. Evidence: apps/hub/src/HubApp.tsx, apps/hub/src/HubLanding.tsx, apps/hub/src/hubRoute.ts; manual#hub. People search for login, GDPR or rollback, words a short pack does not use itself, so each pack names the words it is searched by."
trigger: "the user picks a category or types a search in the Hub"
---
