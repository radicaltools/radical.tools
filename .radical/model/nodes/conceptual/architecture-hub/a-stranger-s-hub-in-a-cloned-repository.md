---
id: "1e9cfa00-57b8-4aa1-9c49-57ebc3a95cbe"
type: "scenario"
label: "A stranger's Hub in a cloned repository"
given: "a cloned repository whose radical.json names a Hub nobody accepted on this computer"
then: "nothing is fetched from it until the person accepts it, with radical hub trust or Studio's button; from then on it is read, and in CI it is read at once"
when: "radical check runs, an agent calls get_issues, and the user opens Import from Hub"
---
