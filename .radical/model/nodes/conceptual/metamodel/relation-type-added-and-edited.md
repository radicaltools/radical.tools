---
id: "96a68fea-9797-43e1-af15-656ad1d792b3"
type: "scenario"
label: "Relation type added and edited"
given: "the bookstore model open in Studio with the metamodel editor shown"
then: "the saved metamodel has the relation type `rel1` with that label, description, forwardLabel and inverseLabel, the one allowed pair person to system with min 1 and max 3, and the property \"evidence\""
when: "the user clicks Add relation type, names the new type \"Audits\", types a description, \"audits\" as Reads as and \"is audited by\" as Reads back as, adds a pair from Person to Software System with min 1 and max 3, and adds a property keyed \"evidence\""
---
