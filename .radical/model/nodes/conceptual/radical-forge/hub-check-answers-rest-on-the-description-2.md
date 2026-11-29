---
id: "e99b1ef0-117f-4e4a-bdad-e914b7e706c9"
type: "scenario"
label: "Hub check answers rest on the description"
given: "the description \"Readers reserve a book online and pick it up in the shop. About 200 reservations a day, one shop.\""
then: "consumers and the default are kept, the answer resting on the model's size is dropped and its default stands, and a single quoted word is no quote"
when: "the AI answers USERS = consumers because \"Readers reserve a book online\", TENANCY = shared because the model holds 112 nodes, and TENANCY = one (the default) with no words of the description"
---
