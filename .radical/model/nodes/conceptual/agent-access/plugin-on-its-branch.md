---
id: "cff3b983-0268-4303-abcc-90e9d352b466"
type: "scenario"
label: "Plugin on its branch"
given: "a repository with the plugin folder and other files, and no branch claude-plugin"
then: "the branch holds the plugin folder's files alone, the second run adds no commit, and the next release is one commit on top; the job runs after npm and not for a pre-release"
when: "the release job publishes the plugin, runs again with nothing changed, and publishes the next release"
---
