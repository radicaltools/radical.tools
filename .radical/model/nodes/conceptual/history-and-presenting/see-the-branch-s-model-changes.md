---
id: "030aeb66-9e5c-4bfa-8cb5-5fef7f99077d"
type: "need"
label: "See the branch's model changes"
kind: "stakeholder-note"
source: "Product owner, 2026-10-16"
---

The product owner wants to see the model changes of the current branch in Studio. Studio reads only the model and has no access to a git API, so the CLI and the MCP server save the model at the git base to .state/base.json. It is not a copy of the whole model: the elements and relations only, with their positions for the ghosts. Studio compares the open model with it as it is edited.

Studio shows:

- a toggle with the changes marked on the canvas, a count per view, and the changed words on the properties card;
- in the Inspector's Implementation tab, a "This change" section with what the tests say, the states without a base or with an old one;
- a list of the changes ("I also want a list of the changes"). It belongs in the Inspector, not in a chip over the view ("Remove the chip; I want that data in the Inspector"): "I want a separate section in the Inspector that shows all the changes", as its first tab.

In that list, clicking an element there "should show the same properties panel on the right" as Designer, and opening it "must not move the content in the middle of the Inspector". "Show on canvas: there should be a choice of view"; "the same for Open in wiki: there must be a choice".
