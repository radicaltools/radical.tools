---
id: "ceb0b163-e237-47db-8f3d-febed32df824"
type: "scenario"
label: "New-window link in the desktop app"
given: "The desktop app's main process has started and created its window."
then: "The address is handed to the system's default browser, Electron is answered with the action deny, and the app still has its one window."
when: "A page asks to open https://radical.tools/manual.html#views in a new window."
---
