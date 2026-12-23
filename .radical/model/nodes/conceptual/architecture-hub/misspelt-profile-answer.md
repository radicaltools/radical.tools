---
id: "c828e12a-b139-4acd-8a14-c7b01425af93"
type: "scenario"
label: "Misspelt profile answer"
given: "a model whose check.json says SIZE: Team, and a question the profile does not ask"
then: "the check fails with project-profile, naming both, and judges the packs by the default size; the profile saved holds only answers there are"
when: "radical check runs, and an agent then gives another answer with set_project_profile"
---
