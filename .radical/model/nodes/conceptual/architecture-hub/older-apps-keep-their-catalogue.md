---
id: "a62398ba-f14a-477c-bd17-07a5392dd0c2"
type: "requirement"
label: "Older apps keep their catalogue"
action: "the deploy shall serve it under a new version in the address, and leave every file under the earlier addresses as it was"
ears_type: "event-driven"
rationale: "Studio 0.7.2 would write an empty Technology stack into the model as an accepted decision. Evidence: packages/common/src/hubFormat.ts (HUB_DIR), packages/hub-catalogue/src/vite.ts, packages/ui/src/store/hubStore.ts, .github/workflows/deploy.yml"
trigger: "a catalogue is published that the installed apps would misread"
---
