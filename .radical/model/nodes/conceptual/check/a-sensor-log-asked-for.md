---
id: "638ce91e-bb61-4b3b-8961-d7e9e4356386"
type: "scenario"
label: "A sensor log asked for"
given: "the same sensor on two elements"
then: "logs/ holds one file for each element with both outputs of the command, and the terminal shows neither"
when: "radical sense run runs with --log logs"
---
