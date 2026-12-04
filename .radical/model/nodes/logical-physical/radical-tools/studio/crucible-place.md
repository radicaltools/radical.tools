---
id: "f53161fa-b2a9-48ef-8a2b-2ac0646dc881"
type: "component"
label: "Crucible place"
technology: "React, Zustand"
---

apps/studio/src/renderer/src/crucible/: crucibleStore.ts (polls the findings of the active folder model through documents.readFindings, the filters, the finding picked, saveFinding with its check that the file is unchanged), CruciblePlace.tsx (CrucibleSection, the filters in the left panel; CrucibleMain, the table and the finding picked in place of the view) and the Crucible button on the activity rail (Toolbar.tsx, CrucibleRailButton). The files are read and written by @radical/node-files' crucibleFiles.ts in the desktop app and by webFolder.ts in a browser.
