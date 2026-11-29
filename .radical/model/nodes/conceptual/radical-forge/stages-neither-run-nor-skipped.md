---
id: "36b017ea-389b-4c73-bf55-a233beb8d9a7"
type: "scenario"
label: "Stages neither run nor skipped"
given: "an agent's Forge run with Mockups and State machines skipped with a reason and Requirements clarified but not completed"
then: "the first call is refused, naming the seven stages neither run nor skipped and forge_skip_stage; the second names every stage skipped with its reason, and the run's status says the same: finished, every stage skipped, none asking questions"
when: "the agent calls forge_finish, then leaves the other stages out with the reason \"the user finishes here\" and calls it again"
---
