---
id: "f971b2de-614a-44d5-8b34-09777f4523c6"
type: "component"
label: "Assay explorer"
technology: "TypeScript, playwright-core"
---

apps/mcp/src/explore.ts: the browser of an Assay run's Explore stage. It opens an application running on this machine with Playwright (the user's Chrome, else Chromium), waits until the page has stopped changing, reads each screen (address, title, open dialog, headings, the controls with their references, roles and names, and where its elements stand, which its mockup's wireframe is drawn from), keeps its screenshot in <central repository>/.radical/assay/explore/, performs the agent's actions as the steps of named paths, each with a locator that finds the control again in a fresh session (expect checks a text the screen shows, which the path's test asserts), and refuses other hosts and plainly destructive controls. The paths' tests and the wireframes are written by @radical/assay (explore.ts).
