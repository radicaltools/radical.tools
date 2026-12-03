---
id: "6171112d-0724-4242-935a-e703d64abc6b"
type: "requirement"
label: "Night's measurements from CI"
action: "the check shall read too the measurements in the named artifacts of the latest completed run on a commit in the history that kept them, whatever commit the test results are of, and the history as the baseline its conditions compare with, a measurement never being compared with itself; it shall keep both beside the model for the Inspector, read no test report from them, and go on without them when they cannot be read."
ears_type: "event-driven"
trigger: "radical check runs with --from-ci, or Studio reads a model from GitHub with a token, and radical.json names artifacts of measurements or of their history"
---
