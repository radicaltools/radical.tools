---
id: "1955724a-602e-46da-8a76-fbecc3f986de"
type: "scenario"
label: "Metrics lines checked together"
given: "a fitness function of the Radical metamodel with a description field and two conditions in metrics, one per line, `checkout.p95 <= 300 ms` and `search.p95 <= 200 ms`, measured at 250 ms and 400 ms"
then: "the two lines are two conditions, the first passed and the second failed; the fitness function is failed when all must hold and passed with `any`; and with `7d` the old measurements make it stale"
when: "the model is checked against the measurements, with no combine, with combine `any`, and with max_age `7d` on measurements 10 days old"
---
