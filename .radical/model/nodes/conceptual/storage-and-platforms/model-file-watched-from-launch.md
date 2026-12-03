---
id: "83661b23-21ca-4f7c-8aed-57c6937fdb29"
type: "scenario"
label: "Model file watched from launch"
given: "The desktop app is launched with RADICAL_FILE (or `--file`) naming a model file that holds one system, \"Payments\""
then: "the file is the active model; after the outside change the app shows \"Ledger\" too; \"Billing\" is saved to the file and the app sends itself no change for that write of its own; a later change made outside is read again"
when: "another program rewrites the file with \"Payments\" and \"Ledger\", and the user then adds \"Billing\" in the app"
---
