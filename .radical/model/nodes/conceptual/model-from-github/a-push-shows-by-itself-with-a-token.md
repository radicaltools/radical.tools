---
id: "b1c76247-1127-4985-95c7-ac00cda855c5"
type: "scenario"
label: "A push shows by itself with a token"
given: "the model of acme/shop open in Studio, read from GitHub with a token, and a push since that changed it"
then: "Studio reads the changed files, says how many, and shows the model as it is now, without being asked"
when: "1 minute passes"
---
