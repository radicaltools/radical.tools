---
id: "6a8f295d-e892-4671-af8f-c02a1656ebb0"
type: "requirement"
label: "Too long a request explained"
action: "The AI assistant shall say that the request no longer fits the AI model's context window and how to make it smaller, beside the provider's own words, instead of the provider's raw error."
ears_type: "unwanted-behaviour"
rationale: "The raw JSON error (\"invalid_request_error … prompt is too long\") does not tell the user what to do."
unwanted_condition: "the provider refuses a request as longer than its model's context window"
---
