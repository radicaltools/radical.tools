---
id: "1c848db2-62f0-45c9-96fe-1498b410fa54"
type: "requirement"
label: "GitHub model read again"
action: "Studio shall read from GitHub only the files of the model that changed since it read them, show the model as it is now with the view on screen kept, and say how many files changed; it shall keep no file of the model in the browser's storage."
ears_type: "event-driven"
trigger: "the person asks for a model read from GitHub to be read again, or, where a token is given, the model on the branch is found changed at a check made each minute"
---
