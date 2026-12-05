---
id: "1cb8970d-0ec3-4d7e-8cfa-694bddfd921d"
type: "scenario"
label: "Crucible set up in a project"
given: "a repository with a package.json and Vitest, and no Crucible"
then: "the first run writes .radical/crucible/crucible.json, the suite spec .radical/crucible/suites/counter.json, a fuzz file that implements it and whose world passes under radical fuzz, and the rounds folder in .gitignore; the second changes no file and says it kept each"
when: "radical crucible init runs twice"
---
