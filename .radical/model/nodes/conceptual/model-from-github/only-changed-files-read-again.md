---
id: "95987409-8511-44e5-ac3a-2055befe23ea"
type: "scenario"
label: "Only changed files read again"
given: "the model of acme/shop read before, with its 4 files, and a push since that changed 1 of them and added 1"
then: "it asks GitHub for those 2 files only, gives the 5 files of the model as they are now, and says the model is of another version"
when: "the reader reads the model again with what it read before"
---
