---
id: "7bb233fb-7033-4952-ad4c-cbbabe8f58ce"
type: "scenario"
label: "Stage stopped at the round limit"
given: "Studio's Forge wizard and an AI that, after adding a requirement, keeps calling search_model"
then: "after 20 rounds the panel says \"This stage stopped after 20 rounds without finishing. Regenerate it, or continue with what it made.\", the Requirements step shows ! instead of ✓ with a title saying it stopped, Regenerate and Continue are offered, and the requirement stays"
when: "the user generates the Requirements stage"
---
