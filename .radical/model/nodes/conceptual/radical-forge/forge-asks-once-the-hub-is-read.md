---
id: "7796b646-05e9-44b8-8de9-04ac2ced2cc0"
type: "requirement"
label: "Forge asks once the Hub is read"
action: "Studio shall wait for the index before it asks the stage's questions, so that the packs, the baseline ones included, are offered"
ears_type: "event-driven"
rationale: "The questions were asked with no pack at all when the index came in later, and the stage went on without any (found by the e2e tests, 2026-11-28)."
trigger: "a Forge stage that offers concern packs (Requirements, Review) opens in Studio before the Hub's index is read"
---
