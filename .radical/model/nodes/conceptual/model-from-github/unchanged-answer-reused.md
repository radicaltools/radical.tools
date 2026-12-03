---
id: "21b6d013-5b46-4518-81e6-4a58089a52ba"
type: "scenario"
label: "Unchanged answer reused"
given: "an answer of GitHub kept with the ETag abc"
then: "the request carried If-None-Match abc and the kept answer is given"
when: "the reader asks the same address again and GitHub answers 304"
---
