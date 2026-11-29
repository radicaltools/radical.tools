---
id: "9bd013b1-5279-400a-8f3b-bd44d4a5955a"
type: "scenario"
label: "View kind kept during a stage"
given: "a Forge stage generating"
then: "the first two are refused, saying Forge keeps the run's views; the third runs"
when: "the AI calls update_view to set a view's kind and filter, then its viewpoint, then only its folded elements"
---
