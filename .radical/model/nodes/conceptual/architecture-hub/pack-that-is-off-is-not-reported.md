---
id: "ac14f142-8340-41da-a42e-fc5a54564c30"
type: "scenario"
label: "Pack that is off is not reported"
given: "a model that raises a pack for projects of one team or more, checked without a profile, with a profile that says one team and with one that says one or two people"
then: "the concern is reported in the first two and not in the third"
when: "radical check runs on it"
---
