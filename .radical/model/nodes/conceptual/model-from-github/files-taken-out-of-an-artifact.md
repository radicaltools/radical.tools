---
id: "826989ae-630d-47bb-859b-49f17ea63279"
type: "scenario"
label: "Files taken out of an artifact"
given: "a zip archive, as GitHub gives an artifact, with the files metrics/1.json, compressed, and vitest.json, stored as it is"
then: "it gives the text of metrics/1.json, and leaves vitest.json unread"
when: "the reader takes the files under metrics out of it"
---
