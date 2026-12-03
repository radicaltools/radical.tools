---
id: "f91de199-e29b-42cc-94c0-571a7841f65d"
type: "scenario"
label: "PNG of the view on the clipboard"
given: "The bookstore model open on its context view in Designer, zoomed out until the canvas hides its relation labels, with clipboard access granted to the page."
then: "The clipboard holds an image/png picture as large as the canvas area and smaller than the window, not blank; the canvas was drawn with data-edge-labels full for the picture and hides its labels again afterwards. A table view and a Warnier view are copied as PNG pictures too."
when: "The user opens Settings on the activity rail and chooses Copy to clipboard."
---
