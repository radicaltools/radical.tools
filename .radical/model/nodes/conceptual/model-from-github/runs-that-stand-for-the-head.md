---
id: "e6e306f9-8c1a-47c0-8709-16a4e84c6ab4"
type: "scenario"
label: "Runs that stand for the head"
given: "a branch whose head commit was merged from pull request 7, and a completed run of that pull request's head that kept the artifact test-reports, while the head commit's own run kept none"
then: "it gives the head commit, 0 commits behind, with that run, of pull request 7, and its artifact test-reports"
when: "the reader looks for the CI runs of the branch"
---
