---
id: "00803158-0ddd-40ed-a8f4-e637a14c643d"
type: "requirement"
label: "Crucible status"
action: "the CLI shall print where the settings are, each fuzz file and whether it exists, the findings counted by status, each open finding with its id and title, and the last exploration round, exiting 0, or 2 when there are no settings"
ears_type: "event-driven"
rationale: "The exit statuses 0 and 2 are the model's decision, as every radical command uses them: 0 done, 2 could not run."
trigger: "the user runs radical crucible status (with --json for a program)"
---
