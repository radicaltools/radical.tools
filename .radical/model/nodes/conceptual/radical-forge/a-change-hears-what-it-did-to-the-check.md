---
id: "af70ac6e-e392-420a-9f47-3987c72ccb25"
type: "scenario"
label: "A change hears what it did to the check"
given: "a Forge run at its Requirements stage, with a need"
then: "the add is told, in one line, the 2 findings this stage fills (the requirement's missing origin among them) and the 4 a later stage fills, its goals with them, and nothing to fix now; the link is told the findings it took away and the quote it still lacks, for this stage to fill; warnings a goal turns into errors are not told as brought in, nor a goal whose percent moved; in Studio what a round changed is told after the round's last result, and a round that only read is told nothing"
when: "the AI adds a requirement, then links it to the need"
---
