---
id: "0bbf6ef1-25f5-498d-ba78-7c197f3c7de0"
type: "requirement"
label: "Mistyped id read as the element"
action: "the system shall take it as that element, in Studio's AI runs and over MCP, and leave any other unknown id as written"
ears_type: "ubiquitous"
rationale: "In a live Forge run haiku copied a fitness function's id with \"b211\" for \"b190\"; add_relation failed on an unknown targetId. How far off an id may be (the same first eight characters, at most four others) is the model's decision: close enough for a copying slip, too narrow to reach another element."
unwanted_condition: "the AI names an element by an id that matches no element, relation, view or tempId but differs in at most four characters from exactly one known id with the same first eight characters"
---
