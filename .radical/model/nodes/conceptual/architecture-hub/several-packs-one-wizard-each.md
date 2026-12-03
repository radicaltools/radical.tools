---
id: "76636336-1659-45df-860b-f65623f218aa"
type: "requirement"
label: "Several packs, one wizard each"
action: "open the concern wizard of the first, and after each import the wizard of the next not yet imported, naming its place (\"2 of 3\"), close the dialog after the last, and leave the dialog open on the list when the user cancels one"
ears_type: "event-driven"
rationale: "The dialog closed after the first pack's import and the others were lost. Product owner, Hub review 2026-10-22. Naming the place as \"2 of 3\" is the model's decision."
trigger: "Studio's Hub import dialog opens for several concern packs (a Hub link of the user's selection)"
---
