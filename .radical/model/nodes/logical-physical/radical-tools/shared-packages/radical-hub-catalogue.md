---
id: "6a9e1c2b-cb04-4d65-93d7-758ba97867ea"
type: "component"
label: "@radical/hub-catalogue"
technology: "TypeScript, Vite plugin"
---

packages/hub-catalogue: the Hub's catalogue of concern packs. Each pack is written as a spec (packs/<group>/<id>.ts, src/packSpec.ts) and built into catalogue/concern/<id>.radical by scripts/build-packs.ts (npm run build:packs), which puts the project profile (profile.ts: five questions, the same for every pack) and the pack's own rule on it into the file, and refuses a pack below the standard (concernPackProblems) or one that, imported with some answers and bound into a shop model, leaves radical check something to report (src/packCheck.ts). readCatalogue, validateCatalogue (hub block, path, unique ids, declared {{KEY}} params, resolvable hubRefs, the concern pack rules), concernPacksOf and buildIndex, and the Vite plugin that serves it under /hub/v2/ in the Hub's dev server and emits hub/v2/index.json and every pack file in its build (the version in the address: ADR The Hub's catalogue has its version in its address). The CLI uses its checks for radical hub build; no other build has packs in it.
