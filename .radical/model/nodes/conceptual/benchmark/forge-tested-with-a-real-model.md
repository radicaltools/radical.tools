---
id: "47934057-f7af-4796-8091-478da5cdd2fe"
type: "need"
label: "Forge tested with a real model"
kind: "stakeholder-note"
source: "Product owner, 2026-11-29"
---

Radical Forge has to be tested with a real language model, both in Studio (its stages calling the API) and as an agent working over MCP, without the API budget running out in a single day. The approach: record the model's answers once and replay them in every pull request for free, test single stages live, run the whole Forge live only rarely, and use an API key with a spending limit. This is work for a pull request of its own.

The live runs exposed problems in Forge itself, and they are to be fixed in the same work:

- **Model size and quality.** For a five-sentence bookshop brief, Studio produced 536 elements and settled 17 concern packs in the Review (mTLS in a service mesh, a key per tenant, Sigma rules, penetration tests), judged 3/10. Letting the AI choose the fitting security and operability packs kept 16 of 17 (476 elements, 3/10). A global system profile (PR #403) brought it to 253 elements, judged 6/10. With the Hub check after every stage, the category rules picked 15 packs, but at about 27 elements each (446 elements, 2/10). With two-level packs the agent brought in 16 packs (229 elements, 3/10) and Studio 27 packs (635 elements, 3/10), because Studio's AI answered "Who builds it?" with "a team" from the model's size, which pulled in nine SDLC and coding packs.
- **Measurement.** The packs outweigh the brief (7 requirements from the description beside 47 to 165 from the packs), and the judge cannot tell the two apart, so six paid runs scored 2 or 3 whatever changed.
- **The agent over MCP.** In the first run it stopped after 4 of 9 stages; its forge_clarify of the Requirements stage was 99,363 characters, and it wrote no requirement of the description's own. In a run on 2026-11-30 it left out Processes, Mockups, C4 and Review after States, citing "token constraints", with 9 requirements against Studio's 55. It read the State machines stage's brief (57 KB) 100 lines at a time, and forge_skip_stage accepted any stage with any reason.
- **Studio.** The first run had 8 tool errors, and every stage hit its limit of 20 rounds.
- **The Review.** It read the whole model against the gaps and proposed changes, the rounds at Finish giving the AI up to 40 findings at a time; in a live run it left 57 gaps as "false positives". The AI got no feedback on whether a fix worked: the outcome of each item reached only the report, the findings a fix brought in were never gone through, and the number of errors grew instead of falling. The Fitness stage's prompt asked for measure lines with arguments, which the check reports.

The expected outcome: live tests that run cheaply and repeatably and score faithfulness to the brief apart from the fit of the concern packs; and a Forge whose model stays in proportion to the system described, which takes Hub concerns by deterministic rules from scope questions per category, tells the AI what each change did to the model's check, works through the Review gap by gap, and does not leave out C4 and Review unless the user asks for it.

Q: Where should the live Forge tests (Studio's stages and an agent over MCP) run, so the budget does not run out in a day?
A: "Locally + by hand in CI": an npm script run on demand (the key in an environment variable), and the same as a GitHub Actions workflow started only by hand (workflow_dispatch), with a capped key in a secret. Every pull request runs only the replayed recordings, nothing live.

Q: What spending limit for one run of the live tests (past it the test stops by itself and reports an error)?
A: "No limit in the script": the limit set on the key in the Anthropic Console is enough.

Q: Which model should the live tests use?
A: "Haiku, another on request": claude-haiku-4-5 by default; an environment variable or a field of the workflow picks Sonnet or Opus for a run.

Then: "what about the option of recording and replaying later?"

Q: When should recording and replaying be built (one live run saves the model's answers to a file in the repository, and the e2e tests replay them for free in every pull request)?
A: "In this PR": the live tests record at once (--record), and e2e replays the recordings of a whole Studio Forge run; a recording is made again with one command when the prompts change.

Q: What is "the agent" in the test of Forge over MCP?
A: "Claude Code (claude -p)": a real agent, as people use it: claude -p with the radical-architecture server, as in the benchmark (apps/bench), with a simulated product owner answering its questions.

Q: What should a live test check after a Forge run?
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

Q: With the packs that do not fit unchecked, more concerns are left unchecked, and each gets its own ADR "X: not needed" (38 in the bookshop, about 50 after the change). What should happen to them?
A: "One combined ADR": one ADR "Concerns not needed" listing the concerns with a short reason each; the check passes the same, and the model has one element instead of dozens.

Then a second live run with --record: the AI asked which security and operability packs fit the bookshop kept 16 of 17 (only tenant isolation went), 476 elements, judged 3/10, the Review stage stopped at its round limit. (no requirement)
Q: The AI's judgement of what fits does not work. How should the packs be limited?
A: "In theory the questions in the Hub should settle it. But they are probably too detailed. Maybe one level up, at the level of categories. Simple questions that say algorithmically what to import?"
Proposed: a system profile, six plain questions (who uses it, how many customer organisations share it, what an hour down costs, its scale, the data kept about people, who builds and runs it), the answers proposed from the description, a condition in each of the Hub's 58 packs checked by code, and the profile proposing some of the packs' answers.
Q: Should the "system profile" be built, and where?
A: "Yes, in this PR"

Then, on the research's proposal of standard-grounded questions: "ok ... I want it differently ... each category in the Hub ... has a dedicated series of questions, so as only to choose which concerns of that category need considering at all ... and which not ... Forge reads them and the category itself, at the Hub's level, chooses which come in ... e.g. for sdlc and ci/cd - is it software for home use or a system in a company etc????"
Q: Should Forge ask the category scope questions for all 9 categories, or only for those whose packs concern the model at all (a trigger finds a database, an API or a screen)?
A: "Only those concerning the model".
Q: Triggers see a database, an API or a screen only after the C4 stage. When should Forge ask the category scope questions and choose concerns?
A: "Requirements and Review". (no requirement: the Hub check after every stage, decided next, replaced it)
Q: PR #403 already has the global profile, measured live at 253 elements instead of 536, judged 6/10. What should happen to it, now that the questions are to be per category?
A: "Rework #403 now". (no requirement)
Then: "That matters, because sometimes the C4 model depends on which concerns there are. It has to work so that practically at every stage some concerns from the Hub may come in. As the model grows some Hub concern may be absorbed. So we are talking about an extra check after every stage, which checks whether, based on the current state of the model, some elements should be taken from the Hub; so there should most likely be some logic, best deterministic, which takes the model and chooses concepts from the Hub. Maybe there should also be an earlier non-deterministic one, in which AI looks through and chooses things from the Hub."
Q: After each stage the Hub check finds the packs whose triggers just began to find something and that the category rules picked. How should they come into the model?
A: "A Hub check card": between stages a "From the Hub" card with the scope questions of the categories that just woke and the packs the rules checked; Skip takes the proposals, one can uncheck; the same over MCP (forge_hub_check).
Q: The AI part of the Hub check (it looks through the model and the Hub's index and proposes packs whose triggers have not fired yet): when should it run?
A: "After every stage".
Q: Where should the Hub check after every stage be built?
A: "All in #403" (no requirement)

Q: In api, architecture, coding, SDLC, technology and UX many packs have the rule "always", so the bookshop would get about 31 packs (7 of security and operability) and the model may grow again. What should happen to the rule "always"?
A: "Narrow the rules": "always" only where every system has to decide (authentication, secrets, backup, tests); the rest tied to the answers, e.g. API style and errors only with partners, the technology stack with several teams or a product.

Then a live run with the Hub check after every stage: 15 packs came in for the bookshop, as the rules picked, but 446 elements (about 27 a pack), judged 2/10. (no requirement)
Q: The category rules pick the right packs (15 for the bookshop), but each brings about 27 elements: 446 elements, judged 2/10. What should be done?
A: "Slim the packs from the answers": a pack brings only what fits the category's scope answers, e.g. availability for "back within hours" one ADR and one or two fitness functions instead of four ADRs; the packs' elements get conditions on the category's answers, not only on their own questions.

Asked how the questions shape the packs (element conditions on the category's answers beside the packs' own questions): "but that layer is already inside". Told that a pack's own questions choose which option of a decision, not whether the decision is needed at all; proposed a "not now" answer, or keeping the element conditions.
Q: How should the packs be slimmed, given that the packs' questions already choose the elements?
A: "change the structure of the questions in the packs, as 2-level ..."
Q: Should the packs have two-level questions: level 1 the category's questions (shared by its packs), level 2 the pack's questions, each with a condition on level 1 and asked only when it makes sense; the elements depend only on the answers to the pack's questions, a question level 1 does not open is not asked and its elements do not come in, and the separate condition on the elements goes?
A: "Yes, that is how I mean it"

Then live runs 5 and 6 with the two-level packs: the agent brought in 16 packs (229 elements, judged 3/10); Studio 27 packs (635 elements, judged 3/10). Studio's AI had answered "Who builds it?" with "a team" because "112 nodes and 115 relations with state machines and multiple concerns imply more than one or two developers", which brought in nine SDLC and coding packs. (no requirement)
Q: Studio's AI answered the scope questions from the model's size, which pulled in 9 SDLC and coding packs. Should a rule apply that an AI answer other than the default counts only with a verbatim quote from the description (checked without an LLM), otherwise the default stays?
A: "yes"

Then: "assess what is on this branch and what you would do". Assessed: the packs picked are plausible, but they outweigh the brief (7 requirements of the description beside 47 to 165 from the packs), and the judge cannot tell the two apart, so six paid runs scored 2 or 3 whatever changed. (no requirement)
Q: Should the state be secured with a local commit, without pushing, and the measurement fixed first: the report counts the requirements from the description apart from the rest, and the packs; the judge gives two scores, faithfulness to the description and the fit of the packs; and a test without an LLM checks that for the bookshop's answers the rules give at most so many packs and elements?
A: "ok, do it" (no requirement)

Q: When should Forge look at the Hub (remark of 2026-11-30)?
A: "I think I want to move check the hub to the stage before the C4 model .... that is, focus on the functional requirements ... and only look at the Hub when it matters for the implementation ... that is the C4 model ...."
Q: Where should the Hub check be, now that the stages up to Mockups focus on the functional requirements?
A: "Before C4 and after C4": before C4 the groups' scope questions and the packs that change the architecture (who signs in, personal data), so that C4 can take them in; after C4 the packs that only containers and databases wake, deterministically, without asking the scope questions again.

Q: What should change about a stage's round limit (remark of 2026-11-30)?
A: "one more ... every step hits 20 rounds .... I want the limit to be bigger and when it is reached the user can regenerate or continue"
Q: When a stage reaches its round limit, what should Continue do?
A: "It keeps generating this stage": the same stage works on for another batch of rounds from where it stopped, with what it made; beside it Generate again (from scratch) and going on to the next stage with what there is.
Q: What should the new round limit per stage be (one batch; Continue adds another of the same)?
A: "40 rounds"

Q: How does the Review work (question of 2026-11-30)?
A: "how does the review work ... does the agent go issue by issue through the check and try to fix it?"
Q: Should the Review go through the gaps one at a time?
A: "yes ... it has to go one by one ... now it makes no sense because it leaves them anyway"
Q: With the Review going through the gaps one at a time and dozens of gaps possible, how should the changes be accepted?
A: "The AI fixes, a report at the end": each gap a short AI call of its own that fixes it or says "not applicable, because ..."; no questions on the way; at the end a list of fixed / not applicable (with the reason) / not done, and the whole Review can be taken back (Generate again).

Q: Does the AI hear whether its fixes in the Review worked (question of 2026-11-30)?
A: "in the series of review and model fixing, does the AI get feedback on whether the fix worked? now instead of going down the number of errors grows ... especially measure with arguments"
Q: Should the AI hear after each item whether it is still there and what its change brought in, with up to 2 more tries, and should the Fitness stage write the sensor's name alone in measure?
A: "yes": after each item the AI hears whether it is still there and what its change brought in, with up to 2 more tries; the Fitness stage writes the sensor's name alone in measure.
Q: Which changes should give the agent feedback (remarks of 2026-11-30)?
A: "it seems to me that now only the metamodel's error is given" ... "every change, not only in the review, should give the agent feedback on how it affects the model .... sometimes it is ok ... because later stages are needed ... e.g. satisfies ... but sometimes it is the agent's error"

Q: Is the pull request ready after the live run of 2026-11-30, in which the agent over MCP left out C4 and Review?
A: "the system does not work and you ask about the PR?"
Q: The agent read the State machines stage's brief (57 KB) 100 lines at a time, and forge_skip_stage accepts any stage with any reason. What should forge_skip_stage do for C4 and Review?
A: "Refuse, unless user asked": forge_skip_stage refuses C4 and Review unless the agent passes the user's own words asking to finish without them, checked against what the user said; other stages can still be skipped for a small system.
