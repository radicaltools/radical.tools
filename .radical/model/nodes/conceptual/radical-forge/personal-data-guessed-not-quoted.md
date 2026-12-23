---
id: "d61dc306-d8d6-402f-8996-b2bc8320dbf1"
type: "scenario"
label: "Personal data guessed, not quoted"
given: "the description \"Readers reserve a book online and pick it up in the shop. About 200 reservations a day, one shop.\""
then: "the data question starts at ordinary personal data with the reason shown as a guess, and the size and the users stay at their defaults"
when: "the AI answers DATA = personal because readers' names must be kept, SIZE = team because the model is large, and USERS = makers because nobody else is named, none of them quoting the description"
---
