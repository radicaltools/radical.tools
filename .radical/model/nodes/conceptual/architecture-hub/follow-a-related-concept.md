---
id: "3ef77104-f13a-41dc-b2e4-f36dde43f347"
type: "scenario"
label: "Follow a related concept"
given: "the catalogue has a concept that refers to two other concepts, and one of those refers to the third"
then: "the bar shows one chip for each concept referred to, on every view of the concept; the click opens that chip's concept, whose bar shows its own reference; a concept that refers to none has no bar"
when: "the user opens the first concept and clicks a chip of its Related bar"
---
