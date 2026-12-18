---
id: "1a30dac9-dd25-4bd0-b216-7dc01fd850a8"
type: "scenario"
label: "SARIF results measured"
given: "a CodeQL result with security findings, a quality finding and findings suppressed in the code, with and without a reason, and an ESLint result"
then: "it measures the open, security, quality and suppressed findings of each tool apart, the suppressed ones never among the open, and judges no value"
when: "the sarif sensor reads them"
---
