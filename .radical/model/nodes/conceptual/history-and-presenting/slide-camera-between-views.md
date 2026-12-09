---
id: "be3ea289-8e78-4426-bb35-97da4dd8862a"
type: "need"
label: "Slide camera between views"
kind: "stakeholder-note"
source: "the author, 2026-11-16"
---

In presentations the camera must move smoothly from slide to slide. When a slide opens a new view, the canvas zooms and then the camera changes quickly, while slides that follow within the same view already move smoothly.

Two fixes improved this only in part: slides between two canvas views still jumped, and a slide after a slide with no canvas looked as if the camera first moves and only then flies in. On slide changes within the same view, the camera seems to be reset before it moves: it does not start exactly from the camera position of the previous slide.

The expected outcome: every slide transition starts from the camera position of the previous slide and flies straight to the next one, whether or not the view changes.
