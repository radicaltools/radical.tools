---
id: "a3dbdde6-88c4-42c4-a721-08c88626793c"
type: "scenario"
label: "Trace relations allowed and refused"
given: "a model under the Radical (governance) metamodel holding a requirement and one element of each other type"
then: "Satisfies is accepted from a person, system, container, component, database, web app, queue, domain, state machine and entity to the requirement and refused from an ADR; Verifies is accepted from a scenario to the requirement and to a state machine and refused to an ADR; Traces to is accepted from the requirement to an ADR and to a fitness function and refused to a system"
when: "relations of the types Satisfies, Verifies and Traces to are added between them"
---
