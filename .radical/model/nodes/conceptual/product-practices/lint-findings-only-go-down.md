---
id: "9b7ad461-09d1-48a1-bcc9-c0d87912a7bf"
type: "requirement"
label: "Lint findings only go down"
action: "refuse the merge when a file has more findings of an ESLint rule than are recorded for it, or fewer than recorded until the record is lowered"
ears_type: "event-driven"
rationale: "The code had findings before the rules came. Recording them by file and rule lets every change be held to the rules at once, and the record can only shrink."
trigger: "a pull request is opened or updated"
---
