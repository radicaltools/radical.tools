---
id: "ff703711-2c31-44c3-a8a9-3899ea55dc96"
type: "scenario"
label: "Show me a node"
given: "a view with several elements is open and the assistant answers a show-me request with a focus_node call for one of them, then a final text"
then: "the run's report names the node to focus, and the canvas camera flies to it: zoomed in, with the node in the middle of the canvas"
when: "the run finishes"
---
