---
id: "85565274-ba9a-4907-bd77-8df441930b28"
type: "component"
label: "Sensor adapters"
technology: "Node.js"
---

apps/cli/src/sensors/: one module per tool behind one interface (name, what it reads, measure() returning measurements), listed in one registry, such as command (a command's exit code and duration), json (values picked from a JSON file by path), lighthouse, github-actions, sarif (the open and the suppressed findings of CodeQL, ESLint, Semgrep and other analysers that write SARIF 2.1.0, one of these counts also under a name the caller gives), and npm-audit (the known vulnerabilities npm audit reports, apart for production and development, and those accepted until a date). Adapters for other tools (k6, a metrics query, …) are contributed by pull request to the radicaltools monorepo, each with a fixture of its tool's real output; the contract test runs every registered adapter on its fixture.
