---
id: "88fd21dd-e52d-44e3-a9f1-e6532151edba"
type: "need"
label: "One place for Radical in a repository"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

Repositories that use radical tools need a tidier structure of files and folders: one folder, .radicaltools or .radical, and in it the architecture and everything needed, crucible too.

- The folder is .radical, with the model inside it: the model in .radical/model/ (named model, not architecture).
- Crucible's files belong in it as well: crucible.json goes into the crucible folder.
- The model's state stays out of git in the model folder's .state/. A single .radical/state/ does not work, because Studio in a browser sees only the folder it opens.
- Migration: tools read the new layout and the old one, and radical setup moves a repository to the new one.
- The whole change is made in one pull request.
