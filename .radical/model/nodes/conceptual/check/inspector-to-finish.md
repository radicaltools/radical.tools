---
id: "647d92bf-5dfa-4d28-8979-fd74ea45aece"
type: "need"
label: "Inspector to finish"
kind: "stakeholder-note"
source: "Product owner, 2026-10-16"
---

I like the concept of the Inspector, but it needs more work. The Inspector should be:

- a view that shows how good the model is;
- a view that can also show how good, how faithful, the implementation is against the model (test coverage: functional tests and fitness functions);
- configurable: I also want to be able to set up the Inspector: edit the rules, the accepted levels and so on.

The expected design has three tabs (Model quality, Implementation, Settings), with accepted levels both as goals in percent and as today's baselines (max). Studio may loosen a baseline or a goal, but says that it loosens the CI gate, and the change shows in the diff of check.json.

The score cards must agree with themselves. The Overview's Completeness card showed "100% and 9 to fix", and across the four model cards the numbers don't add up: 100% with 9 to fix, Traceability 0 with 0 of 182, and 361 to fix at the top.

Q: Inspector's score cards: the % shows the weakest metric of the dimension, while 'N to fix' counts every error of every rule in it (Traceability 0% · 0 of 182 · 361 to fix). How should a card make the numbers agree?
A: "Breakdown under the bar": every rule gets a metric (so 100% can't stand beside findings), and under the bar the card lists what makes up 'to fix', rule by rule, summing to the pill.

Then: "work a bit on the formatting there, it is unreadable", and: "on Overview it is fine but in the Model tab the same".

Then, after a Forge run, a screenshot of the Inspector's model scores: Traceability 0% with "Scenario without metrics 49", Decisions 19% with "Fitness function without metrics 25": "forge finished and in the inspector;". Then: "wait, if so it is ok, but should this be in the model section or implementation?"

Q: Since tests are bound in .radical/radical.json (the repository's), whether a scenario or fitness function has its check is the implementation's: move those rules and their metrics to the implementation dimensions?
A: "do not [make it a separate pull request], add it to the same one".

Q: (No question: the person's own remark on the Inspector, 2026-11-30, with a screenshot of the model cards: Consistency 100%, goal met; Completeness 100% and 16 to fix; Traceability 100% and 3 to fix; Decisions 100% and 7 to fix.)
A: "still inconsistencies in the inspector: it cannot be 100% and above it 16 to fix"
Q: A dimension's card shows 100% (its metrics) and at the same time "16 to fix" (errors of rules no metric counts). What should the big number show?
A: "The percent lowered by the errors": the percent counts the rules too, as the share of the dimension's elements without an error to fix (16 of 50 fitness functions with an error: 68%), and the bar and the goal go by it.
