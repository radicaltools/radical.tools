---
id: "29b58248-3527-4faf-98c3-6d3c4067cfce"
type: "scenario"
label: "Requirement quotes the answer"
given: "Studio's Forge on the Requirements stage, asking \"Can a reader cancel?\", and an AI that links its requirement Cancel a reservation to the need without a quote"
then: "the need holds \"Q: Can a reader cancel?\" and \"A: Yes, until it is ready\"; the stage's task asked for the quote; the round of fixes is told the requirement derives from the need without quoting; the stage's result and the requirement's card under Rests on show the quote \"Yes, until it is ready\""
when: "the user answers \"Yes, until it is ready\" and confirms, and the round of fixes runs"
---
