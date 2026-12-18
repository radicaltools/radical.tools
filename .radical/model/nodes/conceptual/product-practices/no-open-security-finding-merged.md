---
id: "5b9750ea-6c62-4db0-adce-82893a2af8f7"
type: "requirement"
label: "No open security finding merged"
action: "analyse its code and its workflows with CodeQL and refuse the merge while a security finding is open, neither fixed nor accepted beside the code with its reason"
ears_type: "event-driven"
rationale: "A machine finds an injection, a regular expression that can hang or a token with too many rights in minutes, and a reviewer often does not. Accepting a finding is a decision, so it is written where the code is and reviewed with it."
trigger: "a pull request is opened or updated"
---
