---
id: "5db0bd70-46ac-4d53-8f4b-6e2bd6477ae0"
type: "requirement"
label: "A SARIF count under the rule's name"
action: "it shall also measure that count (the open findings, the errors among them, the security findings, or the findings of named rules), over all tools and files read, under the name given, and refuse a count it does not know"
ears_type: "optional"
feature: "the sarif sensor is given --metric <name>=<count>"
rationale: "A rule of a pack names one metric in every repository; what differs is only the tool that writes the file."
---
