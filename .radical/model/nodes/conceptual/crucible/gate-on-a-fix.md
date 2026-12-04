---
id: "4f13dd13-ae13-4249-ac30-6030d6785bc6"
type: "scenario"
label: "Gate on a fix"
given: "a git repository with a bug fixed in the working tree and a test of it"
then: "the first passes all three stages; the second fails the fails-first stage, the third the flakiness stage; the fourth fails the first stage, saying no test of that name ran; each time the working tree is as before"
when: "radical harden --gate runs on the test, on a test that passes without the fix too, on a test that fails now and then, and on a name no test has"
---
