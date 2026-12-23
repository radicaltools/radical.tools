---
id: "06b33ae1-6aa9-472f-ace7-a5f63581fca2"
type: "scenario"
label: "Bound pack passes check"
given: "every concern pack of the catalogue, and a small model its trigger fires on"
then: "its ADR is marked with the pack's concern and its fitness functions implement it; the concern is no longer reported, and no rule other than fitness-fn-without-metrics and metric-not-measured reports what the import brought in"
when: "the pack is imported with every combination of its answers and bound to an element its trigger finds"
---
