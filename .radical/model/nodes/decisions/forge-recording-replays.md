---
id: "f2deaa70-4e2d-4945-aca3-c22f369bd5fe"
type: "fitness-fn"
label: "Forge recording replays"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

apps/e2e/tests/studio/forge-replay.spec.ts replays the recorded live Studio Forge run with no network in every pull request, and apps/bench/tests/forgeLive.test.ts checks that the Forge live workflow starts only by hand.
