---
id: "d5d6e07b-14a8-4ca0-a721-2dd5f049965a"
type: "requirement"
label: "An acceptance has a reason and an end"
action: "it shall count a vulnerability accepted there apart from the open ones until the acceptance's date, count it as open after that date, count the acceptances that match nothing, and refuse a file whose entry has no reason or no date"
ears_type: "event-driven"
rationale: "Some vulnerabilities have no fix yet, or one that takes work. Without an acceptance the only way past the check is to raise its limit, which lets any other vulnerability in. With no end, an acceptance is never looked at again."
trigger: "the npm-audit sensor is given a file of accepted vulnerabilities"
---
