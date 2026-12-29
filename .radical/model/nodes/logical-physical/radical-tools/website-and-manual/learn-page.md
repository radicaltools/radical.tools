---
id: "7375aa84-2fa1-4274-9f37-bc3f0095a3ea"
type: "component"
label: "Learn page"
technology: "Static HTML, CSS, JavaScript"
---

apps/web/learn.html, learn.js and the films' thumbnails in apps/web/videos/: a map of the films on the Radical Tools YouTube channel, read from the top. The Introduction and Building Blocks stand one under the other, then three groups, each a box with a tint of the accent, its head (what it is for, its name, one sentence) and its films inside. In Depth (Key Concepts, The Architecture Model, Requirements, one under the other) and In Action (its episodes in order, a harness for a repository the narrator did not write and the bugs no test describes, then a dashed card for the episodes still to come, with a link to follow the channel) stand side by side, equally wide; Ways to use it runs the full width below them (the seven use cases in three columns, Play all seven, which plays the channel's playlist from the first use case, and beside the seventh a card that leads to the Use cases page). On a wide screen learn.js draws the branches between them as an SVG behind the cards, redrawn when the page resizes: an elbow from the middle of a parent's bottom edge to each child, the trunk in the parent's colour; without script the cards stand without lines. On a phone each list is a line down the page, a dot per film. A film plays in the dialog of video.js; the thumbnails are the site's own files, so nothing is loaded from YouTube until a film is opened.
