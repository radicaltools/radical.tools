---
id: "9b08857f-4b5b-4511-8064-587aea4283e5"
type: "requirement"
label: "Refuse a link behind a login"
action: "the system shall keep nothing of it and answer that its pages are to be exported (PDF, HTML or Markdown) into a folder or a .zip given instead"
ears_type: "unwanted-behaviour"
rationale: "Assay holds no credentials (ADR Radical Assay); a sign-in page kept as a document would be cited as if it said something. The answers 401, 403 and 407 are the model's decision."
unwanted_condition: "a source link answers 401, 403 or 407, or is redirected to a sign-in page"
---
