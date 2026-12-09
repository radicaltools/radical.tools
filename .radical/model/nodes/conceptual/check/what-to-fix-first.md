---
id: "96567076-f331-4fb7-8ffa-1ada5567f9f3"
type: "need"
label: "What to fix first"
kind: "stakeholder-note"
source: "Product owner, 2026-11-26"
---

The Inspector has to put first what the user has to fix, apart from the warnings: there is no sense in cluttering it with warnings straight away. The implementation, what the Inspector shows and how it shows it, are to be reviewed with that aim. On radical.tools' own model the debt within baselines alone is 918 findings.

What is expected:

- **To fix apart from Debt.** Only what fails the check is to fix; the warnings (the debt within baselines, the other warnings, what did not run) have a place of their own, beside Model and Implementation: a separate "Debt" tab. On the Overview: the scores at the start, the fixes after them.
- **Counted as what has to be settled.** When a rule goes over its baseline ("Requirement without scenario" at 55 with max 54), the check turns all 55 findings into errors, though only one has to be settled: the Inspector and its rail count what has to be settled: 1. One cause behind several findings (the same test named by a scenario and by a fitness function, with the same condition and the same measurement) counts once.
- **Each finding in one place.** The Model and Implementation tabs keep their analysis, not lists of findings of their own. Their analysis is the scores, the traceability chain, the funnels, the goals, the gaps, and "Not passing" in Implementation: remove the lists, keep the analysis.
- **Findings that say what is wrong.** A finding such as 'Scenario "Promenade heart rate trend": test e2e/trend.spec.ts › Show trend › Trend draws noise threshold and gear changes failed.' leaves the reader unsure what is written and what the error is. A finding about a test should also show what the condition of the test is, so that it reads easily.
- **Readable cards.** A scenario's card is unreadable when Verification, Tests and Views fill its lower half: Verification, Tests and Views should be expandable, and the parts of Verification should be set apart, as now the Verification runs together. A metric condition should appear once: today the 100 ms metric appears twice, as a finding and again among the checks.
- **Earlier results kept.** A local check that reads one report with one test must not bring all the metrics of the implementation to zero: the earlier results stay in force until the next full run.
- **No accidental highlight.** Part of a fitness function's condition line ("0; quarantine.incomplete" in "- quarantine.overdue 0; quarantine.incomplete 0 (static)") showed on a yellow background, with no equals sign in it.
- **Built in only where it makes sense.** A card's Built in that tells the user to map the element with radical implement does not make sense for every element.
- **Bold where it helps.** Messages and rule descriptions use bold, so that they read easily.
- **Activity rail icons** larger, with a bit more margin on the left and on the right.
