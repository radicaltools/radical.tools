---
id: "7305b30c-acc2-4074-93a9-85e0d0f86ef2"
type: "requirement"
label: "Browse Hub in Studio"
action: "Studio shall list the Hub's concern packs in a dialog that keeps one size whatever the group, with the concern groups on its side, each with the number of packs that match the search text, show only the packs of the group picked whose name, description, tags, search words or sources contain every word of the search text, ask the project profile above them and, once it is answered, list the packs that are on apart from those that are off, and say on a pack which decision of the model covers its concern already, and mark the packs made for another metamodel."
ears_type: "event-driven"
rationale: "Finding the concern among the packs without the dialog changing size under the pointer; the dialog is the concern wizard's frame, so the wizard opens over it in the same place. Evidence: apps/studio/src/renderer/src/components/HubImportModal.tsx (groupCounts, decisionMade, requiredMetamodel), apps/studio/src/renderer/src/studio.css (.nw.hi), packages/ui/src/store/hubStore.ts (filteredConcepts)."
trigger: "the user opens Import from Hub… under Models on the toolbar"
---
