---
id: "7e8a844b-15ce-4c48-98c3-154c52c1715e"
type: "scenario"
label: "Cancel keeps applied changes"
given: "an AI run whose first round has added an element to the model and whose next request the provider has not answered yet"
then: "the request under way is aborted, no further request is sent, the run ends with an error and the element already added stays in the model"
when: "the run is cancelled, as Cancel in Quick Search and Stop this stage in Radical Forge do by aborting its signal"
---
