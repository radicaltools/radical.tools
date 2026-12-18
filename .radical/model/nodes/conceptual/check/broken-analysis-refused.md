---
id: "d66a891d-e857-44e5-991e-a6de2921fd74"
type: "scenario"
label: "Broken analysis refused"
given: "a SARIF file without runs, and one whose run says its execution was not successful"
then: "it measures nothing, names the file and says what is wrong"
when: "the sarif sensor reads each"
---
