---
id: "6cc4ea43-f129-4a88-939e-527c8b067d3d"
type: "need"
label: "Inspector on a model from GitHub"
kind: "stakeholder-note"
source: "Product owner, 2026-12-03"
---

A person who keeps an architecture model in a GitHub repository needs Radical's Inspector to work on that model, with the test results and measurements of the repository's CI, taken straight from GitHub. It has to be a more general solution, not one sewn for a demo; for now an integration with GitHub is enough. It connects to GitHub from the browser, without a backend, through GitHub's public API.

What is wanted is a version of the Inspector that takes the data from GitHub, as an extension of Studio rather than a page of its own: Studio gets a new source of a model, a GitHub repository, read-only. It reads .radical/model and opens it in Viewer, and the Inspector works on it unchanged, with the test results and measurements from the artifacts of the last CI run. Studio is not to show what a separate pipeline dashboard would show (such a page, built first, was dropped): simply, the Inspector is to work, and everything is read-only, the model included.

- It works without logging in for public repositories, with an optional read-only token that the person pastes for a higher limit of requests and for private repositories. OAuth is left out, as GitHub does not let a browser collect the token.
- The measurements of radical sense, which are not always in a pipeline's log, are read from the files the run keeps (its artifacts).
- With a token, the person can refresh and pull in the changed files: the model can be read again from GitHub taking only the changed files, by a button and, with a token, by a check each minute of whether the branch moved within the open tab. Keeping the files in the browser between openings is left for later.
