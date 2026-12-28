---
id: "ae65b336-5a79-4524-9e21-d7407b056213"
type: "scenario"
label: "Second add with one tempId refused"
given: "an MCP session that added a system Shop with the tempId sys"
then: "the second add is an error that names the system Shop and its id, the model has one system, and the relation starts at Shop"
when: "the agent adds another system with the tempId sys, then a relation from sys"
---
