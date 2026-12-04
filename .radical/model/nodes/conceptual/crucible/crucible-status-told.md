---
id: "ef2af305-631f-4f73-bf0f-1f27d590fc2f"
type: "scenario"
label: "Crucible status told"
given: "a repository with Crucible settings, a fuzz file that exists and one that does not, and findings open, hardened and fixed"
then: "it names both files and which one is missing, counts the findings by status and lists the open ones, exiting 0; without settings it exits 2"
when: "radical crucible status runs, with and without --json, and in a repository without settings"
---
