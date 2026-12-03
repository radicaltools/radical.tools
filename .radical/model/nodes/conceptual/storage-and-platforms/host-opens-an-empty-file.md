---
id: "4e0b7a29-c377-4992-aaba-76b430e6bfaf"
type: "scenario"
label: "Host opens an empty file"
given: "A model of another document is on screen, and Studio's host (the desktop app with --file, then the VS Code webview) has the file /work/new.radical, which reads as empty."
then: "The model has no elements and no relations and the metamodel named Radical, no notice is shown, the active document is the fs document of /work/new.radical with nothing written to it yet, and the first element added, Orders, is saved to that file."
when: "Studio's persistence starts and asks the host for its file."
---
