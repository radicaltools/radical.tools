---
id: "611eca8e-99ea-4177-ae99-f264539307db"
type: "need"
label: "Outside edits are respected"
kind: "brief"
---

I edit model files in my text editor, pull changes from git and let tools rewrite them. When that happens the open app should pick the change up by itself, and it must never overwrite it with its own stale copy or delete files in the folder that are not part of the model.
Reconstructed from: manual#documents, manual#formats, manual#mcp (Working alongside Studio)

Losing work this way has happened: on 2026-11-29, in Studio in the browser, during a Radical Forge run, at the mockups I suddenly lost the whole model. The model was in a folder made by New model → folder; Studio was not asked for access and showed no error. The folder kept only the mockups, and the undo history began at them.
