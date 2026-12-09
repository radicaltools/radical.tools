---
id: "96567076-f331-4fb7-8ffa-1ada5567f9f3"
type: "need"
label: "What to fix first"
kind: "stakeholder-note"
source: "Product owner, 2026-11-26"
---

The Inspector has to put first what the user has to fix, apart from the warnings: there is no sense in cluttering it with warnings straight away. The implementation, what the Inspector shows and how it shows it, are to be reviewed with that aim. On radical.tools' own model the debt within baselines alone is 918 findings.

What is expected:

- **To fix apart from Debt.** Only what fails the check is to fix; the warnings (the debt within baselines, the other warnings, what did not run) have a place of their own. On the Overview the scores come at the start, the fixes after them.
- **Counted as what has to be settled.** When a rule goes over its baseline ("Requirement without scenario" at 55 with max 54), the check turns all 55 findings into errors, though only one has to be settled. One cause behind several findings (the same test named by a scenario and by a fitness function, with the same condition and the same measurement) counts once.
- **Each finding in one place.** The Model and Implementation tabs keep their analysis, not lists of findings of their own.
- **Findings that say what is wrong.** A finding such as 'Scenario "Promenade heart rate trend": test e2e/trend.spec.ts › Show trend › Trend draws noise threshold and gear changes failed.' leaves the reader unsure what is written and what the error is. A finding about a test should also show what the condition of the test is.
- **Readable cards.** A scenario's card is unreadable when Verification, Tests and Views fill its lower half: these sections should fold, and the parts of Verification should be set apart. A metric condition should appear once, not as a finding and again among the checks.
- **Earlier results kept.** A local check that reads one report with one test must not bring all the metrics of the implementation to zero: the earlier results stay in force until the next full run.
- **No accidental highlight.** Part of a fitness function's condition line ("0; quarantine.incomplete" in "- quarantine.overdue 0; quarantine.incomplete 0 (static)") showed on a yellow background, with no equals sign in it.
- **Built in only where it makes sense.** A card's Built in that tells the user to map the element with radical implement does not make sense for every element.
- **Bold where it helps.** Messages and rule descriptions use bold, so that they read easily.
- **Activity rail icons** larger, with a bit more margin on the left and on the right (a matter of drawing, with no requirement of its own).

Q: Where should the warnings go (the debt within baselines, the other warnings, "Not run"): folded at the foot of the Overview, only in the Model and Implementation tabs, or in a separate "Debt" tab beside Model and Implementation, leaving the Overview clean?
A: A separate "Debt" tab.
Q: When a rule goes over its baseline ("Requirement without scenario" at 55 with max 54) and the check turns all 55 findings into errors, how should the Inspector count it in "To fix" and on the rail: count what has to be settled, 1 (changed elements first, so Studio and the CLI's 55 errors differ), 1 in Studio and in the CLI, or 55 grouped?
A: Count what has to be settled: 1.
Q: As errors go to "To fix" and warnings to "Debt", what becomes of the findings lists in the Model and Implementation tabs: remove the lists and keep the analysis (scores, traceability chain, funnels, goals, gaps, and "Not passing" in Implementation), keep the lists and draw them alike, or keep only the errors?
A: Remove the lists, keep the analysis.
Later the same day, with a screenshot of an element card's Findings (a line 'Scenario "Promenade heart rate trend": test e2e/trend.spec.ts › Show trend › Trend draws noise threshold and gear changes failed.' with "Not verified now: Show trend" under it, and a line 'Scenario "Promenade heart rate trend": no report has the file of test tests/integration/acceptance.test.ts › Agreement with the preliminary analysis › Promenade heart rate trend.'):
"Look at what you print: do you understand what is written here and what the error is?"
And then: "One more thing... when there is a local check, all the metrics of the implementation go to zero... I want the previous results to stay in force meanwhile." (In the user's project a local radical check --report had read one report with one test, and the results kept beside the model then held that one test only.)
And then, with a screenshot of a scenario's card (its attributes, then Verification with a finding, Tests · 1 and Views · 5 filling the lower half of the card): "Another thing... look at the attributes screen... a scenario, for one: it is unreadable; Verification, Tests and Views should be expandable..."
And then, with a screenshot of a line of a fitness function's conditions, "- quarantine.overdue 0; quarantine.incomplete 0 (static)", its middle ("0; quarantine.incomplete") on a yellow background and no equals sign in it: "Where does this colour come from?"
And then, with a screenshot of a card's Built in ("The repository's .radical/radical.json says nowhere. To say where: radical implement "Accept or reject recommendation" --path <folder>"): "Look this over: does it always make sense? I think not..."
And then, with a screenshot of the Debt tab's rules, each a name over a long sentence in one weight: "In the messages, and here for one, use bold... so that it reads more easily."
And then, seeing it: "Better. And can you also show somehow what the condition of the test is, and the like? The idea is that it reads easily."
And then, with screenshots of a fitness function's card, its Verification open: "Look, the Verification runs together." And, once its parts were set apart: "Further: the 100 ms metric appears twice" (as a finding, and again among the checks).
And then, with a screenshot of To fix (under Metric failed, counted as two, a scenario and a fitness function each on a row of its own with the same condition and the same measurement): "Look here: the same test two times, is that OK?"
And then: "Make the icons in the left menu larger... they are too small against the rest." (The icons of the activity rail; a matter of its drawing, with no requirement of its own.)
And then, having used it: "A bit more margin on the left and on the right" (of the activity rail's icons). And: "On the Overview in the Inspector... the scores at the start, the fixes after them." This takes the place of To fix above the scores, as first built from "what the user has to fix to appear first": what is to fix stays apart from the warnings, under the scores.
Translated from Polish.
