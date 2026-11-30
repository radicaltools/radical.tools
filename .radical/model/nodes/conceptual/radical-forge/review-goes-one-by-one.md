---
id: "58235c22-f168-4e02-b8ed-b6afc932807f"
type: "requirement"
label: "Review goes one by one"
action: "Radical Forge shall go through the model's open gaps (at Finish, the findings its check fails on) one at a time, each in an AI call of its own that fixes it or says why it does not apply, check the model again after each, write the fixes directly without asking, and report what came of each: fixed, not applicable with the AI's reason, or left; over MCP the agent shall be told to go through them one at a time the same way"
ears_type: "event-driven"
rationale: "The Review stage read the whole model against all its gaps at once and proposed each change, and the rounds at Finish gave the AI up to 40 findings at a time: in a live run the Review left 57 gaps, calling them false positives, and the rounds left what they did not get to. Whether an item was fixed is read from the model checked again, not from the AI."
trigger: "Radical Forge's Review stage runs in Studio, and when its Finish step finds the model failing its check"
---
