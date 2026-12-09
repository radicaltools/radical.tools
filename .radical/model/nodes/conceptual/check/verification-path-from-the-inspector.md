---
id: "b77fe22f-9dc0-4e07-b355-65cb4647a412"
type: "need"
label: "Verification path from the Inspector"
kind: "stakeholder-note"
source: "Product owner, 2026-11-14"
---

As an architect, I want to be able to navigate from the Inspector along the whole validation path, that is ADR → fitness function → metric/test and result, or need → requirement → scenario → test and result, to see how each element is verified and where it fails.

- The element panel stays as it is (Checks, Checked by); beside it a panel of its own shows the whole path graphically, rather than a temporary view on the canvas, because tests and metric conditions are no elements of the model.
- A test's file opens in VS Code through a vscode:// link.
- Agents get the same path over MCP and the CLI.
- The path gets a separate card dedicated to the verification path: what a click on Path shows goes in a separate tab of the Inspector, with the possibility of search. It is one canvas, without a menu on the right, with a tree view in the middle: on the canvas all paths filtered by those that do not pass, with the possibility of search and of moving around this canvas.
- Filtered to the paths that do not pass, the view must not show everything green: it has to mark exactly what did not pass.
