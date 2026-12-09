---
id: "dcad8a18-0089-4c1d-9b99-c6898da261fd"
type: "need"
label: "Inspector as a panel"
kind: "stakeholder-note"
source: "Product owner, 2026-11-15"
---

The Inspector is probably not a perspective, and it should move elsewhere in Studio. The Inspector can likewise be read-only or let you do things, depending on where it is used: read-only in Viewer and Presenter, with its fixes in Designer.

What is expected:

- **A place of the rail.** The Inspector is a place of the activity rail, just above Settings, and works like the other places (Views, milestones): its submenu in the left panel and its data instead of the canvas; opening another place closes it, and folding its menu goes back to Views. Its button's counter stays within the rail, and the icon's colour matches the Inspector's state (green with no errors). No fold button at the top of the screen.
- **Menu, not titles.** The Inspector's menu is vertical, consistent with the submenus of Views, and its pages carry no titles of their own (Overview, Model, Implementation): the menu names them. The text "no errors" and the like is aligned to the right, and the top line (architecture, number of elements) stands out from the rest.
- **Settings.** The check.json settings move to the Settings menu, as Inspector settings.
- **No duplication in the top bar.** The top bar keeps only tests today, measurements and the status; Changes appear only in the Inspector. The Architecture folder label moves to the very top of the files menu. Undo and redo stay where they are, made more readable.
