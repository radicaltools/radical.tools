---
id: "7f7aa020-dcce-46f0-82e9-e0194eb8444e"
type: "scenario"
label: "No model in the home folder"
given: "the home folder as the working directory, with no model"
then: "the first call is refused and writes nothing, the second starts the model in the folder named"
when: "a client calls start_model without a folder, and then with one"
---
