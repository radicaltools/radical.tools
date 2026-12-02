---
id: "b2e27d7f-1708-4fcc-bb22-9ec1cb348549"
type: "requirement"
label: "A view never arranged is sketched first"
action: "Smart Layout shall sketch it first, as it does a pile, and make its moves from that sketch."
ears_type: "event-driven"
rationale: "The concern views opened with most of their elements where All elements has them, 97,000 px apart; the moves drew them together one by one, for 10 to 150 seconds, to a worse layout. The author's own views fill a tenth and more. Assumed, not asked: the share, 0.5%, is the model's decision."
trigger: "Smart Layout tidies a view whose elements fill less than 0.5% of it, with nothing pinned and not round a selection"
---
