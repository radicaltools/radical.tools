---
id: "ccd1ab26-ff07-4a21-bb68-1d62c38fbdc3"
type: "need"
label: "A model across many repositories"
kind: "stakeholder-note"
source: "Product owner, 2026-10-17"
---

An organisation's architecture spans many code repositories (a hundred, say). Instead of either one central architecture repository or a hundred separate ones, each repository keeps its own model and builds on the models of the others: a federation of models.

- **Dependencies.** Model packages can live in other repositories and be used like dependencies (subrepositories). A model names the models it depends on and pins a version of each. A dependency can also follow a ref latest: the repository's newest version tag (else its default branch), resolved at each fetch.
- **Composition by the CLI.** The radical CLI is responsible for joining the federation into one model to edit, and marks some elements, the external ones, as read-only, so nothing changes in the core of Radical. The CLI can fetch data from different repos, compose them and keep them in sync; Studio and MCP only need to refuse edits to external elements and mark them. Studio still sees everything as one folder, put together from many, yet Studio and the MCP server open the model folder itself instead of a composed copy.
- **Limits to remove.** In the first version dependencies of dependencies are not fetched, Studio does not sync by itself, and tables and the wiki let you edit another model's element. Dependencies must come transitively, and a model pinned twice is composed at the nearest pin.
- **Cycles.** A cycle in which both models name each other alike works, but when another model names this one differently, this model fetched itself as another model. A model must be recognised whatever name another model gives it; this fix is a change of its own.
- **Views.** The other models' views come along: the other models' views read-only, each model's in a folder of its name, so that views of the same name stay apart, and a copy of one into the model, to edit. The folders of the federated models are marked too, and read-only: no view of the model's own may be added to them.
- **Milestones.** It must be clear how milestones work in a federation. A milestone used to keep the other models' elements only until the model was read again, and then lost them and the lines to them. Instead, a milestone records which versions of the other models were fetched, and shows them as they were.
- **Seeing the federation.** A federation was visible only through the dashed elements, the view folders and the notices. Studio must show that an open model is a federation: a button beside the model's name, after Changes on branch, with the number of other models or a warning, opening the list of them with their versions.
- **Setting up.** radical setup must set up a federation (for example one model of the organisation's standards and two applications depending on it): a step that asks for the models this one depends on, and an option for runs without a terminal, the version offered being the dependency's newest version tag, else its default branch.
