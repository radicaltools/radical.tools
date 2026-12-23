---
id: "507e1625-5b36-4328-8dd1-227d64ebe14d"
type: "need"
label: "Practices that fit the project"
kind: "stakeholder-note"
source: "Product owner, 2026-12-22"
---

The Hub has become too much to read and too much to build: 58 packs, up to 38 elements from one pack, long texts, and questions nobody can answer without a specialist. It has to become a short list of proven practices that a person reads in a minute each.

- **Best practices only.** A pack is a practice most teams would call good, not a choice between architectures or technologies, nor a process a repository cannot check.
- **Short.** One decision, at most two questions, and at most three rules that can be checked.
- **Fitted to the project.** Which packs are on depends on what the project is and how complex it is: a prototype gets a few, a large system with sensitive data gets all of them.
- **Plainly on or off.** For each pack it is plain whether it is on for this project, and why.
- **The same everywhere.** The check, the import and Forge go by the same answers, given once.
- **Pull requests, performance.** CI/CD is one of the practices, with pull requests and radical check before a merge; so is performance, with response times of the API and the Web Vitals.
- **Checks named.** The CI/CD practice says which checks the pipeline runs on every pull request: the linter, the dependency check, static code analysis and the others.
- **Stack written down.** The technology stack is a decision too, but the Hub leaves an empty place for the choice rather than making one. It asks for the frontend, the backend, the database, the communication, the infrastructure and anything else one by one.
- **Measured anywhere.** How a rule is measured depends on the project's environment, so a pack brings only the number that has to come out, and the project brings what measures it.
- **Read at once.** Opening a pack on the Hub shows its decision and its rules as text to read; the diagram, the wiki and the table are there for who wants them.
- **Your packs, on the Hub.** The Hub says that a project gets only the practices it needs, so a person can answer the five questions there and see which those are, and take all of them to Studio.
- **No script where a tool counts already.** Linters, analysers and secret scanners write their findings in one format; a rule that needs their number works without a script of the project's own.
- **Tests too.** Tests are one of the practices: a gate that asks for green tests is green for a project that has none.
- **Limits that hold.** Every number a pack asks for is checked by one of its rules. Where old violations may stay, the limit is how many there are today. A rule is not green because one of the seven checks it names is there.
- **Taken together.** The packs of a project come into a model in one go: a person sees them in one list with the answers each comes with, leaves out those that are not wanted, and does not go through one dialog after another.
- **Data about people is protected.** A project that keeps data about people needs sign-in, access rules, checked input and backups, however small it is and whoever uses it.
- **The Hub keeps its place.** The first page does not move while it loads, and a pack closed there leaves the reader where they were.
