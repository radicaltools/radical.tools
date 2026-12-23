---
id: "08e414ea-974c-4a75-8bef-9fd30d3cfaf4"
type: "component"
label: "Hub catalogue client"
technology: "Zustand (@radical/ui)"
---

packages/ui/src/store/hubStore.ts. Holds the concern packs of the project's Hub for the import dialog, Radical Forge and the Inspector, read with the reader all tools share (@radical/common/hubReader): the address from the repository's radical.json or Studio's settings, whether the person accepted it, how this host fetches (the desktop app and the VS Code extension outside the page) and the copy kept in IndexedDB. The Hub's own site reads the catalogue served beside it.
