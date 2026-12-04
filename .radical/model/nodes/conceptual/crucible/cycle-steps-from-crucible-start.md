---
id: "af03cf6d-48f3-4035-8b8b-696e9b31e79d"
type: "scenario"
label: "Cycle steps from crucible_start"
given: "a repository with Crucible set up, two open findings and one hardened"
then: "the first answer counts 2 open and 1 hardened, lists the open ones and the steps of a cycle with the two agent steps marked; the second says Crucible is not set up and names crucible_init"
when: "an agent calls crucible_start, and again in a repository without Crucible"
---
