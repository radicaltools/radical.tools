---
id: "6c58d95a-6415-4882-a71f-647b64fff7c7"
type: "need"
label: "Properties over the canvas"
kind: "stakeholder-note"
source: "Product owner, 2026-10-16"
---

The product owner wants the panel on the right to work differently: "it should slide over the screen, not move the centre". Only the node's attributes should appear in it; the list of nodes is redundant and goes. The panel must be comfortable for viewing and editing attributes, and it needs a button to start the wizard ("add a button to start the wizard").

The design:

- an inspector card (name left, value right, edited in place), with every attribute shown and empty ones as "—"; relations get their attributes there too;
- ✕ hides the card until the next selection;
- sequences move to the left panel.

Related changes, all in one pull request:

- **Table.** A click on a row opens the attributes on the right; only a double-click on the name opens inline editing. The table loses its buttons for opening the attributes and the wizard.
- **Wiki.** With no panel on the right any more, the wiki can stretch over the free space, and its index can be wider too.
- **Selection.** Leaving a view clears the selection instead of remembering it.
- **Left menu.** It looks poor; it becomes a polished accordion with some colour.
- **Palette.** The menu with the elements on the canvas moves to the left side, as a vertical bar down the canvas's left side, in one column, and in Designer it is visible all the time. It has no shadow: Studio keeps one consistent style.
- **Default view.** Structure view is no longer the default view; users can make one themselves. Instead, the default view is a table with all elements: All elements stays the first view but is shown as a table. When a new view is created, its default view type is table.
