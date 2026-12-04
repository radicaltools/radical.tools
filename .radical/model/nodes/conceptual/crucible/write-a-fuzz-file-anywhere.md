---
id: "3be3c4db-ccd3-44af-9646-a37a102a5533"
type: "requirement"
label: "Write a fuzz file anywhere"
action: "the package shall install beside Vitest 3 (from 3.2) or Vitest 4 and let it write a fuzz file that radical fuzz runs: worlds, actions and rules, a test case per world and per rule of each world, known failures, the survey, the replay of a finding and the shrinking of a failure."
ears_type: "event-driven"
rationale: "radical fuzz runs fuzz files, and without the engine each project would have to rebuild what those options read. Vitest 3.2 and 4 are the model's decision: the person's words name a project with Vitest 3, and 3.2 is the oldest Vitest the package test runs a fuzz file with."
trigger: "a project outside this repository installs @radicaltools/crucible"
---
