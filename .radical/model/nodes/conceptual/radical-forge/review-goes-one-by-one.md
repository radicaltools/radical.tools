---
id: "58235c22-f168-4e02-b8ed-b6afc932807f"
type: "requirement"
label: "Review goes one by one"
action: "Radical Forge shall go through the model's open gaps (at Finish, the findings its check fails on) one at a time, each in an AI call of its own that fixes it or says why it does not apply, check the model again after each and tell the AI, in the same conversation and up to two more times, when the item is still there or what its change brought in, go through what a change brought in and left as items of their own, each item once, write the fixes directly without asking, and report what came of each: fixed, not applicable with the AI's reason, or left, and what its change brought in; over MCP the agent shall be told to go through them one at a time the same way"
ears_type: "event-driven"
rationale: "The Review stage read the whole model against all its gaps at once and proposed each change, and the rounds at Finish gave the AI up to 40 findings at a time: in a live run the Review left 57 gaps, calling them false positives, and the rounds left what they did not get to. Whether an item was fixed is read from the model checked again, not from the AI. The AI did not hear what came of its change, and the findings its changes brought in were never gone through, so the count of findings grew instead of going down (the user, 2026-11-30). Up to two more tries an item is the model's decision: enough to correct a change, bounded in cost."
trigger: "Radical Forge's Review stage runs in Studio, and when its Finish step finds the model failing its check"
---
