---
id: "17c00a8e-997a-4898-a732-2ddbd9b84661"
type: "scenario"
label: "Template defaults read as text"
given: "a Hub concept text with {{KEY}} placeholders and template parameters with a default, a hint only, or neither"
then: "a default or hint is shown as plain text without {{ }}, a placeholder with neither stays {{KEY}}, and an empty default leaves nothing"
when: "the Hub fills in the defaults"
---
