---
id: "b77fe22f-9dc0-4e07-b355-65cb4647a412"
type: "need"
label: "Verification path from the Inspector"
kind: "stakeholder-note"
source: "Product owner, 2026-11-14"
---

"As for the Inspector: I want to be able to navigate from the Inspector along the whole validation path, that is ADR → fitness function → metric/test and result, or need → requirement → scenario → test and result."
Settled after the proposal: the element panel stays as it is (Checks, Checked by); beside it a panel of its own shows the whole path graphically, rather than a temporary view on the canvas, because tests and metric conditions are no elements of the model; a test's file opens in VS Code through a vscode:// link. Agents get the same path over MCP and the CLI.
Translated from Polish.

Q: (No question: the product owner's own words, 2026-12-04, translated from Polish.)
A: "I want a separate card dedicated to the verification path, that is, what is now shown after a click on Path I want in a separate tab of the Inspector, with the possibility of search and so on."

Q: (No question: the product owner's own words, 2026-12-04, translated from Polish, after trying the Paths tab.)
A: "I tick only those that did not pass, I look at the view and everything is green."

Q: (No question: the product owner's own words, 2026-12-04, translated from Polish.)
A: "I want you to mark exactly what did not pass."

Q: (No question: the product owner's own words, 2026-12-04, translated from Polish, with a picture of the verification path.)
A: "ok, once more ... I want 1 canvas ... without the menu on the right, in the middle a tree view, like here: on the canvas all paths filtered by those that do not pass .... the possibility of search and of moving around this canvas"
