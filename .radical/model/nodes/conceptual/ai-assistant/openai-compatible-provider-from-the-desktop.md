---
id: "f7665626-7c7d-4b0d-a565-1f39449e13a6"
type: "scenario"
label: "OpenAI-compatible provider from the desktop"
given: "the desktop app with an OpenAI-compatible provider at https://api.deepseek.com/v1 and a key"
then: "the request goes through the host's main process, not the page's fetch, as POST to https://api.deepseek.com/v1/chat/completions with the key; a 401 answers as from fetch; Cancel stops waiting at once; the page's CSP has connect-src; without the host the page fetches"
when: "the AI assistant sends it a request"
---
