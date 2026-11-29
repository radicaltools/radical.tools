---
id: "36098751-ed0a-438e-a057-06b28efabc04"
type: "scenario"
label: "Draw missing wireframes"
gherkin: "# Not covered by an automated test"
given: "the Mockups stage created two mockups without wireframes"
then: "the first thing of the result asks \"Draw the wireframes of the 2 screens?\"; after Not now it stays as a quiet card; Draw stores a wireframe on each mockup and the card shows them as pills, 2 of 2 drawn"
when: "the stage's result opens, the user chooses Not now, then Draw 2 wireframes on the same card"
---
