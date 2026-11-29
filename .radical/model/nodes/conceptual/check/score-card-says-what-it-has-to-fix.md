---
id: "f543f162-0ac1-4a23-ada8-19001240b045"
type: "scenario"
label: "Score card says what it has to fix"
given: "a model folder whose check.json makes requirement-without-scenario, metric-invalid and scenario-without-metrics errors, with two requirements no scenario verifies, a fitness function whose metric cannot be read and a scenario with no check"
then: "the Completeness card is not at 100% (checks that can be read, 1 of 2) and lists Metric invalid 1 under its bar, the Traceability card lists Requirement without scenario 2, the implementation's Requirements verified card lists Scenario without metrics 1, each summing to its to fix count, and the Model tab's tiles say the same"
when: "the user opens the Inspector, then its Model tab"
---
