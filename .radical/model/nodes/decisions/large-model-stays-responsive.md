---
id: "4c17ae3e-db1b-4f42-9a57-d7a0b81733d9"
type: "fitness-fn"
label: "Large model stays responsive"
cadence: "triggered"
characteristic: "performance-efficiency"
combine: "all"
invocation: "automated"
max_age: "3d"
measure: "studio-scale"
metrics: |
  studio.open_ms{model=radical-20k} <= 11000 ms scaled
  studio.open_cached_ms{model=radical-20k} <= 7000 ms scaled
  studio.view_switch_ms{model=radical-20k} <= 2000 ms scaled
  studio.search_key_ms{model=radical-20k} <= 600 ms scaled
  studio.card_key_ms{model=radical-20k} <= 1000 ms scaled
  studio.open_ms{model=radical-20k} <= baseline + 20%
  studio.open_cached_ms{model=radical-20k} <= baseline + 20%
  studio.view_switch_ms{model=radical-20k} <= baseline + 25%
  studio.search_key_ms{model=radical-20k} <= baseline + 25%
  studio.card_key_ms{model=radical-20k} <= baseline + 25%
scope: "holistic"
trigger: "nightly"
---

Measured every night: the nightly workflow runs radical sense run --trigger nightly, whose playwright sensor runs apps/e2e/tests/studio/scale.spec.ts as the measure says. The spec drives Studio's web build on radical.tools' own model repeated until it has about 20,000 elements (SCALE_ELEMENTS; its views place the copies as they place the originals) and writes what it measured as a radical-metrics/1 file into RADICAL_METRICS_DIR; the sensor adds the label model=radical-20k. open_ms: from Open folder until the views are listed, the canvas shows the view's elements and the main thread is quiet; open_cached_ms: the same, opened again from the folder's cache, until the canvas shows as many elements as after the first open (a cached open lists the views before it has read the model, and until 2026-10-30 its measurement could end there: the nights before measured 531 and 1538 ms, against about 8200 ms for the whole open); view_switch_ms: the slowest of nine views of every kind to open; search_key_ms and card_key_ms: the longest a letter typed in Quick Search, and in the card of an element beside a table of 16,000 rows, took to show (Event Timing, as INP measures it). A condition that fails, or that the night measured nothing for, becomes a finding in .radical/crucible/findings/ (tools/nightly-findings.ts). The limits are about twice what a developer's machine measures, to be tightened once the nights show what CI measures.

The fixed limits are scaled to the machine (ADR Limits scaled to the machine): they were set on the product owner's Mac, whose time of radical sense machine's built-in work is the reference in .radical/radical.json, and the nightly workflow measures machine.speed before and after the timings. Measured 2026-11-25 to 2026-12-04, the same code opened in 15 s to 29 s on GitHub's runners.

Until 2026-12-19 the model was repeated 14 times whatever its size (model=radical-x14), and the benchmark grew with it to 35,600 elements.
