---
id: "ade45cf0-eff5-42ac-b7ed-d2467265decc"
type: "scenario"
label: "Crucible step over MCP"
given: "a repository with Crucible set up and a fuzz file whose rule breaks"
then: "the first answer is radical fuzz --survey's output with exit status 1 and the new finding's id; the second is radical harden's output with exit status 0, and the finding is hardened; of the two calls at once, one runs and the other is refused while it runs"
when: "an agent calls crucible_fuzz with the survey, then crucible_harden on the finding it recorded, and then calls crucible_fuzz twice at once"
---
