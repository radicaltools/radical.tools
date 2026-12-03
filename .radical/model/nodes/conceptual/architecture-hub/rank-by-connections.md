---
id: "15f7c5bf-a608-4792-8b4b-1b9c127eade6"
type: "scenario"
label: "Rank by connections"
given: "the Hub catalogue lists concepts of several groups, some of which refer to each other"
then: "by Name and by Category the concepts are in their groups by name; by Connections they are one list without groups, ordered by how many concepts each links to or is linked from, ties by name; the page link names the sort for Category and Connections and none for Name, and the reload opens the ranked list"
when: "the user picks Category, then Connections, then Name in the Sort list, and reloads the page on Connections"
---
