---
id: "6cc4ea43-f129-4a88-939e-527c8b067d3d"
type: "need"
label: "Inspector on a model from GitHub"
kind: "stakeholder-note"
source: "Product owner, 2026-12-03"
---

On the Inspector for a model kept on GitHub, in the person's words (translated from Polish), 2026-12-03. The person first asked for a dashboard of a repository's pipelines, which was built as a page of its own, and on seeing it decided otherwise. The words below are those that still hold.

"I want a more general solution, not one sewn for this demo. For now an integration with GitHub is enough. Can you make a version that connects to GitHub from the browser, without a backend? Through GitHub's public API or OAuth?"

Q: Shall we build the version that works without logging in for public repositories, with an optional read-only token that the person pastes for a higher limit of requests and for private repositories, and leave OAuth out, as GitHub does not let a browser collect the token?
A: Yes, build that version. (superseded)

Q: (Correction, 2026-12-03: the answer above was written longer than it was said. To the same question the person said:)
A: Yes. (no requirement)

Q: What radical sense measured in a pipeline is not always in its log; it is in the files the run keeps (its artifacts). Shall they be read from there?
A: Yes, read the artifacts.

Q: (No question: the person's own words on seeing the page score a model as the Inspector does.)
A: "I know now in which direction this goes. What I really want is a version of the Inspector that works outside Studio and takes the data from GitHub."

Q: (No question: the person's own words, right after.)
A: "OK. Or maybe an extension of Studio after all?"

Q: Studio gets a new source of a model, a GitHub repository, read-only: it reads .radical/model and opens it in Viewer, and the Inspector works on it unchanged, with the test results and measurements from the artifacts of the last CI run; the page of its own is removed. Shall we do it this way?
A: OK, do this version.

Q: (No question: the person's own words on hearing that Studio would show what the page showed.)
A: "Stop. Studio is not to show the same as the page. Simply, the Inspector is to work."

Q: (No question: the person's own words, to make it precise.)
A: "The model too will be available in read-only mode? That is, everything read-only only."

Q: (No question: the person's own words on the test version.)
A: "If I have a token, can I refresh and pull in the changed files?"

Q: Not yet: a reload reads the whole model again. Shall I add a way to read it again from GitHub that takes only the files that changed, by a button and, with a token, by a check each minute of whether the branch moved, within the open tab; and leave keeping the files in the browser between openings for you to decide?
A: Yes, add the first part. (superseded)

Q: (Correction, 2026-12-03: the answer above was written longer than it was said. To the same question the person said:)
A: Yes. (no requirement)
