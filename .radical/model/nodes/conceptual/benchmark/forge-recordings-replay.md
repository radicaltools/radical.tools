---
id: "d3999cc6-fe92-4fb9-b69e-894a92a4e8e6"
type: "requirement"
label: "Forge recordings replay"
action: "the harness shall save the model's answers of the run as a recording in the repository, made with element ids that are the same in every run, and the e2e suite shall replay it in every pull request with no network and no key, failing when Studio's run no longer gives the recorded answers what they expect"
ears_type: "event-driven"
rationale: "A recording costs one live run and then nothing; it is made again with one command when Forge's prompts change. Element ids taken from a fixed sequence make the recorded tool calls name the same elements when replayed."
trigger: "a live Studio run of Forge is started with --record"
---
