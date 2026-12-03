---
id: "98816545-5129-4138-b94f-150d5ccaf5cf"
type: "scenario"
label: "New ADR starts proposed"
given: "a model under the Radical (governance) metamodel"
then: "the new ADR's status is `proposed`; the statuses proposed, accepted, deprecated and superseded pass Validation while `rejected` is reported as not one of its options; and the type keeps Date, Context, Decision, Consequences and \"Alternatives considered\" as text fields"
when: "an ADR is added with nothing but its name, and ADRs are given each status in turn"
---
