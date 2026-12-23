---
id: "9991fb44-61a0-432d-9a13-ba54cbd69dc8"
type: "scenario"
label: "Browse category and search"
given: "the Hub landing page is open"
then: "only the Data packs are listed with the link #/cat/data, Authentication is not, and the search shows Backup and recovery but not Personal data, with Data counting one pack and API & Interface none; sign-in finds Authentication and GDPR finds Personal data, whose texts do not hold the word"
when: "the user clicks the Data group and then searches for backup; or searches for a word the landing page suggests, sign-in or GDPR"
---
