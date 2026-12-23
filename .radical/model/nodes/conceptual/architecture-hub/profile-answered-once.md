---
id: "2045117e-5142-4ba6-974d-7fc611384bc1"
type: "scenario"
label: "Profile answered once"
given: "a model folder whose check.json holds rules and goals and no profile"
then: "the first is refused, naming the answers there are; the second is in check.json beside the unchanged rules and goals, and get_issues lists only packs that are on"
when: "an agent sets the profile over MCP, once with an answer the question does not offer and once with a valid one"
---
