---
id: "f5b72a9c-6238-446b-bc89-37d98d5e162c"
type: "requirement"
label: "Agent finishes a Forge run"
action: "refuse while a stage of the run has neither run nor been left out with forge_skip_stage, naming those stages and saying to run each or leave it out with the reason; otherwise report for each stage what it added or that it was skipped with the reason, show the same in the run's status Studio reads, with no stage still asking questions once the run is finished, and build Gherkin .feature files from the model's scenarios, writing them into the folder the agent names or returning their contents"
ears_type: "event-driven"
rationale: "The agent's equivalent of the wizard's Finish step. forge_finish called a stage neither run nor skipped skipped, while the run's status had it pending (F-0112, round 201–210). In the first live Forge test a haiku agent ended its run after 4 of 9 stages \"given token limits\" and forge_finish took it: a run now ends with every stage run or left out with why, the user's choice to finish early included. Evidence: apps/mcp/src/forge.ts (finish), packages/common/src/formats/exportGherkin.ts (buildGherkinFiles)"
trigger: "an agent calls forge_finish"
---
