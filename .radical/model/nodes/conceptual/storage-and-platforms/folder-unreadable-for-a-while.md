---
id: "92e99375-cfc9-4b37-a44b-b892f1f72add"
type: "scenario"
label: "Folder unreadable for a while"
given: "a model kept in a browser folder, open in Studio, whose files the page then cannot read while the folder changes outside"
then: "the model stays on screen with its 3 elements, no file of the folder is removed, and once the files read again the folder still holds all 6 elements"
when: "Studio reloads it and the user renames an element meanwhile"
---
