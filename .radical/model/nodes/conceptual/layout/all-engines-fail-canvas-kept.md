---
id: "72715f4a-dc71-4f96-80f0-ed6843112fc2"
type: "scenario"
label: "All engines fail, canvas kept"
given: "a view set to the Ensemble showing systems scattered far apart, and layout engines that all fail, or all return no positions"
then: "every engine is tried, the result names no candidate and no positions, every element stays where it was with no report and no undo step, and the user gets a warning that no candidate produced a result; with one working engine left the layout is still applied"
when: "the user runs Smart Layout"
---
