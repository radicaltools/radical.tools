---
id: "a8911311-26c3-491f-8c32-55e940bb7c99"
type: "need"
label: "Better packs, one classification"
kind: "stakeholder-note"
source: "Product owner, Hub review 2026-10-22"
---

The Hub's concept packs need better quality and one consistent classification.

Problems with the first ten packs (2026-10-22): I need better quality concepts, and I do not like the lack of classification. What lowers the quality: too few questions and variants, no sources, fitness functions that cannot be run, contents too general, an inconsistent classification. A first idea of the groups was communication, data, API, authentication, tech stack, resiliency, maintainability, security and quality, but the list of groups is to be thought through.

Classification: one axis, the area of the architecture where the decision is made, in eight groups (Identity & access, Security, Data, Integration, Reliability, Operations, Maintainability, Technology), mapped to the ISO/IEC 25010 quality characteristics. A further group, Architecture, covers the architectural style (e.g. hexagonal, microservices, monolith and so on) and the communication style (request/response, message-based, async).

Quality: a minimum standard for every pack, and the catalogue refuses a pack below it:
- 3-5 questions with options that say when to pick them;
- measurable requirements;
- decisions that name technologies and criteria;
- fitness functions with a named tool and a snippet to copy;
- sources.

Further needs:
- Import: there is a problem when I import several concepts into Studio at once, only one wizard starts; each imported concept should get its wizard.
- A view per concept: I would like a dedicated view to be made in the model for the concept.
- The runtime stack is split into backend, frontend and infrastructure.
- The packs are built on sources, but the Hub does not list them, and it offers no Copy JSON or Download.
