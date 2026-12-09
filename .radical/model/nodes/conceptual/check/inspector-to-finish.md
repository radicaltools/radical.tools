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

The score cards must agree with themselves. The Overview's Completeness card showed "100% and 9 to fix", and across the four model cards the numbers don't add up: 100% with 9 to fix, Traceability 0 with 0 of 182, and 361 to fix at the top. Every rule gets a metric, so 100% can't stand beside findings, and under the bar the card lists what makes up 'to fix', rule by rule, summing to the pill. The breakdown must be readable, in the Model tab as on the Overview.

A dimension's card later showed 100% and 16 to fix at once: it cannot be 100% and above it 16 to fix. The big number is the percent lowered by the errors: the percent counts the rules too, as the share of the dimension's elements without an error to fix (16 of 50 fitness functions with an error: 68%), and the bar and the goal go by it.

Since tests are bound in the repository's .radical/radical.json, whether a scenario or fitness function has its check is the implementation's: those rules and their metrics belong to the implementation dimensions, not the model's.
