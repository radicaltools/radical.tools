---
id: "e4147ecb-2e4e-4056-8c2d-5ce1d309c4a1"
type: "requirement"
label: "A Forge run kept across a reload"
action: "Studio shall bring the run back on the stage it was at, with its answers, packs, summaries, results and what each stage added, kept in the browser's (or the app's) storage for that model and not in the model's files; a stage the reload cut off while it was generated shall say so, and Generate shall take out what it had made before making it again; Done shall forget the run"
ears_type: "event-driven"
rationale: "The run lived in the panel's memory only: a reload lost it, and a new run of the same need doubled what the first had made."
trigger: "Studio is reloaded, or opens a model again, with a Radical Forge run of that model in progress"
---
