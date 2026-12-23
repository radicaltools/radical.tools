---
id: "153f37ca-2b6e-4ed3-8a5a-1943ce1ab5ea"
type: "fitness-fn"
label: "Every pack has its profile rule"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

packages/hub-catalogue/tests/profile.test.ts: every pack of the catalogue carries the profile's five questions and one rule on them, and four example projects (a prototype, an internal tool, a small shop, a large system with sensitive data) get the packs such a project plainly needs; a public site that keeps nothing about people is not asked about sign-in.

Threshold: 0 packs without a rule; the large system gets every pack
