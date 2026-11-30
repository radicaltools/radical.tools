---
id: "7bb233fb-7033-4952-ad4c-cbbabe8f58ce"
type: "scenario"
label: "Stage stopped at the round limit"
given: "Studio's Forge wizard and an AI that, after adding a requirement, keeps calling search_model"
then: "after 40 rounds the panel says \"This stage stopped after 40 rounds without finishing. Keep generating it, generate it again, or go on with what it made (⋯).\", the Requirements step shows ! instead of ✓ with a title saying it stopped, the bar offers Generate Requirements again and Keep generating Requirements and the ⋯ menu Go on with what it made, and the requirement stays; kept generating, the stage goes on from where it stopped, keeps the requirement and ends"
when: "the user generates the Requirements stage"
---
