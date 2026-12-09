---
id: "62fa73a6-2d7a-4671-813f-70dc8f45eff5"
type: "need"
label: "Studio's Forge as over MCP"
kind: "stakeholder-note"
source: "Tomasz, chat 2026-11-28 (translated from Polish)"
---

Radical Forge has to work the same whether a person runs it from Studio directly or an agent runs it over MCP, and a run from Studio has to be stable and give a result of good quality on any model.

What stood in the way:
- On a large model a Studio run failed with the raw error "Error: Anthropic HTTP 400: prompt is too long: 415262 tokens > 200000 maximum" (another run: 653450 tokens). The runner sent a full snapshot of the model on every round and never dropped the old ones, so a stage of many rounds outgrew the context window, while MCP sends one capped snapshot.
- Beyond the snapshot, the two paths differed in the model's language, in skipping the questions of the concern packs (Studio brought in every proposed pack with its default answers, MCP without the user's packs none), in skipping a stage, in refinement proposals and in the end of a stage (over MCP the agent fixes what get_issues reports with no round limit; Studio had no round of fixes and cut a stage off after 20 rounds, still offering Continue with a small warning).
- Closing the Forge panel in Studio interrupted the run.
- In Studio, Forge's output was often plain text rather than a clear UI; the Hub questions came as one long list; every Hub concern was added automatically; confirming the answers needed a second click; the wireframes of the mockups were easy to miss; the panel took the middle of the screen; what the AI wrote while Studio was in Viewer was lost; a page reload lost the run's state; and the quotes of the requirements showed nowhere.
- After a run the model (not the implementation) has to pass radical check by the project's check.json, with Forge fixing the findings rather than only listing them, and without flooding a small model with Hub packs: a first live run on a five-sentence brief brought in 44 Hub packs, grew the model from 43 to 1126 elements and left 336 findings.

Q: Should the runner send one snapshot of the model per run, bounded as over MCP, show a clear message instead of the raw error, and get a test on a large model?
A: "yes, do the fix"

Q: Should only this fix go in now, and the other differences from MCP (the model's language, skipping the concern packs' questions, skipping a stage, refinement proposals, the end of a stage) in a second pull request?
A: "everything in the same PR"

Q: In the Requirements stage, what should skipping the questions of the concern packs bring into the model?
A: "No pack": skipping the questions brings nothing into the model, on both paths.

Q: How should the end of a Forge stage in Studio be aligned with MCP, where the agent fixes what get_issues reports with no round limit?
A: "A round of fixes and a clear stop": after the stage, if it brought in validation errors, the AI gets one round to fix them (like get_issues over MCP). A stage stopped after 20 rounds is marked in the step bar as unfinished, with Regenerate and Continue to choose from.

Then: "closing the Forge window in Studio interrupts the process".

Q: How should closing the Radical Forge panel in Studio work so that the run is not interrupted, as over MCP?
A: "Hides, the run goes on": ✕ or Escape hides the panel, also while a stage is generated; the stage goes on in the background. The Forge button pulses: blue while it works, amber while it waits for your answer (questions, a proposal). Opening it again comes back where it was. A new run: a "New run" button in the panel, or after finishing (Finish → Done).

Then: "the questions from the hub are one long list ... they should be asked per pack"

Then: "now redesign what Forge in Studio shows ... it is often plain text ... and it should be a nice UI". A mock-up of five states was shown: the questions one pack at a time, generating, a stage's result, a proposed refinement as a diff, and the end of the run.
Q: Is the direction of the five-state mock-up right, and is the testing of the local version finished?
A: "yes, I finished, and the direction is good"

Then: "why are all the concerns from the hub added automatically?"
Q: Which Hub concern packs should start checked in the Requirements and Review stages, given that all of them do today and clicking through brings in dozens of elements?
A: "Only from the description": checked only the packs the AI read in the description (with a quote). The baseline packs (CI/CD, tests, release, quality gate, UX) and the open concerns in Review are proposed but unchecked: they come in only on a deliberate click.

Then: "confirm answers does not go on at once ... I have to click once more"

Then: "it seems the wireframes are not being created in the mockups".
Q: How should Forge draw the wireframes of the mockups, given that each is an AI call of its own (up to about 6,000 tokens) and Studio draws them only after an easy-to-miss click on Generate N wireframes?
A: "Ask, but in sight": no drawing by itself; after the stage a clear question at the top of the result, "Draw the wireframes of N screens?" (Yes/No), instead of the card at the bottom; over MCP unchanged (the agent asks).

