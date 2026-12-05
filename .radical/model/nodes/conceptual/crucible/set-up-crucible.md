---
id: "22f8c84a-28f2-4e6b-a4c4-6805121553b8"
type: "requirement"
label: "Set up Crucible"
action: "the CLI shall write .radical/crucible/crucible.json with the findings folder and one fuzz file, a suite spec in .radical/crucible/suites (an example world, actions and rule), the fuzz file that implements it (replaying the hardened findings), add the rounds folder to .gitignore, and leave every file that exists already as it is, saying which it kept"
ears_type: "event-driven"
trigger: "the user runs radical crucible init in a repository"
---
