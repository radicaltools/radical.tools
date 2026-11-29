---
id: "62fa73a6-2d7a-4671-813f-70dc8f45eff5"
type: "need"
label: "Studio's Forge as over MCP"
kind: "stakeholder-note"
source: "Tomasz, chat 2026-11-28 (translated from Polish)"
---

"Does Radical Forge work the same from Studio directly and over MCP? Can you test it?" Then: "Is Forge from Studio stable, and does it give a result of good quality despite the differences?" Then a screenshot of a Studio Forge run on a large model: "Error: Anthropic HTTP 400: prompt is too long: 415262 tokens > 200000 maximum", and later another: "prompt is too long: 653450 tokens > 200000 maximum".

Q: The runner sends a full snapshot of the model on every round and never drops the old ones, so a stage of many rounds on a large model outgrows the window; MCP sends one snapshot, capped. Fix it: one snapshot per run, bounded like MCP; a clear message instead of the raw error; a test on a large model?
A: "yes, do the fix"

Q: They asked: "Will Forge inside then work like Radical Forge over MCP?" The answer: the model is sent the same way; still different are the model's language, skipping the questions of the concern packs, skipping a stage, refinement proposals, and the end of a stage. Proposed: this fix alone, the rest in a second pull request.
A: "everything in the same PR"

Q: Concern packs in the Requirements stage: what should skipping the questions mean? Today Studio brings in every proposed pack with its default answers, and MCP without the user's packs brings in none.
A: "No pack": skipping the questions brings nothing into the model, on both paths.

Q: The end of a Forge stage in Studio. Over MCP the agent calls get_issues and fixes what the stage broke, and there is no round limit. Studio has no round of fixes, and after 20 rounds it cuts the stage off and still offers Continue with a small warning. How to align them?
A: "A round of fixes and a clear stop": after the stage, if it brought in validation errors, the AI gets one round to fix them (like get_issues over MCP). A stage stopped after 20 rounds is marked in the step bar as unfinished, with Regenerate and Continue to choose from.

Then: "closing the Forge window in Studio interrupts the process".

Q: Closing the Radical Forge panel in Studio: how should it work so that the run is not interrupted (as over MCP, where the run lives on whatever Studio shows)?
A: "Hides, the run goes on": ✕ or Escape hides the panel, also while a stage is generated; the stage goes on in the background. The Forge button pulses: blue while it works, amber while it waits for your answer (questions, a proposal). Opening it again comes back where it was. A new run: a "New run" button in the panel, or after finishing (Finish → Done).

Then: "the questions from the hub are one long list ... they should be asked per pack"

Then: "now redesign what Forge in Studio shows ... it is often plain text ... and it should be a nice UI". A mock-up of five states was shown: the questions one pack at a time, generating, a stage's result, a proposed refinement as a diff, and the end of the run.
Q: Does the direction suit you, or should anything change? And have you finished testing the local version?
A: "yes, I finished, and the direction is good"

Then: "why are all the concerns from the hub added automatically?"
Q: Which Hub concern packs should start checked in Forge (the Requirements and the Review stage)? Today all of them are: the baseline packs, those the AI picks from the description and every open concern in Review, so clicking through brings in dozens of elements.
A: "Only from the description": checked only the packs the AI read in the description (with a quote). The baseline packs (CI/CD, tests, release, quality gate, UX) and the open concerns in Review are proposed but unchecked: they come in only on a deliberate click.

Then: "confirm answers does not go on at once ... I have to click once more"

Then: "it seems the wireframes are not being created in the mockups".
Q: Wireframes of the mockups in Forge: in Studio today they are drawn only after a click on Generate N wireframes under the Mockups stage's result (easy to miss), and over MCP the agent only offers them. Each wireframe is an AI call of its own (up to about 6,000 tokens). How should it be?
A: "Ask, but in sight": no drawing by itself; after the stage a clear question at the top of the result, "Draw the wireframes of N screens?" (Yes/No), instead of the card at the bottom; over MCP unchanged (the agent asks).

Then: "make the popup a little bigger ... and work on the UI"

Then: "now Forge takes a lot of room in the middle, I want a button that moves Forge to the right and makes everything else narrower", "to the right, as a column on the right", and, seeing it float: "but I don't want it to cover!!!"

