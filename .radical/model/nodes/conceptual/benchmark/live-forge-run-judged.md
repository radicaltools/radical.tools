---
id: "69f91d0f-63bc-4f76-8374-e65912b792f2"
type: "requirement"
label: "Live Forge run judged"
action: "the harness shall fail the brief when the model fails its check with the implementation left out, a stage stopped at its round limit or a tool call failed, an expectation of the brief is missing from the model, the Studio and agent models differ beyond the brief's ranges in the elements of each type or the check's findings, or the judging model scores the model, from 1 to 10, below the brief's threshold, naming each cause"
ears_type: "event-driven"
rationale: "The expectations and the comparison are checked without a model, so they are repeatable; the judging model's score is the only part that is not, and its reasons go into the report. The ranges and the threshold are the brief's, set by whoever writes it."
trigger: "a live Forge run on a test brief ends"
---
