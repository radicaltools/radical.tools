---
id: "543e1628-fce9-4fae-8e95-acb60a2b5126"
type: "scenario"
label: "Plain check after a check with reports"
given: "a strict model checked with --report, so its test results are kept"
then: "it exits with the status the results give, and says when they were read"
when: "radical check runs without --report"
---
