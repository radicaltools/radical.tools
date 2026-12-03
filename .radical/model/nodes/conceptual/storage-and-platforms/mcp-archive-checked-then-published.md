---
id: "90557156-2c69-4b1a-b7cc-ac8bbd5fbfa8"
type: "scenario"
label: "MCP archive checked, then published"
given: "The workflow npm-publish.yml and the MCP server package `@radicaltools/mcp`"
then: "the run takes the boundary check, the type-check and the tests, then verifies the packed archive, uploads it and publishes that same archive with provenance; a tag whose commit is not on main fails before anything is installed and one on main has its version checked; a manual run is a dry run unless asked otherwise and publishes only from main; a version npm already has is skipped"
when: "the release tag `v1.2.3` is pushed, or the workflow is run by hand for the package `mcp`"
---
