---
id: "8bd026f3-dd0f-49a6-9872-f084ef1b68a1"
type: "scenario"
label: "One action bar through a run"
given: "a Forge run on a book shop's description whose Requirements stage asks three questions and whose Hub check proposes Authentication"
then: "the bar is one row of the same height at every step, its last button at its right end; it reads Start with Requirements →, then ← Description with Generate without answers, which reads Generate with 2 answers once 2 of the 3 questions are answered and Generate with your answers once all are, then Check the Hub →, then Leave out every pack with Next pack: 1 of 1 →, then Leave out this pack with Bring in 1 pack, then ← Requirements with Generate Domain model; the ⋯ menu holds Generate Requirements again, Finish here and New run…, and Esc closes only the menu; during the Hub check its card follows the stage's result folded into one line, with nothing but the stage's heading above them"
when: "the run goes from the description through the questions, the stage's result and the Hub check to the Domain model stage"
---
