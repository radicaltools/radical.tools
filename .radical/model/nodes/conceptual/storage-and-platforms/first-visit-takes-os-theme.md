---
id: "45d1b7fe-147b-4ba1-8484-2f347b1ae332"
type: "scenario"
label: "First visit takes OS theme"
given: "A visitor who has chosen no theme on radical.tools, whose operating system prefers light (or dark)"
then: "the page's `data-theme` is light (or dark) before the page is parsed, a theme chosen earlier stands over the system's, and every page, index.html and manual.html among them, runs `theme.js` before its first stylesheet"
when: "a page of the website or the manual runs `theme.js` from its head"
---