Then: "make the popup a little bigger ... and work on the UI"

Then: "now Forge takes a lot of room in the middle, I want a button that moves Forge to the right and makes everything else narrower", "to the right, as a column on the right", and, seeing it float: "but I don't want it to cover!!!"

Then: "what happens if I switch to viewer mode during forge?" and "ok ... so once forge has started, what happens when I later go to viewer mode?"
Q: How should Forge and Viewer go together, given that what the AI writes during a stage while Studio is in Viewer is lost on the way back to Designer (Viewer keeps no edit)?
A: "A stage always in Designer": Generate, Confirm and Regenerate switch to Designer (as Start does today). While a stage generates, a click on Viewer is refused with a notice, "Radical Forge is writing the model: Viewer after the stage ends". Between stages Viewer works as usual.

Then, on the plan to run Forge in Viewer: "differently .. starting forge switches studio to viewer mode at once ... because we don't want the user to change anything" and "and only at the end of forge it comes back"; told that Viewer keeps no edit, so what Forge wrote there would be lost: "ok ... then block starting the viewer altogether while forge runs ... grey out the button", and, trying it between two stages: "I can still switch to viewer with forge".

Then: "does forge save its state in the model? after a page refresh everything is gone"
Q: Should the state of a Forge run in Studio (its stage, answers, packs, summaries and what each stage added), lost today on a page reload, be kept, and where?
A: "In the browser, per model": kept in the browser's (or the app's) storage, keyed by the model; after a reload Forge comes back on the same stage. A stage cut off while it was generated is marked as cut off, with Regenerate. Nothing goes into the model's files or into git.

Then: "I don't see the quoting of the requirements ..."
Q: Which of these should Studio's Forge do about the quotes of the requirements: 1. the stage's task asks for the quote (Studio and MCP); 2. Studio writes the questions and answers into the need word for word; 3. the round of fixes gets what the check of the words finds (as review_requirements); 4. the quote shows in the stage's result and on the element's card?
A: "All: 1–4": the stage's task asks for the quote (Studio and MCP), Studio writes the questions and answers into the need word for word, the round of fixes gets what the check of the words finds (as review_requirements), and the quote shows in the stage's result and on the element's card.

Then: "does Forge in Studio know anything about the check and the state of the model?" Then: "take care of the check later, I mean that after Forge the model should be clean, that is, everything should pass, of course I mean the model and not the implementation". Then: "and does Forge already know about check?" Then: "it should go by the check.json in the project".

Then: "I did not mean that you only run a check and point out the errors, I meant that you fix them".

Then: "test it in the browser", "use Anthropic". A live run (claude-haiku-4-5, a five-sentence brief, no check.json, so the strict gate) settled every open concern of the strict gate: it brought in 44 Hub packs, the model grew from 43 to 1126 elements, and the check found 336 findings, most of them fitness functions of the packs without metrics.

Q: What should Forge do with concern-unaddressed findings, now that settling every open Hub concern of the strict gate imported 44 Hub packs and grew a 43-element model to 1126 elements?
A: "Only from the description": the AI settles only the concerns the description calls for (as in the Requirements stage). The others don't fail the run: the card lists them as "to decide" with Settle → for the person.

Then: "I would like Forge to ask the user and try to address these concerns".

Q: In the Review stage Forge lists the open concerns (e.g. accessibility for the web app, API error format, backups of the database), one pack's questions a page: which should start checked, to be addressed?
A: "All checked". (superseded by "Checked by group" below)

Q: With every open concern checked in Review, what should 'Skip questions' do there (no answers given)?
A: "Address all, defaults": skipping takes every open concern with the AI's answers from the description, and the pack's defaults where it says nothing. Over MCP the agent does the same when the user skips.

Q: What should happen to a concern unchecked in Review (this system does not need it), as radical check in CI fails on an open concern under the strict gate?
A: "Record it as not needed": Forge writes a short accepted ADR marked with the concern saying it does not apply here and why, so the check passes and the decision is visible in the model.

Q: Should the Review's concern list keep 'all checked', as addressing every open concern brought 44 Hub packs into a five-sentence click & collect model (43 → 1126 elements) in the first live run?
A: "Checked by group": checked to start are the concerns of the security and operability packs and those the description calls for; the others start unchecked. Every unchecked one still gets a "not needed" ADR, so the check passes either way. (The answer "Yes, all checked" given first was changed: "the previous one changes -- checked by group!!!")
