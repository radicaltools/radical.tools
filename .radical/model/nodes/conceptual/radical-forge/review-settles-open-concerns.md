---
id: "fd4bbc67-0b08-414b-b976-68b7728a1d12"
type: "requirement"
label: "Review settles open concerns"
action: "its Hub check shall settle the concerns the model still raises as every Hub check does, and those left unchecked shall be recorded as not needed in one accepted ADR \"Concerns not needed\" marked with each of their concerns, before the run ends"
ears_type: "event-driven"
rationale: "Once the C4 model exists, the critic knows every concern the system raises; settled inside the run, they do not come out as errors of the strict gate after it. ADR Forge settles concerns, C4 binds them."
trigger: "the Review stage of a Forge run is completed"
---
