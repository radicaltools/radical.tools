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

## The live tests

- **Where they run.** Locally and by hand in CI: an npm script run on demand, with the key in an environment variable, and the same as a GitHub Actions workflow started only by hand (workflow_dispatch), with a capped key in a secret. Every pull request runs only the replayed recordings, nothing live.
- **Spending.** There is no limit in the script: the limit set on the key in the Anthropic Console is enough.
- **Model.** Haiku by default (claude-haiku-4-5); an environment variable or a field of the workflow picks Sonnet or Opus for a run.
- **Recordings.** Built with the live tests, not later: the live tests record at once (--record), and e2e replays the recordings of a whole Studio Forge run; a recording is made again with one command when the prompts change.
- **The agent.** Claude Code (claude -p), a real agent as people use it, with the radical-architecture server as in the benchmark (apps/bench) and with a simulated product owner answering its questions. The agent runs on the Claude Code login of whoever runs the tests (a subscription, no API key), while Studio and the judging model are billed to the API: Studio and MCP must be as faithful as possible to how people use them, Studio's integration going through the API.
- **What a run must pass.**
  - radical check of the model (the implementation left out) without errors, every stage done, none at its round limit, no tool errors;
  - for each test brief a list of what must be in the model (a requirement quoting "three days", a state machine of the reservation, a container for the e-mails), checked without a model (types, quotes, words);
  - the same brief through Studio and through the agent: the counts of elements of each type and the check's result compared, within set ranges;
  - a separate model scoring the model against the brief (e.g. 1-10) with its reasons.
- **Measuring apart.** The report counts the requirements from the description apart from the rest, and the packs; the judge gives two scores, faithfulness to the description and the fit of the packs; and a test without an LLM checks that for the bookshop's answers the rules give at most so many packs and elements.

## Concerns from the Hub

- **Fitting the model.** Of the security and operability groups Forge checks only the packs that fit the model (e.g. tenant isolation only with tenants), plus everything the description calls for; the rest are proposals, unchecked. Asking the AI which packs fit does not work.
- **One combined ADR** for the concerns left unchecked: one ADR "Concerns not needed" listing them with a short reason each, so that the check passes the same and the model has one element instead of dozens.
- **Scope questions per category.** The packs' own questions are too detailed to say whether a pack applies at all; the choice belongs one level up, at the level of categories, with simple questions that say algorithmically what to import. Each category in the Hub has a dedicated series of questions only to choose which of its concerns need considering at all (for SDLC and CI/CD, for example: is it software for home use or a system in a company), and the category itself, at the Hub's level, chooses which packs come in. Forge asks them only for the categories whose packs concern the model at all. These questions per category replace the global system profile of PR #403.
- **Narrow the rules.** "always" only where every system has to decide (authentication, secrets, backup, tests); the rest tied to the answers, e.g. API style and errors only with partners, the technology stack with several teams or a product.
- **Slim the packs from the answers.** A pack brings only what fits the category's scope answers, e.g. availability for "back within hours" one ADR and one or two fitness functions instead of four ADRs. The questions in the packs are split into levels: level 1 the category's questions, shared by its packs; level 2 the pack's own questions, each with a condition on level 1 and asked only when it makes sense. The elements depend only on the answers to the pack's questions, which already choose them: a question level 1 does not open is not asked and its elements do not come in, and the separate condition on the elements goes.
- **Answers rest on the description.** An AI answer other than the default counts only with a verbatim quote from the description (checked without an LLM), otherwise the default stays; except who uses the system and what it keeps about people, where a wrong default leaves out the protection those people need: there an answer that asks for more than the default stands without a quote, shown as a guess.
- **When Forge looks at the Hub.** The stages up to Mockups focus on the functional requirements and only look at the Hub when it matters for the implementation, that is, the C4 model. Concerns still shape the architecture: sometimes the C4 model depends on which concerns there are, and as the model grows a concern may be absorbed. So the Hub check runs before C4 and after C4: before C4 the categories' scope questions and the packs that change the architecture (who signs in, personal data), so that C4 can take them in; after C4 the packs that only containers and databases wake, deterministically, without asking the scope questions again. Beside the deterministic rules, an AI pass looks through the model and the Hub's index and proposes packs whose triggers have not fired yet.
- **A Hub check card** between stages, "From the Hub", shows the scope questions of the categories that just came up and the packs the rules checked; Skip takes the proposals, and one can uncheck; the same over MCP (forge_hub_check).

## Stages and the Review

- **Round limit.** The round limit per stage is 40 rounds, one batch, and when it is reached the user can regenerate or continue: Continue keeps generating this stage for another batch of rounds from where it stopped, with what it made; beside it are Generate again (from scratch) and going on to the next stage with what there is.
- **The Review has to go one by one**: it goes issue by issue through the check and tries to fix each gap. The AI fixes, a report at the end: each gap is a short AI call of its own that fixes it or says "not applicable, because …", with no questions on the way; at the end comes a list of fixed, not applicable (with the reason) and not done, and the whole Review can be taken back (Generate again).
- **Feedback.** In the Review, after each item the AI hears whether it is still there and what its change brought in, with up to 2 more tries. Every change, not only in the Review, should give the agent feedback on how it affects the model, not only the metamodel's errors: sometimes a finding is fine because later stages fill it (e.g. satisfies), but sometimes it is the agent's error.
- **Fitness.** The Fitness stage writes the sensor's name alone in measure.
- **The agent over MCP.** A stage's brief over MCP has to fit what the agent's client reads at once. forge_skip_stage refuses C4 and Review unless the agent passes the user's own words asking to finish without them, checked against what the user said; other stages can still be skipped for a small system.
