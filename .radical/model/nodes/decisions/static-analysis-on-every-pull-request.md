---
id: "5de690f1-26e7-499f-851e-8bf028c8b56c"
type: "adr"
label: "Static analysis on every pull request"
alternatives: |
  1. GitHub's default CodeQL setup: no code to keep, but its alerts are judged in GitHub's settings, outside the model, and on a pull request it shows only findings in the changed lines, so it cannot be measured as a whole nor run locally.
  2. The github/codeql-action to analyse: the same analysis, but a developer cannot run it with npm run verify.
  3. SonarQube Cloud: one more service and account, and its gate is kept there.
  4. Semgrep: quicker, but its open-source engine follows data within one file only. The sensor reads its results too, if it is added later.
  5. Every finding fixed at once, with no record: hundreds of changes in working code for little.
  6. One total as the limit: a new finding hides behind a fixed one elsewhere.
concern: "code-quality-gate"
consequences: "An obvious defect or vulnerability is found before review, with the rule that explains it. A false alarm costs a comment with its reason. The record of old lint findings is a file of its own that shows the debt and shrinks; two branches that both lower it can conflict. The complexity limit counts functions over it, so one already over it can still grow. CodeQL is a download of several hundred megabytes and runs for some minutes; its licence allows it for open-source code, as this repository is. Updating CodeQL or a rule set can bring new findings, so it is a change of its own. Vulnerable dependencies, dead code and duplication are not covered here. The concern Secure coding stays open: this decides the scan and what happens to its findings, not the standard the code is held to nor dynamic testing."
context: "Until now a pull request was type-checked and tested, and nothing else read the code: no linter and no security analysis. The first run over the repository found real defects among many findings that are none: an address that could pass an option to git, regular expressions that take quadratic time on crafted input, CI jobs whose token could do more than they need. The code is TypeScript in one repository, written by one person and coding agents, so review alone does not catch the obvious. Most of it runs on the user's machine (the CLI, the MCP server, the Desktop app) over repositories and models that other people wrote: a cloned repository is untrusted input. The pull-request pipeline has fifteen minutes."
date: "2026-12-18"
decision: |
  Two analysers read the code of every pull request, and the model judges what they find.
  
  CodeQL (a pinned version of its CLI, the security-and-quality queries for JavaScript/TypeScript and for GitHub Actions) reads what is shipped and the workflows; tests, fixtures and the benchmark's systems under test are left out (.github/codeql/codeql-config.yml). No security finding and no quality finding may stay open: each is fixed, or accepted in the code on the line above it with `// codeql[<rule>] <reason>`. A reason is required.
  
  ESLint (eslint.config.mjs: the recommended rules of ESLint and typescript-eslint, the rules of React's hooks, a limit on cyclomatic complexity) reads all the code. What it found when it came is recorded by file and rule in eslint-suppressions.json; a file may not gain a finding, and one that loses a finding lowers the record. A rule disabled by a comment needs its reason there too. So types are tightened file by file (no new `any`), and a function over the complexity limit is not added.
  
  Both write SARIF. The built-in sensor sarif (radical sense sarif) measures it, the fitness functions hold the limits, and radical check fails the pull request. The analysis is a job of its own beside the tests, run by the scripts npm run verify also runs, so a developer gets the same result. GitHub's Security tab gets the CodeQL findings too, of each pull request and every night of main, to read; it decides nothing.
  
  Duplicated code is not gated (about 1% when measured), and there is no formatter.
status: "accepted"
---
