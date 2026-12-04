---
id: "7b67fd91-b527-4443-8a4a-ad01bb690ae2"
type: "adr"
label: "Crucible findings are a place of the rail"
alternatives: "A Findings tab of the Inspector: the person chose a place of its own. Findings only on the card of the scenario they are bound to: an open finding, bound to nothing yet, would not show. Read-only with commands to copy: the person asked for status edits. Writing hardened and fixed from Studio: they would no longer mean that a test failed without the fix."
consequences: "A finding reads the same in Studio, the CLI and over MCP, and a file Studio wrote is one radical harden reads. Hardened and fixed stay claims a command checked. A model read from GitHub, a browser folder opened by its model folder alone, and a single file show no findings: the button says why. @radical/crucible becomes a dependency of Studio's renderer for its browser-safe findings module only."
context: "Crucible's findings are Markdown files in the repository (.radical/crucible/findings/F-0001.md) that radical fuzz, radical explore and radical harden write. Studio showed none of them: a person saw them only in a terminal or through an agent. The person asked to show them in Studio, in a place of their own on the rail, and to set their status there."
date: "2026-12-04"
decision: "Crucible becomes a place of the activity rail, as the Inspector and Presentations are: its button, with the count of findings open or in question, sits at the rail's foot beside the Inspector's; it shows the filters by status and source in the left panel and the findings' table with the one picked in place of the view. Studio reads the findings folder that .radical/crucible/crucible.json names, through the same host routes as the Inspector's files (the desktop app's main process, a browser folder opened by its repository), and parses and writes each file with @radical/crucible's findingFromMarkdown and findingToMarkdown, the code the CLI writes them with. Studio writes only status (open, question, intended) and notes, and only when the file is as it read it."
status: "accepted"
---
