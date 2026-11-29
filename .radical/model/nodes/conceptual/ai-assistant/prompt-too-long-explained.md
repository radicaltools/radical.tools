---
id: "84e84b1f-3acf-4df7-b3e1-d42af85f12bd"
type: "scenario"
label: "Prompt too long explained"
given: "a provider that answers HTTP 400 \"prompt is too long: 415262 tokens > 200000 maximum\""
then: "the error says the request no longer fits the AI model's context window, how to make it smaller, and the provider's words \"prompt is too long: 415262 tokens > 200000 maximum\""
when: "the AI assistant sends it a request"
---
