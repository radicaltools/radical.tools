---
id: "a0deede6-ddfd-4319-a0fb-962750ac6737"
type: "scenario"
label: "Checkout without a web build"
given: "The extension runs from a folder without a bundled webview build; radical.projectRoot points at a checkout that has apps/studio and no build, and radical.npmPath at a script standing in for npm."
then: "The extension runs npm run build:web in the project root with its output in the Radical.Tools output channel and opens the editor panel on the page just built. When the build fails it shows the message that starts with Radical.Tools build failed and opens no editor; when the user answers Cancel nothing is built. The custom editor of a .radical file makes the same offer."
when: "The user runs the command radical.openApp and answers Build to the offer to build the web app."
---
