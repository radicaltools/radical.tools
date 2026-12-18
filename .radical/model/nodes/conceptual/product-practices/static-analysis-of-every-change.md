---
id: "983b1f96-36a2-4d2a-885c-bd91e4291591"
type: "need"
label: "Static analysis of every change"
kind: "stakeholder-note"
source: "Product owner, 2026-12-18"
---

Add CodeQL: fitness functions and sensors of static analysis.

- CodeQL and ESLint analyse the code of every pull request.
- The security findings the code has now are fixed, or accepted one by one with the reason beside the code, so that none stays open.
- What else the analysis finds now is held at today's number, which may only go down.
- One built-in sensor reads the results of any analyser that writes SARIF (CodeQL, ESLint, Semgrep); the limits are the model's.
- The analysis runs beside the tests, so that a pull request does not wait longer for its checks.
