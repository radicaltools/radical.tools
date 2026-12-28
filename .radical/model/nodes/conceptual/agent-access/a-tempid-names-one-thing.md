---
id: "0c9d6dd8-0602-4ed9-bcd8-4249f170faa7"
type: "requirement"
label: "A tempId names one thing"
action: "add nothing and answer with an error that names what the tempId leads to, by its type, name and id"
ears_type: "unwanted-behaviour"
rationale: "A second add with the same tempId took the name over: relations written later went to the new element, and the first stayed without any. The call is refused rather than read as the element already there, since that would hide the script's mistake and drop the fields of the second call. A tempId whose element was deleted is free again. Evidence: packages/common/src/ai/tools/types.ts (tempIdTaken), add_node, create_view and create_sequence in packages/common/src/ai/tools."
unwanted_condition: "an AI run or an agent adds an element, a view or a sequence with a tempId that already leads to an element, a view or a sequence of the model, whether as a tempId used before or as a real id"
---
