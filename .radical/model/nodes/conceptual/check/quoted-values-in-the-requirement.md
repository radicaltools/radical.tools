---
id: "f2ed2d8c-91aa-45fb-b28f-d7ba358f150e"
type: "requirement"
label: "Quoted values in the requirement"
action: "it shall report a warning on that relation naming the values"
ears_type: "event-driven"
rationale: "A value the person said and the requirement dropped or changed is the commonest way a detail gets lost; values can be compared without judging meaning. On the benchmark's model (cost of goods, five requirements with their quotes) the rules found the lost value 0, one decision of the agent's own (400) and four answers no requirement quotes; none and one are left out as pronouns. A minus written as an en dash was read as no sign (F-0151), and the minus of a discount or a subtraction as the value's sign (F-0155, round 211–220; the maintainer's decision: a discount '-10%' and 'minus X' as a subtraction carry no sign). The examples twenty-five, 30s, -18, 12.30 €, 1230 cents and 120 months, and the kinds null, true and false, are the model's decision."
trigger: "radical check or the Inspector checks a requirement whose derives relation quotes words that hold a hard value (a number in digits, in words such as twenty-five or with a unit such as 30s, a percentage, a date or a time of day, null, true or false, an identifier in backticks or quotation marks; a number keeps its sign: -18, −18, –18 (any minus or dash) and minus 18 are -18, while a minus before a percentage (a discount, -10%) and minus after a value or a noun (a subtraction, the total minus 5 €) are no sign of the value, which stays for temperatures, balances and the like) its sentence does not hold in that form or another (20 percent as 20%, 15 minutes as 900 seconds, 12.30 € as 1230 cents, 10 years as 120 months)"
---
