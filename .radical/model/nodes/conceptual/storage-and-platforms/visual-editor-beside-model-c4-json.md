---
id: "7f4fd006-61ba-4d5d-9b3c-68c110a43b20"
type: "scenario"
label: "Visual editor beside model.c4.json"
given: "A Marketplace install of the extension (Studio's web build bundled) with model.c4.json open in the active text editor."
then: "One webview panel opens in the column beside the text editor and is told the file's path; the second run reveals that panel and opens no other; the panel is sent a file:external-change message with the file's new content; the content of the writeFile message is on disk; the status bar item marks the file as open with $(check) until the panel is closed."
when: "The user runs the command radical.openFile, which the editor title button and the status bar item both run, runs it again, the file is then changed on disk outside the editor, and Studio sends a writeFile message."
---
