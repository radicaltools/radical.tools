---
id: "0f1a2f10-7791-499b-a735-b0b27f4a08e4"
type: "requirement"
label: "Unquoted answers reported"
action: "it shall report a warning on the need naming the start of the answer, or of each such paragraph and list item when others are quoted"
ears_type: "event-driven"
rationale: "An answer that no requirement quotes is something the person settled that may never reach the code; one quote of a nine-sentence answer left the rest unchecked (in the benchmark, 17 parts of three answers quoted in part). The limit of four words is the model's decision."
trigger: "radical check or the Inspector checks a need whose text holds an answer of a person (from a line that starts with A:, A1: or Answer:, after a list or quotation marker or in bold, or after the question on a line that starts with Q:) not marked (no requirement) or (superseded), a paragraph or list item of which (a lead-in that ends with a colon, or a line of fewer than four words, aside) no quoted fragment of a requirement's derives relation to the need falls in"
---
