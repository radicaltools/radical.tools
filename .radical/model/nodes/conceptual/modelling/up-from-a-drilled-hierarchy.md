---
id: "3c6ca73c-8a55-4cbc-817b-5b70cbe59597"
type: "scenario"
label: "Up from a drilled hierarchy"
given: "a Hierarchy view of the bookstore model drilled into the API, its breadcrumb All, Bookstore, API"
then: "each moves the view to the parent of what it showed: Bookstore after Esc, All after Backspace and again after Up, and at All the Up button is gone; the saved drill level of the view follows"
when: "the user presses Esc, then Backspace, then drills into Bookstore again and clicks Up"
---
