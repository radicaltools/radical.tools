---
id: "9a1934a3-6c88-4277-b144-fd4dfac8b71a"
type: "scenario"
label: "Unwrap a group of containers"
given: "a system Shop whose group Storefront holds the containers Web and API (API holds a component), with relations from a Customer to Web, between Web and API, and one from the Customer to Storefront itself"
then: "Storefront is gone, Web and API lie directly in Shop at the place on screen they had, the component stays inside API, every relation of the children is kept between the same ends, and only the relation that ended at Storefront itself is removed; a group at the top of the model leaves its child at the top"
when: "Unwrap runs on Storefront (unwrapNode, what the Unwrap button in the Actions of the properties card calls)"
---
