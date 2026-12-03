---
id: "87e4b9b7-fbb8-49a5-930c-69a510b5e22e"
type: "scenario"
label: "Limit reached"
given: "GitHub answering 403 with no requests remaining and a reset at 12:00"
then: "the first answer says the limit is reached until 12:00, the second does not ask GitHub at all, and the third asks again; Studio says until when the limit is used up and that a token lifts it"
when: "the reader asks, asks again before 12:00, and once more after it"
---
