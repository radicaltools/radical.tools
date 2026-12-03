---
id: "dfe84e22-af14-4e49-b515-a42908eb0bb0"
type: "scenario"
label: "Scrolling through the manual"
given: "The contents links and the section ids of apps/web/manual.html, in the order of the page, on a stand-in page on which the manual's script docs.js runs."
then: "The contents entry of that section, and no other, has the class active, which style.css draws in its own colours; at the end of the page the last entry is highlighted and the sidebar has scrolled to keep it in view."
when: "The reader scrolls so that each section in turn is at the top of the window, down the page and back up, and then to the end of the page."
---
