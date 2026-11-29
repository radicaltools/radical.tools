---
id: "1d4634d5-126f-4a02-a48b-b10b43e61af4"
type: "scenario"
label: "Studio and agent compared"
given: "the summaries of a Studio run and an agent run of one brief, whose ranges allow the requirements to differ by half"
then: "a count of a type outside its range fails the brief naming the type and both counts, and counts within it pass"
when: "the harness compares them"
---
