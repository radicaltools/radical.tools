---
id: "880ab4b7-4c22-4d03-aa40-2d7a72ba1845"
type: "scenario"
label: "Fitting concerns checked in Review"
given: "the open concerns of a Review stage: Backup (operability, fits every system), Tenant isolation (security, fits several customer organisations), Errors (api, fits every system) and Retention (compliance), the AI answering a Retention question from the description"
then: "all four are shown; for one organisation Backup and Retention are checked, for several Tenant isolation too; skipping the questions takes those checked; Tenant isolation and Errors are recorded in one accepted ADR \"Concerns not needed\" marked with both, which settles both for the check and needs no fitness function, and a concern left out later joins that ADR"
when: "Forge builds the concerns question for a system profile of one organisation, and for one of several, and Tenant isolation and Errors are left out"
---
