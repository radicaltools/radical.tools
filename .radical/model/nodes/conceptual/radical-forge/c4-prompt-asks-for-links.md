---
id: "3b687007-8a77-4b45-b1dc-5ec3e26945f6"
type: "scenario"
label: "C4 prompt asks for links"
given: "a Forge run described as a web shop"
then: "it tells the model to link each element to the requirements it satisfies with `satisfies`, each fitness function to the elements it constrains with `constrains`, and each mockup to the front-end that renders it with `presented-by`; no stage before C4 is told so"
when: "the prompt of the C4 model stage is built"
---
