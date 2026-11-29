---
id: "47934057-f7af-4796-8091-478da5cdd2fe"
type: "need"
label: "Forge tested with a real model"
kind: "stakeholder-note"
source: "Product owner, 2026-11-29"
---

On testing Radical Forge with a real model (2026-11-29): "think meanwhile about how to test Forge with an LLM ... I can give you a token ... but I don't want the budget to run out in 1 day". Proposed: record once and replay always, live tests of single stages, a rare full live run, a key with a spend limit. "yes, that is a candidate for a separate PR". Then: "go back to the PR about testing Forge and the agent".

Q: Where should the live Forge tests (Studio's stages and an agent over MCP) run, so the budget does not run out in a day?
A: "Locally + by hand in CI": an npm script run on demand (the key in an environment variable), and the same as a GitHub Actions workflow started only by hand (workflow_dispatch), with a capped key in a secret. Every pull request runs only the replayed recordings, nothing live.

Q: What spending limit for one run of the live tests (past it the test stops by itself and reports an error)?
A: "No limit in the script": the limit set on the key in the Anthropic Console is enough.

Q: Which model should the live tests use?
A: "Haiku, another on request": claude-haiku-4-5 by default; an environment variable or a field of the workflow picks Sonnet or Opus for a run.

Then: "what about the option of recording and replaying later?"

Q: Recording and replaying: one live run saves the model's answers to a file in the repository, and the e2e tests replay them for free in every pull request. When?
A: "In this PR": the live tests record at once (--record), and e2e replays the recordings of a whole Studio Forge run; a recording is made again with one command when the prompts change.

Q: What is "the agent" in the test of Forge over MCP?
A: "Claude Code (claude -p)": a real agent, as people use it: claude -p with the radical-architecture server, as in the benchmark (apps/bench), with a simulated product owner answering its questions.

Q: What should a live test check after a Forge run? (several may be picked)
A: "The model passes its check, Expectations of the brief, Studio = MCP, Judged by an LLM":
- radical check of the model (the implementation left out) without errors, every stage done, none at its round limit, no tool errors;
- for each test brief a list of what must be in the model (a requirement quoting "three days", a state machine of the reservation, a container for the e-mails), checked without a model (types, quotes, words);
- the same brief through Studio and through the agent: the counts of elements of each type and the check's result compared, within set ranges;
- a separate model scoring the model against the brief (e.g. 1-10) with its reasons.

Then a screenshot of the Anthropic Console's "Connect to the Claude API" (your own machine with the ant CLI, CI with no stored secrets, an API key): "do I really need [an API key]?" Told that ant auth login and workload identity federation need no key, and that Studio and the judging model would still be billed to the API organisation while the agent could run on the Claude Code login: "will I then use the API pool or my main pool?"

Q: Should the agent run on your subscription, and Studio and the judging model on the API pool?
A: "yes ... the agent from the subscription, but Studio and MCP ... must be as faithful as possible .. integration through the API".

Then, on what the first live run found (Studio: 536 elements from five sentences, 17 concern packs settled in Review, judged 3/10; the agent: stopped after 4 of 9 stages, its forge_clarify of the Requirements stage 99,363 characters and no requirement of the description's own, judged 2/10; Studio: 8 tool errors): "fix these too in this PR".

Q: Review checks the security and operability groups whole, and skipping its questions imports them: for a bookshop with one shop that is 17 packs (mTLS in a service mesh, a key per tenant, Sigma rules, penetration tests), about 400 elements. What should be checked to start with?
A: "ok .. isn't it ok that they come in ... a simple system may need a lot, what do you think?" Told: some of them a simple system needs (staff sign-in, backups, personal data, an availability target), but a pack brings decisions made for an enterprise with requirements and fitness functions to meet, such as tenant isolation without tenants. (no requirement)
Q: Which concern packs should Forge's Review check to start with?
A: "Fitting the model": of the security and operability groups only those that fit the model (e.g. tenant isolation only with tenants), plus everything the description calls for; the rest are proposals, unchecked.

Q: With the packs that do not fit unchecked, more concerns are left unchecked, and each gets its own ADR "X: not needed" (38 in the bookshop, about 50 after the change). What to do with them?
A: "One combined ADR": one ADR "Concerns not needed" listing the concerns with a short reason each; the check passes the same, and the model has one element instead of dozens.

Then a second live run with --record: the AI asked which security and operability packs fit the bookshop kept 16 of 17 (only tenant isolation went), 476 elements, judged 3/10, the Review stage stopped at its round limit. (no requirement)
Q: The AI's judgement of what fits does not work. How should the packs be limited?
A: "In theory the questions in the Hub should settle it. But they are probably too detailed. Maybe one level up, at the level of categories. Simple questions that say algorithmically what to import?"
Proposed: a system profile, six plain questions (who uses it, how many customer organisations share it, what an hour down costs, its scale, the data kept about people, who builds and runs it), the answers proposed from the description, a condition in each of the Hub's 58 packs checked by code, and the profile proposing some of the packs' answers.
Q: Build the "system profile" and where?
A: "Yes, in this PR"
