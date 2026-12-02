---
id: "764b4211-c332-46e0-93fc-677abde1cc3f"
type: "requirement"
label: "Plugin published after npm"
action: "GitHub Actions shall commit the plugin folder alone to the branch claude-plugin, leaving out a pre-release and a plugin that has not changed."
ears_type: "event-driven"
rationale: "The directory reads the branch at every commit. On main the new version stands before npm has it, and a plugin installed then would not start."
trigger: "npm-publish.yml has published a release of the MCP server to npm"
---
