---
id: "e66be393-ba51-4056-a315-49d26aeaa283"
type: "scenario"
label: "A new catalogue beside the old one"
given: "the packs older apps read, served at hub/index.json and in hub-data.json, and a build with the new packs"
then: "it holds the catalogue under hub/v2/ and no other, neither hub/index.json nor hub-data.json; the deploy writes only under hub/v2/; and the Hub and the new Studio ask for hub/v2/index.json"
when: "the build is made and deployed"
---
