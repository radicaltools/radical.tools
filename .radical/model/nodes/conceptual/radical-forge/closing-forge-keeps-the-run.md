---
id: "25b5cb0e-1c34-4302-b6a9-4d42071563ba"
type: "requirement"
label: "Closing Forge keeps the run"
action: "Studio shall hide the panel and let the run go on, show on the Forge button whether the run is working or waiting for the user, open the panel again where the run is, and start a new run only on New run or with Done after a finished run"
ears_type: "event-driven"
rationale: "Over MCP the run lives in the server whatever Studio shows; in Studio closing the panel lost the run, and a stage being generated could not be left."
trigger: "the user closes Studio's Radical Forge panel with ✕ or Esc, or opens another run panel over it, during a run, a stage being generated included"
---
