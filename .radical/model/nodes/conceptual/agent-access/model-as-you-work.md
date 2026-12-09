---
id: "c73bfc33-03d4-43aa-9ea8-fd9fd3cbaad1"
type: "need"
label: "Model as you work"
kind: "stakeholder-note"
source: "Product owner, 2026-11-12"
---

An agent working with Radical over MCP needs to keep the model at the cost the work warrants, not pay for stages it does not need.

In the Radical benchmark, the agent that built a system with Forge spent three times what the others did and got no better result; it could not skip a stage it did not need (Forge refused to jump over fitness functions, and a stage it did not want still took three calls). Working without Forge, writing the model as it learned, the same agent built the same step three times cheaper and better.

Expected:
- An agent skips any Forge stage with one call, saying why (for agents now; Studio shows it).
- By default an agent models as it works, and runs Forge only when the user asks for it.
