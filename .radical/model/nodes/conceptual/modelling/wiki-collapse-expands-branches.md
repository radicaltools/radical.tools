---
id: "8dcd1f46-d215-4151-a245-f9f780c27980"
type: "need"
label: "Wiki collapse expands branches"
kind: "stakeholder-note"
source: "GitHub issue #400, VladimirCores"
---

Issue #400, "[Bug][Hub] Button "collapse" expands all branches in Wiki section of selected topic" (2026-11-28):
"Button "collapse" expands all branches"
Steps: "Go to https://hub.radical.tools/#/cat/coding", "Click on any item, when card will be expanded and content is loaded then click Wiki, then collapse some branches and observer "collapse" button appearance, click on it", "See error behaviour".
Expected: "Collapse button renamed to "expand" and there is another button that do "collapse" as it written in tooltip ("Close every branch...")"
Actual: "Collapse button expands all sub branches."

Then, trying the fix (Tomasz, 2026-11-28, translated from Polish): "it is still so: it is already collapsed, but the collapse button still shows"
