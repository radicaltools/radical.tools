---
id: "c94909a4-889a-4d59-b0f6-69991fe0ac09"
type: "scenario"
label: "GitHub repository opens in Viewer"
given: "Studio in a browser, and GitHub answering for the public repository acme/shop with a model of the system Shop"
then: "Studio shows the model Shop in Viewer, its address names the repository, and the Models menu says it is read from GitHub, read-only; a link with that address opens it again, in Viewer also when the link asks for Designer"
when: "the user chooses Open, then GitHub repository, and names acme/shop"
---
