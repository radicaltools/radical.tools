---
id: "9cbbd5e9-c7e0-41b6-b4f8-40aebee38f2c"
type: "need"
label: "Sensors run with care"
kind: "stakeholder-note"
source: "A user of Radical, 2026-12-16"
---

A user who runs sensors of their own on servers, every night and after a deployment, asks for a run that cannot surprise:

- **Seen before it runs.** It has to be visible beforehand what `radical sense run` will run: each command, where it is written, how many times and for which elements, without running anything.
- **No secrets in the log.** What a sensor's command prints can hold secrets, and it lands in the terminal, the CI log and an agent's transcript. Only the measurements are shown by default, and the raw output goes to a file when it is asked for.
- **A metric no sensor gives.** A condition that names a metric its sensor does not measure has to be reported when the sensor runs; a wrong name was found by chance.
- **One review is one review.** Recording one review must not make the check judge every other condition: 254 conditions nothing had measured became errors after one `radical sense review`.
- **What a run leaves out.** It has to be said that `radical sense run` runs only triggered fitness functions, not continual or temporal ones.
