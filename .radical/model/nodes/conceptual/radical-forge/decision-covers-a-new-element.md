---
id: "598bab60-bb56-4965-a45a-0d4d723a624c"
type: "scenario"
label: "Decision covers a new element"
given: "a model with the accepted decision Authorization, implemented by one fitness function, both constraining the API, and a web app no decision covers"
then: "the decision and its fitness function also constrain the web app, nothing is added for the API, and a decision that is proposed, or that settles several concerns at once, is not used"
when: "the concern is settled for the API and the web app"
---
