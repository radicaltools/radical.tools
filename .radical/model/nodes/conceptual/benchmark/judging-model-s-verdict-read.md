---
id: "e5a459fc-d10f-4454-9ae5-bed729b752e1"
type: "scenario"
label: "Judging model's verdict read"
given: "the answers of a judging model: one scoring the model 7 out of 10 with its reasons, one scoring it 11, and one with no JSON"
then: "the score 7 and its reasons are read; 11, outside 1 to 10, and the answer with no JSON are no verdict"
when: "the harness reads them"
---
