---
id: "684869aa-cdaa-48c8-b71c-70874bb2ce92"
type: "scenario"
label: "Removed entry, files stay"
given: "A model kept in the file `shop.radical` and a model kept in the folder `shop-model` are in the list of models"
then: "neither is listed any more and their stored handles are forgotten, while the file and every file of the folder are as they were: nothing is written, made or removed, also by a save asked for afterwards; in the desktop app the removal asks nothing of the disk"
when: "both are removed from the list"
---
