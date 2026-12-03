---
id: "40c1471c-490c-4b28-9efd-222e926076c4"
type: "scenario"
label: "Narrow by tag and status"
given: "the Hub catalogue lists concepts with tags and statuses in several groups"
then: "the list holds the concepts with any of the chosen tags and any of the chosen statuses, narrowed by the category and the search; each chip shows how many concepts of the catalogue carry it; the chosen tags and statuses are in the page link and are chosen again after the reload"
when: "the user toggles two tag chips, then two status chips, then picks a category and types a search, and reloads the page"
---
