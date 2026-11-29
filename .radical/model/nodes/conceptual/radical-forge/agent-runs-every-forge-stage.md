---
id: "e72cd604-5d53-429f-ba09-07082585dcc6"
type: "scenario"
label: "Agent runs every Forge stage"
given: "an agent's Forge run whose Requirements stage imported the Authentication pack and wrote no requirement of its own"
then: "the first completion is refused, saying no requirement derives from the description; the second completes; Domain model is skipped; leaving out Fitness functions is refused as open with something added"
when: "the agent completes the stage, then adds a requirement derived from the description and completes it, begins the Domain model stage and leaves it out with a reason, then begins Fitness functions, adds a fitness function and tries to leave that stage out"
---
