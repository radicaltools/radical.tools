---
id: "814e91f7-ac9c-45b6-adb5-e18c65be0895"
type: "requirement"
label: "A stage's brief fits the agent's client"
action: "the MCP server shall return the stage's brief in under 45,000 characters, with the modelling rules in full in the run's first brief only (the later ones pointing at get_model_summary, which repeats them), the metamodel in brief with only the stage's node types and the relation types that touch them in full (the others by id; every type for the Review), and the model bounded to 8,000 characters, search_model reading the rest"
ears_type: "event-driven"
rationale: "Claude Code saves a tool result over about 25k tokens to a file: the State machines stage's brief (57 KB) was read from it 100 lines at a time, and the agent then spoke of \"token constraints\" and left the rest of the run out (2026-11-30). Even with every brief whole, a run's briefs filled the agent's context: each repeated 11k characters of rules and metamodel, and an agent's context ran out mid-run. With the rules once, the stage's types and the model bounded, the next live run went through all nine stages and never spoke of tokens. The bounds (45,000 and 8,000 characters) are the model's decision."
trigger: "an agent calls forge_generate"
---
