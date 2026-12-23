---
id: "36f14e9b-2f90-4401-a71a-5fd283b137e1"
type: "requirement"
label: "Hub check answers rest on the description"
action: "Radical Forge shall keep the answer only when it is the question's default, its reason quotes two or more words of the description as written there, checked without the AI, or it is a guess about people (Guesses about people err towards protection), and shall otherwise drop it, the question's default standing"
ears_type: "event-driven"
rationale: "Live run 6 (2026-11-29): the AI answered that a team builds a one-shop bookshop because the model had grown to 112 elements; that one answer brought in nine SDLC and coding packs (27 packs, 635 elements). A quote of at least two words is the model's decision: one word, such as \"shop\", is in almost any description."
trigger: "the AI proposes, in a Hub check in Studio, an answer to a question of the project profile or to a pack's question"
---
