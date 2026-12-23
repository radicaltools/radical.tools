---
id: "811927c5-4edd-41c1-9f8d-c3e4aec08ba9"
type: "component"
label: "Catalogue browser and viewer"
technology: "React 18, @radical/ui/viewer"
---

apps/hub/src/HubApp.tsx and PackPage.tsx. Group chips, Tags and Status facets, search and sort over the catalogue, cards grouped by concern group, each with the project profiles its pack is on for and a select toggle; a facet without a value is not shown, and a selection basket with Add to Studio (opens studio.radical.tools?hub=<ids> in a new tab). With a project profile in the link, the packs that are on come first and the others after them, with what would switch each on. An open pack shows in a dialog over the catalogue: as a page with its decision and rules, or in the read-only viewer (canvas, wiki, table) on the 'viewer' runtime profile, with a named-view selector, Fit and Smart Layout, Add to Studio, a Related bar and a read-only properties panel; its questions and sources are beside it; Esc or the backdrop closes it.
