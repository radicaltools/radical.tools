---
id: "439a395d-718b-4280-baea-94519920caa5"
type: "scenario"
label: "Read again shows the model as it is"
given: "the model of acme/shop open in Studio, read from GitHub, with 1 finding to fix, and a push since that settles it by adding a scenario"
then: "the Inspector says nothing is to fix, where it was open, Studio says how many files changed, and only those files were asked of GitHub; asked again with no push since, it says the model has not changed and asks for no file"
when: "the user chooses Read again from GitHub in the Models menu"
---
