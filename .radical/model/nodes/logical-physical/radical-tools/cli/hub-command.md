---
id: "af32de4c-0d48-494c-8a41-a8d480a8c5ae"
type: "component"
label: "Hub command"
technology: "Node.js"
---

apps/cli/src/hub.ts. radical hub says which Hub the project uses and how many packs it has; use <address> writes it to .radical/radical.json (default takes it out), trust accepts the Hub a repository names on this computer, copy <folder> writes the packs of a Hub into a folder and leaves the ones changed there unless forced, and build <folder> checks a folder of packs and writes its index, so that any web server can serve it as a Hub.
