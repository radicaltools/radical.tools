---
id: "320cca7d-ae05-48b4-9cdf-c7bc1d5a0d55"
type: "need"
label: "Radical Assay"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

Radical Forge builds a model for a new system. The product owner needs its counterpart for existing solutions: reverse engineering. Radical Assay reads the code of systems that already exist and proposes their architecture model, and it has to be available from MCP.

**Sources**
- Be ready to analyse multi-repo projects. The result of several repositories is a federation or a central model, chosen when a run starts. For now a repository with a central model, not federation.
- Code comes from repositories only from local directories, or from a folder or a .zip given by hand.
- Documentation serves as a source of hypotheses: documentation as a source of hypotheses, kept as a copy so its citations can be checked. Assay takes only public links, pages behind a login exported by the user.

**How a run works**
- The first version as in the ADR: C4 from npm workspaces, scenarios from tests with the requirements they verify proposed for acceptance, linking of HTTP APIs and packages, and the mapping of elements to code.
- The agent hands the server a plan it checks and writes, so nothing reaches the model unchecked.

**Many technologies, new and old**
Assay must improve the quality of reverse engineering, from new technologies and old ones alike. Measured first on public repositories of several stacks and ages, on which the prototype found no unit at all. The questions it must answer well:
- "How does it work on legacy code, e.g. VB6?" The approach: code cited by the agent and checked by the server for any language first, a VB6 extractor second.
- "Will the solution work with different technologies, will it be ready for multi-repo, for uploading files by hand? Links to documentation?"

**Clicking through the running application**
A stage that clicks through the application run locally finds what the code alone does not show:
- The Assay server drives the browser and the agent says what to click.
- Screens become mockups; the paths requirements with scenarios for the user to accept, and Playwright tests in the application's repository.
- The application runs on a test database, so the agent clicks freely but for what is plainly destructive; local addresses only.
- "The application may be standalone", but the first version is web only. Desktop applications are wanted later; for now only web ones.
