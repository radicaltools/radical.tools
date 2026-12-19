---
id: "715e86ff-e498-4a3c-97f2-9ca5dfe95af8"
type: "scenario"
label: "A page with its own fonts"
given: "the website's home page and manual, and the Hub, on a network where the font files arrive a second after the page"
then: "every request goes to the page's own address; the text is shown before the font arrives; when it has arrived the page uses Inter, and the layout has shifted by less than 0.02"
when: "a visitor opens each of them"
---
