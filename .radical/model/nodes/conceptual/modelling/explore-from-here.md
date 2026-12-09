---
id: "12e61bef-e093-4b42-9611-6a1b28196120"
type: "need"
label: "Explore from here"
kind: "stakeholder-note"
source: "Product owner, 2026-10-21"
---

An architect looking at one element needs to see how it is related to the rest of the model, level by level, without building a view by hand. Explore from here: select an element, choose Explore from here, and a temporary view appears with that element; we click + and its direct relations appear, and each further + adds the next level.

- **Expanding.** There is a + on every element of the view, adding that element's direct neighbours only. Every relation counts, in either direction and of any type. Every expansion is the next level: an element's level is fixed when it is added, one below the element whose + added it. There is no button that adds a whole level at once (it hung the app on a large model); only the + of each element.
- **What is drawn.** The point is how the selected element is related to others, so the frames of parents and other ancestors are not shown, and only relations between consecutive levels are drawn.
- **Layout.** Levels top-down, the whole exploration laid out again on each +; a level of more than eight wraps into rows; the camera shows what was just added, readable. Each next level appears in a row below the one before.
- **Lifetime.** The temporary view stays at the top of the view list until it is closed or another exploration starts, and is then gone without a question, never in the document. Save as view keeps it as an ordinary view with a name and a folder.
- **Saved explorations.** A saved exploration must not turn into a structure view but stay of type explore: a view type Explore; edited in Designer like any view, explored without saving in Viewer; its type can be switched like any view's.
- **Viewer.** It works in Viewer too, for exploring only (no Save as view, Viewer saves nothing); it explores the model shown, a milestone's when one is shown.
