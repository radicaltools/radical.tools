---
id: "ce1c1bf5-2c91-499b-959a-f076b770544d"
type: "adr"
label: "What a sensor prints is not shown"
alternatives: |
  1. Output shown unless the sensor is marked sensitive: the one who does not know that a command prints secrets does not mark it.
  2. Secrets masked by pattern: a pattern finds the tokens it knows, not a password in a configuration file.
  3. Policy fields in sensors.json (remote effects, confirmation, once only, time limit): a decision of its own, not needed to see a run beforehand and keep its output back.
  4. The last lines of the output shown on a failure: they can hold the secret just as well.
consequences: |
  - A secret a command prints does not reach a log by default. What the command writes itself, to files or over the network, is not held back: a sensor still has the rights of its user, and sensors.json is reviewed as CI configuration is.
  - A CI log no longer says why a command failed. A job that needs it gives --log and keeps the file, where it is as readable as the job's artifacts are.
  - This repository's gate and nightly job keep the logs of their sensors.
context: "radical sense run runs the commands a repository maps its sensors to, with the rights of whoever runs it, once for each element the fitness function's ADR constrains. All that a command printed went to the terminal, and so into the CI log and into the transcript of an agent that started the run. A sensor that compares servers with their configuration prints the difference, passwords included. Nothing showed beforehand what would run."
date: "2026-12-18"
decision: "radical sense shows the measurements and never what the command it ran printed. It says when the command exited with an error and how to keep its output: --log names a file (for one adapter) or a directory (for sense run, one file a run), written only when asked for. radical sense run --dry-run shows what a trigger would run, each command whole, the file it comes from, the elements it runs for and their context, and runs nothing. This holds for the sensors of the repository and for the built-in adapters that run a command (command, playwright, machine), whether run by sense run or by hand."
status: "accepted"
---
