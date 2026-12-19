---
id: "b8e8f242-0959-40c8-bb70-fb622b78ce9b"
type: "requirement"
label: "Text does not move as fonts load"
action: "the page shall show its text at once, in a system font fitted to the widths and line height of its own font until that is there, and load its fonts, style sheets, scripts and, for the Hub, the catalogue from its own address."
ears_type: "event-driven"
rationale: "The Hub's introduction moved what stood under it when Inter arrived from Google Fonts, and the manual's largest paint varied between 1.7 s and 3.3 s with the same code (nights of 2026-12-13 to 2026-12-19). Evidence: apps/web/fonts, apps/web/landing.css, apps/hub/src/fonts, apps/hub/src/hub.css, packages/ui/src/store/hubStore.ts (OWN_CATALOGUE)"
trigger: "a visitor opens a page of the website, the manual or the Hub"
---
