---
id: "4077df69-bd3d-4758-b042-0c7a697c58d4"
type: "scenario"
label: "Round prepared"
given: "a git repository with .radical/crucible/crucible.json naming a build, a folder to copy, a server and a brief, a last round of runs 3 and 4 at an earlier commit, a model with an element changed since, and an open finding"
then: "runs 5 and 6 get their folders with a copy of the build, ports 4505 and 4506, prompts naming their areas; the brief names the commit, the commits and model elements changed since the last round, the open finding, the earlier runs' folders where they are now and the report's form; a script of an earlier run is verified in its folder; the journal lists both runs; the second exits 2; the third copies the repository without its rounds folder and its .git folder"
when: "radical explore prepare --runs 2 --areas \"layout;undo\" runs, again without .radical/crucible/crucible.json's explore settings, and in a project with no build whose settings copy the repository whole"
---
