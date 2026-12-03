---
id: "442358e5-c930-416a-aaec-b5e9b9dd8819"
type: "requirement"
label: "Wiki page per element"
action: "The wiki view shall show an overview page of the view's elements and, for each element, a page with its description as the lead, an infobox of short facts, long fields as sections, a contents box, its children grouped by type, and its relations as sentences read from the element with each relation type's Reads as and Reads back as phrases (Uses Event Bus. Used by API Gateway.), a sentence that would name more than six elements giving their number and listing them on request."
ears_type: "ubiquitous"
rationale: "Documentation generated from the model never drifts from the architecture. Evidence: packages/ui/src/components/WikiView.tsx:330-366, 593-710, 747-760, 828-900, 1060-1245; manual#view-wiki The limit of six elements named in one sentence is the model's decision."
---
