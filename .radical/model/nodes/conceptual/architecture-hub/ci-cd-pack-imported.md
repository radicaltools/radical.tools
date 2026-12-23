---
id: "26212cbf-1206-43bc-853f-2c0e42d2f131"
type: "scenario"
label: "CI/CD pack imported"
given: "the CI/CD pack, answered for GitHub with a second person approving, and answered for another host with the gate alone"
then: "the first brings three rules measured by the github-actions sensor, one of them the approval; the second brings two rules without a sensor; in both the gate passes only with a person's review beside the count of required checks"
when: "it is imported into a model"
---
