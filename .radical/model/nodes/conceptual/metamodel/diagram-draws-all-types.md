---
id: "77d3b097-de63-442a-a465-7f28b2703927"
type: "scenario"
label: "Diagram draws all types"
gherkin: |
  And the ADR box shows a "↻ Supersedes" chip instead of a loop
  And Show Contains and Show properties on boxes are on, with 53 containment edges and ears_type listed on the Requirement box
  And unchecking Show Contains leaves only the 3 edges that give Blueprint and Group their parents: from Domain and Group to Blueprint, and from Software System to Group
  And "none" then Show Constrains leaves 24 edges between 11 types
  And unchecking Show properties on boxes removes ears_type from the Requirement box
given: "a model running under the Radical metamodel, stored only by its preset id"
then: "all 23 node types are drawn as non-overlapping boxes in the frames C4, Domain, Governance, Requirements, States, Process, UX and Other, with relation names on the lines"
when: "the user opens the metamodel editor and switches to the Diagram tab"
---
