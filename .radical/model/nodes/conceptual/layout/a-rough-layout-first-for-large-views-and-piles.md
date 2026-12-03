---
id: "a732e9da-ebe6-43b1-9132-935196820931"
type: "requirement"
label: "A rough layout first for large views and piles"
action: "it shall sketch the view first with the semantic layered layout (persons on top, outside systems at the edge, frames as blocks, their children in layers by flow) and make its moves from that sketch: a pile always, a larger view only where the sketch reads better (costs less) than the canvas, so another run on a view tidied before, still tangled, continues where the last one stopped; not round a selection, nor when something is pinned."
ears_type: "event-driven"
rationale: "A person does not tidy a pile one element at a time: they sketch the whole first. From a sketch the moves are few and fast; from a pile of a thousand they took minutes. A large tangled view was sketched again on every run, so \"run it again for more\" started over each time (round 185–192, 2026-10-26, F-0079); now crossings fall from 935 to 799 on the second run. The limit of 120 elements and the third of the elements lying on each other are the model's decision."
trigger: "Smart Layout tidies a view of more than 120 elements, or one where more than a third of the elements lie on each other"
---
