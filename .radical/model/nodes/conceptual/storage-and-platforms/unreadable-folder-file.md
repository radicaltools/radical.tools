---
id: "f0c39b24-2ad5-4ba7-be35-3994ecad9adb"
type: "requirement"
label: "Unreadable folder file"
action: "Studio shall name the file (or say the folder cannot be read) in an error notification, keep the model that was on screen when the folder was reloaded (or open an empty one when the folder was being opened), never take a reload that finds nothing for an empty model, write nothing to the folder until it reads again, and reload the model once it changes"
ears_type: "unwanted-behaviour"
rationale: "An unreadable relations.json used to read as no relations, and the next save removed the file; a .radical file that did not parse opened as an empty model and was overwritten with it (exploratory run 43, 2026-10-21). A browser folder whose read failed during a Forge run opened as an empty model too, and the next save wrote it over the folder: all but the mockups the run was making was lost (2026-11-29). Evidence: apps/studio/src/renderer/src/store/documentStore.ts (DocumentUnreadableError, folderUnreadable), persistence/autosave.ts (loadActive)"
unwanted_condition: "a JSON file of the open folder model cannot be parsed (a trailing comma, git conflict markers, a file caught half written), a .radical model file does not parse or was moved or deleted outside Studio, or the folder's files cannot be read at all (a file caught half written or out of reach, the folder's access gone or the folder emptied while it is open)"
---
