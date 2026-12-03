---
id: "b3899252-a903-4e61-bac6-307792d38548"
type: "scenario"
label: "Model files read from GitHub"
given: "a repository acme/shop whose .radical/model holds radical.md, 2 element files and _layout.json, beside a README.md"
then: "with the token it asks GitHub for the 4 files of the model in 1 request and leaves README.md out; without it, it reads each of the 4 from raw.githubusercontent.com"
when: "the reader reads the model with a token, and again without one"
---
