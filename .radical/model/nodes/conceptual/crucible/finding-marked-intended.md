---
id: "e26e3e08-ee90-4ab7-b7fa-0b2820aa87a8"
type: "scenario"
label: "Finding marked intended"
given: "the Crucible place open in Designer on F-0002 in question, and F-0003 fixed"
then: "F-0002.md holds status intended and the note with every other field as it was; F-0001.md stays hardened, Studio says it changed elsewhere and shows it hardened; F-0003 offers no status to pick; in Viewer the place shows F-0001's status and notes only, with Edit in Designer, which goes back to Designer on it"
when: "the user sets F-0002 to intended with a note naming the decision and saves, then edits F-0001's notes after its file was rewritten on disk with status hardened, and saves, then switches to Viewer"
---
