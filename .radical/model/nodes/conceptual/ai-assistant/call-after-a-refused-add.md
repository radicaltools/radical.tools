---
id: "ff4b50dd-f66c-42c9-b11a-9d22e59f276c"
type: "scenario"
label: "Call after a refused add"
given: "an AI run whose guard refuses an add_node with a tempId"
then: "the relation is refused, saying the element was not added, and the run reports no error"
when: "the same answer adds a relation to that tempId"
---
