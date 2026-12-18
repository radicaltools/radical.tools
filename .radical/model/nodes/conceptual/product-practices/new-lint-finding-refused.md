---
id: "ba8fe9be-eac4-4f43-9b64-f70328007873"
type: "scenario"
label: "New lint finding refused"
given: "a file with a recorded finding"
then: "the first is an open finding, and the second fails until the record is lowered"
when: "a change adds another finding of the same rule, and another change removes the recorded one"
---
