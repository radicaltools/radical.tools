---
id: "2d386851-efef-4fb7-b596-313b8301a6f1"
type: "scenario"
label: "A company's Hub used by every tool"
given: "a repository whose .radical/radical.json names a Hub of the company with one pack of its own, accepted on this computer, and a model the pack applies to"
then: "each names the company's pack and none of hub.radical.tools"
when: "radical check runs, an agent calls get_issues, and the user opens the Inspector and Import from Hub"
---
