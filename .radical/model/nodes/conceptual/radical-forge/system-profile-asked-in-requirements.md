---
id: "e9b98d8b-a696-4659-aeb4-db5f309c5e8d"
type: "scenario"
label: "System profile asked in Requirements"
given: "a Forge run's Requirements stage on a bookshop's description that says \"one shop\" and \"About 200 reservations a day\", and an AI that answers TENANTS and SCALE from it"
then: "the six profile questions follow the stage's own, TENANTS starting at one organisation marked with \"one shop\" and the others at their defaults; skipped, the profile is the answers they start at; changed, it takes the user's answer; an agent's profile with a key or answer the profile does not have is refused"
when: "the questions are built, then skipped, then one answer is changed"
---
