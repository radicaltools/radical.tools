# Radical

Claude reads and edits the architecture model of your project: C4 systems, containers and components, decisions (ADRs), requirements and the tests that check them. The model is a folder of Markdown files in your repository, so it is reviewed and versioned with the code. You can open the same folder in [Radical Studio](https://studio.radical.tools).

## What you need

Node.js 20.11 or newer. There is no account and no key.

## How it works

The plugin runs the [@radicaltools/mcp](https://www.npmjs.com/package/@radicaltools/mcp) server on your computer. It looks for the model in `.radical/model` of your project. With no model there, it writes nothing and waits: ask Claude to start one.

If your project already runs the Radical server from its own `.mcp.json`, use one of the two, so that Claude does not see every tool twice.

## Examples

- **Start a model.** "Start a Radical model of this project: a web app, an API and a PostgreSQL database." Claude makes the model, adds the elements and the relations between them, and arranges a view.
- **Record a decision.** "Record that we chose PostgreSQL over MongoDB for orders, and why." Claude writes an ADR with its context, alternatives and consequences, and links it to the parts it concerns.
- **Build what the model says.** "What changed in the model on this branch? Implement it." Claude lists the changed requirements and components with their old and new values, then writes the code.
- **Find the model in existing code.** "Run Radical Assay on this repository." Claude reads the code and proposes the model, each element with the evidence it rests on.
- **Turn an idea into a design.** "Run Radical Forge: a booking system for a small clinic." Claude works out requirements, a domain model, scenarios and a C4 model, one stage at a time.

## Privacy

The model stays on your computer. The server sends no telemetry and calls no AI model. npx downloads the server from the npm registry. Radical Assay fetches a document, or opens a running application, only at the addresses given to it. What Claude reads through the tools goes to Anthropic under your own terms with them.

## Support

[Report a problem](https://github.com/radicaltools/radical.tools/issues) or write to contact@radical.tools. MIT licence.
