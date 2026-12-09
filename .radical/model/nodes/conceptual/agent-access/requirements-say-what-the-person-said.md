---
id: "a6fb0b37-f3ed-4e0c-84a5-1e2b313bed12"
type: "need"
label: "Requirements say what the person said"
kind: "stakeholder-note"
source: "Product owner, 2026-11-12"
---

What is missing is a check that the requirement agrees with the need it was written from.

**The problem, as the Radical benchmark showed it.** The client told the agent that a product never received at a cost shows no average and its stock is worth 0, and that an order on an account carries the account's e-mail address. Yet its requirement said the stock value is null, its ADR said the order's e-mail is null, and the code followed them. The needs held only the request that started each step: the answers were summarised, or not written down at all.

**What is needed.**

- The agent checks itself, through the MCP server, before it writes the code.
- It would help if the need were linked to the requirement by a relation that says which part of the need the requirement realises: fetching the relation with its nodes would make the assessment easier.
- As much as possible is checked deterministically, without a language model ("I also want to extend the deterministic check, e.g. checking the words in the relation"):
  - a quote that is not in the need is an error;
  - check also names each answer of a person in a need that no requirement quotes: every paragraph and list item of an answer is quoted by a requirement or the answer is marked (a warning);
  - both value rules, a value the quote says and the requirement does not, and a value the requirement says that no quote says unless its rationale names it;
  - the sense of a value (the side of a limit, the unit, the order of a list, the rounding);
  - a scenario's values in its tests' files;
  - the person's examples in a scenario;
  - the person's words are only added to: an answer the need held at the base is still there word for word (an error), and one a later answer replaces is marked (superseded) and quoted by no requirement.
- The agent learns of these findings as it writes: the findings in the MCP server's answer to a write.

**Holes to fix first.** A review of the first solution found holes in how the words were read: a quote of "at most 10" matched inside "at most 100", a quote of a single character, Markdown and answers on their question's line misread, a quote on a relation to another requirement counted as the person's words, values in other forms such as "20 percent" or "15 minutes" reported as different. It also found the value rules slow on large models (48 s for 5,000 requirements).

**Measured on the benchmark.** 36 of 94 scenarios with values named one their bound test did not use, 16 of them one the whole test file did not hold; of the client's 13 worked examples, 5 reached one scenario whole.
