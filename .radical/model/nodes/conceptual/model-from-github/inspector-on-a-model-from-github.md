---
id: "6cc4ea43-f129-4a88-939e-527c8b067d3d"
type: "need"
label: "Inspector on a model from GitHub"
kind: "stakeholder-note"
source: "Product owner, 2026-12-03"
---

A person who keeps an architecture model in a GitHub repository needs Radical's Inspector to work on that model, with the test results and measurements of the repository's CI, taken straight from GitHub. It has to be a more general solution, not one sewn for a demo; for now an integration with GitHub is enough. It connects to GitHub from the browser, without a backend, through GitHub's public API.

Studio is not to show what a separate pipeline dashboard would show (such a page, built first, was dropped): simply, the Inspector is to work, and everything is read-only, the model included.

Q: Shall we build the version that works without logging in for public repositories, with an optional read-only token that the person pastes for a higher limit of requests and for private repositories, and leave OAuth out, as GitHub does not let a browser collect the token?
A: Yes, build that version. (superseded)

Q: (The same question, with the answer as the person said it.)
A: Yes. (no requirement)

Q: Should the measurements of radical sense, which are not always in a pipeline's log, be read from the files the run keeps (its artifacts)?
A: Yes, read the artifacts.

Q: (No question: on seeing the page score a model as the Inspector does.)
A: "I know now in which direction this goes. What I really want is a version of the Inspector that works outside Studio and takes the data from GitHub."

Q: (No question: right after.)
A: "OK. Or maybe an extension of Studio after all?"

Q: Studio gets a new source of a model, a GitHub repository, read-only: it reads .radical/model and opens it in Viewer, and the Inspector works on it unchanged, with the test results and measurements from the artifacts of the last CI run; the page of its own is removed. Shall we do it this way?
A: OK, do this version.

Q: (No question: on hearing that Studio would show what the page showed.)
A: "Stop. Studio is not to show the same as the page. Simply, the Inspector is to work."

Q: (No question: to make it precise.)
A: "The model too will be available in read-only mode? That is, everything read-only only."

Q: (No question: on the test version.)
A: "If I have a token, can I refresh and pull in the changed files?"

Q: Should a way be added to read the model again from GitHub taking only the changed files, by a button and, with a token, by a check each minute of whether the branch moved within the open tab, leaving keeping the files in the browser between openings for later?
A: Yes, add the first part. (superseded)

Q: (The same question, with the answer as the person said it.)
A: Yes. (no requirement)
