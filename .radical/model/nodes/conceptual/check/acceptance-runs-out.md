---
id: "79c854a2-909e-4aeb-b176-6c38d4e7ff6e"
type: "scenario"
label: "Acceptance runs out"
given: "a vulnerability accepted until a date, an acceptance of a package no longer used, and an entry without a reason"
then: "the vulnerability is accepted on the date and open the day after, the acceptance of the unused package is counted as unused, and the file with the entry without a reason measures nothing"
when: "the npm-audit sensor runs on that date and the day after, and with the entry without a reason"
---