Then: "what happens if I switch to viewer mode during forge?" and "ok ... so once forge has started, what happens when I later go to viewer mode?"
Q: Forge and Viewer: today what the AI writes during a stage while you are in Viewer is lost when you come back to Designer (Viewer keeps no edit). How should it be?
A: "A stage always in Designer": Generate, Confirm and Regenerate switch to Designer (as Start does today). While a stage generates, a click on Viewer is refused with a notice, "Radical Forge is writing the model: Viewer after the stage ends". Between stages Viewer works as usual.

Then, on the plan to run Forge in Viewer: "differently .. starting forge switches studio to viewer mode at once ... because we don't want the user to change anything" and "and only at the end of forge it comes back"; told that Viewer keeps no edit, so what Forge wrote there would be lost: "ok ... then block starting the viewer altogether while forge runs ... grey out the button", and, trying it between two stages: "I can still switch to viewer with forge".

Then: "does forge save its state in the model? after a page refresh everything is gone"
Q: The state of a Forge run in Studio (the stage it is on, the answers, the packs, the summaries, what each stage added) is lost on a reload of the page (the model's elements stay). Should it be kept, and where?
A: "In the browser, per model": kept in the browser's (or the app's) storage, keyed by the model; after a reload Forge comes back on the same stage. A stage cut off while it was generated is marked as cut off, with Regenerate. Nothing goes into the model's files or into git.

Then: "I don't see the quoting of the requirements ..."
Q: Quotes of the requirements in Studio's Forge: today the AI hardly sets them (the stage's task does not ask for them), the answers to the questions do not reach the need, there is nothing like review_requirements, and Studio shows the quotes nowhere. What to do? 1. the stage's task asks for the quote (Studio and MCP); 2. Studio writes the questions and answers into the need word for word; 3. the round of fixes gets what the check of the words finds (as review_requirements); 4. the quote shows in the stage's result and on the element's card.
A: "All: 1–4": the stage's task asks for the quote (Studio and MCP), Studio writes the questions and answers into the need word for word, the round of fixes gets what the check of the words finds (as review_requirements), and the quote shows in the stage's result and on the element's card.

Then: "does Forge in Studio know anything about the check and the state of the model?" Then: "take care of the check later, I mean that after Forge the model should be clean, that is, everything should pass, of course I mean the model and not the implementation". Then: "and does Forge already know about check?" Then: "it should go by the check.json in the project".

Then: "I did not mean that you only run a check and point out the errors, I meant that you fix them".

Then: "test it in the browser", "use Anthropic". A live run (claude-haiku-4-5, a five-sentence brief, no check.json, so the strict gate) settled every open concern of the strict gate: it brought in 44 Hub packs, the model grew from 43 to 1126 elements, and the check found 336 findings, most of them fitness functions of the packs without metrics.

Q: Forge's check rounds settled every open Hub concern of the strict gate, which imported 44 Hub packs and grew a 43-element model to 1126 elements. What should Forge do with concern-unaddressed findings?
A: "Only from the description": the AI settles only the concerns the description calls for (as in the Requirements stage). The others don't fail the run: the card lists them as "to decide" with Settle → for the person.

Then: "I would like Forge to ask the user and try to address these concerns".

Q: In the Review stage Forge lists the open concerns (e.g. accessibility for the web app, API error format, backups of the database), one pack's questions a page. Which should start checked, to be addressed?
A: "All checked". (superseded by "Checked by group" below)

Q: With every open concern checked in Review: what should 'Skip questions' do there (no answers given)?
A: "Address all, defaults": skipping takes every open concern with the AI's answers from the description, and the pack's defaults where it says nothing. Over MCP the agent does the same when the user skips.

Q: A concern you uncheck in Review (this system does not need it): what should happen to it, as radical check in CI fails on an open concern under the strict gate?
A: "Record it as not needed": Forge writes a short accepted ADR marked with the concern saying it does not apply here and why, so the check passes and the decision is visible in the model.

Q: Addressing every open concern brought 44 Hub packs into a five-sentence click & collect model (43 → 1126 elements) in the first live run. Keep 'all checked' for the Review's concern list?
A: "Checked by group": checked to start are the concerns of the security and operability packs and those the description calls for; the others start unchecked. Every unchecked one still gets a "not needed" ADR, so the check passes either way. (The answer "Yes, all checked" given first was changed: "the previous one changes -- checked by group!!!")
