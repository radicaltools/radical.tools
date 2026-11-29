---
id: "54fbd45f-199b-41c2-8670-cfd0d756eb97"
type: "requirement"
label: "Forge proposes baseline packs"
action: "it shall propose, unchecked, the concern packs every system needs (CI/CD pipeline, Test strategy, Release and versioning, Code quality gate) and, with an interface for people, Usability, Accessibility and Mobile and perceived performance, beside those the description calls for, which it proposes checked (one of the packs every system needs too, when the description answers one of its questions); only the packs the user leaves or makes checked have their questions asked and come into the model"
ears_type: "event-driven"
rationale: "A description of a product rarely speaks of its pipeline, its tests or its accessibility, so a model that picks only what the description names leaves out the practices every system needs; proposed checked, a click through the questions brought in every one of them, dozens of elements nobody asked for (2026-11-28), so they are proposed unchecked. ADR Forge settles concerns, C4 binds them."
trigger: "the Requirements stage of a Forge run asks its questions"
---
