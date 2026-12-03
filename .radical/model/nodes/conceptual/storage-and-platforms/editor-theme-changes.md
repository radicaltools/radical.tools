---
id: "dbd4a96f-d2a6-4357-a856-dea5c3c6fc5a"
type: "scenario"
label: "Editor theme changes"
given: "Studio runs in a VS Code webview whose body has the class vscode-light."
then: "The data-theme attribute of the html element is light, then dark, then light again; and in a webview whose body has vscode-dark, Studio is dark although the theme stored in the browser under radical-theme is light."
when: "VS Code changes the body's class to vscode-dark, and then back to vscode-light."
---
