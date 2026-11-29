---
id: "dc529039-005a-45fa-9d74-a22c3e4b4a38"
type: "scenario"
label: "Recorded Forge run replays"
given: "a recording of a live Studio Forge run on the click & collect test brief, made with fixed element ids"
then: "Studio asks for nothing the recording does not hold, the stages it stops at their round limit are the ones the recorded run stopped, and the model it leaves passes its check"
when: "the e2e suite replays it with no network and no key"
---
