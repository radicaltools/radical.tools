---
id: "2418130b-d82a-48a5-acdb-a9070d7fecdc"
type: "scenario"
label: "Forge run back after a reload"
given: "a Forge run whose Requirements stage made 2 requirements"
then: "after the first reload the Forge button waits for the user and the run opens on Requirements with its 2 requirements; after the second the stage says it was cut off, and Generate leaves 1 domain and 2 requirements; after Done a reload opens a new run"
when: "the page is reloaded, the run goes on to the Domain model stage, the page is reloaded again while that stage is generated, and the user generates it again, then finishes with Done"
---
