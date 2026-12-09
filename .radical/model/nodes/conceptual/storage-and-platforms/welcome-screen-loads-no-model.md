---
id: "c54d5203-afd3-4866-a0b4-123a94415a60"
type: "scenario"
label: "Welcome screen loads no model"
given: "a browser where Studio keeps a model that was open last time"
then: "the Welcome screen stands over an empty canvas and the kept model is neither loaded nor saved; once picked, the model is loaded and shown"
when: "the user opens Studio without a URL hash, and then picks that model under Recent"
---
