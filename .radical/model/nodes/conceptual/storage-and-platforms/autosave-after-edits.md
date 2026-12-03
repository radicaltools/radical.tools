---
id: "1a18617c-855c-44a9-96b9-ad5dd4bfcc16"
type: "requirement"
label: "Autosave after edits"
action: "Studio shall save the active model to the storage it lives in (local storage, file or folder) about 400 ms after the last change, and at most 2 s after the first while changes keep coming, without waiting for a layout running behind a view that is no canvas."
ears_type: "event-driven"
rationale: "Nobody has to remember to save, and the files on disk stay current for git and agents. Evidence: apps/studio/src/renderer/src/persistence/autosave.ts:55-112; apps/studio/src/renderer/src/store/documentStore.ts:655-664; manual#documents The 400 ms and the 2 s are the model's decision."
trigger: "the model changes in Designer or the Metamodel editor"
---
