---
id: "34140cd6-7b56-4ece-b0de-27486a843935"
type: "scenario"
label: "Ollama behind CORS"
given: "Ollama is the provider and the page's request to its server fails at the network level, as a server that is down or one that refuses the page's origin does"
then: "the error says Ollama cannot be reached at the server's address and gives the `OLLAMA_ORIGINS` setting with this page's origin, with the browser's own error after it"
when: "a chat request or a ping is sent to Ollama"
---
