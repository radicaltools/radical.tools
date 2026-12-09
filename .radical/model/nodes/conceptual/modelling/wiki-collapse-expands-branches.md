---
id: "8dcd1f46-d215-4151-a245-f9f780c27980"
type: "need"
label: "Wiki collapse expands branches"
kind: "stakeholder-note"
source: "GitHub issue #400, VladimirCores"
---

In the Hub, the Wiki section of a selected topic has a collapse button that does the opposite of what it says. To reproduce: go to https://hub.radical.tools/#/cat/coding, click any item, open its Wiki once the card is expanded and its content loaded, collapse some branches, then click the collapse button. Actual: "Collapse button expands all sub branches."

Expected (GitHub issue #400, 2026-11-28): "Collapse button renamed to "expand" and there is another button that do "collapse" as it written in tooltip ("Close every branch...")". Each button must do what its tooltip says.

The button must also follow the state of the tree: when the tree is already collapsed, the collapse button still shows, and it should not.
