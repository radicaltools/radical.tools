---
id: "8707b27a-6155-46c6-b62c-eb87d7492832"
type: "scenario"
label: "A bound test whose file is gone"
given: "a repository whose radical.json binds one scenario to a test in a file it has, one to a file it lacks, one by the end of a path it has, and one by a class name"
then: "it reports test-file-missing, an error, only for the scenario whose file is gone; without git it finds the same files, and the deleted file is reported at once"
when: "radical check runs; then in a folder without git, and after the file of one test is deleted and its removal not staged"
---
