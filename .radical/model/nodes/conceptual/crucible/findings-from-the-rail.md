---
id: "4e925ddd-731f-4d01-90cd-7e3c6ea31fcf"
type: "scenario"
label: "Findings from the rail"
given: "a repository opened as a folder, whose .radical/crucible/findings holds F-0001 open from fuzz, F-0002 in question from explore and F-0003 fixed"
then: "the button counts 2, the left panel counts 1 open, 1 question and 1 fixed, the table lists F-0001 and F-0002 only, and F-0001 shows its rule, its steps, what differs and radical fuzz --replay F-0001; a section's tab goes back to the view"
when: "the user presses the 'Crucible' button on the activity rail, turns Fixed off in the left panel and picks F-0001 in the table"
---
