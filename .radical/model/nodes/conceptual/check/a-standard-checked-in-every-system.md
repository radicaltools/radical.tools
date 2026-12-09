---
id: "42754995-245e-410b-b2fd-026f20830371"
type: "need"
label: "A standard checked in every system"
kind: "stakeholder-note"
source: "Product owner, 2026-11-02"
---

A standard that an ADR sets must be checked in every system it constrains, from the model alone. For example, the fitness function "APIs described in OpenAPI" implements an ADR, and the ADR constrains Payments API. That should be enough for the metrics engine to check whether the API has its Swagger.

- There are no foreign fitness functions: a constraint in the model is already the team's own. A fitness function takes the data it checks, in this case the container, as its context.
- Mapping the model onto the real system is outside the model. The sensor gets the ADR and Payments API as context; it is configured per SDLC and holds the logic of what it means that Payments API has its Swagger.
- The sensors are named in a file in the repository outside the model.
- The context goes to the sensor as one parameter --context with the whole structure as JSON.
- The result is the exit code, and optionally the sensor's own measurements.
- Only the elements a decision constrains directly are measured.
