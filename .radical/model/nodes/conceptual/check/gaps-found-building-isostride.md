---
id: "9ed63781-cf41-4f95-8654-329c75f5e763"
type: "need"
label: "Gaps found building IsoStride"
kind: "stakeholder-note"
source: "Product owner, 2026-11-24"
---

Building IsoStride, a new application, with the radical tools showed gaps that Radical should close:

- **UX practices in the Hub.** The Hub lacks a pack about good UX practices. A common problem is, for example, the same link in 5 places on a page; a separate concern in the Hub would help, and it should refer to some standard. It should also cover the look in mobile mode and verifying web vitals in sensors.
- **CI/CD practices in the Hub.** I had to create the CI/CD myself; a first, entirely local version is fine, but is there a pack in the Hub that speaks about good CI/CD practices, with sensors and so on that make you measure them? Good CI/CD practices include versioning, showing the version in the application, and the like.
- **A stricter check.json.** By default check.json is not very restrictive. It should be more so, especially in new solutions written with the help of the radical tools.
- **Metrics normalised to the machine.** In IsoStride I had to normalise the metrics to the machine that measured them: a script timed a fixed piece of work, and the limits were recalculated from it. I want this built into Radical.

**UX packs.** A new "UX & Accessibility" group holds 3 packs, moved from Frontend: Usability (navigation, links, forms, errors) · Accessibility (takes axe and the keyboard, WCAG 2.2 AA) · Mobile & perceived performance (takes Web Vitals lab and field separately for mobile and desktop, Reflow 320 px, touch targets, screenshots on phones). Frontend stack keeps the framework, rendering, browsers and the JS budget.

**Measuring Web Vitals and UX.** A condition such as `web.lcp.p75{device=mobile} <= 2500 ms` is judged by `radical check`, not by a script. Only lighthouse is read for the vitals: `radical sense lighthouse` reads Lighthouse/LHCI reports (LCP, CLS, TBT, the score, separately for mobile and desktop, per page), without CrUX; data from real users stays with one's own RUM (an SQL query into json). The UX measurements (duplicate links, overflow, touch targets) are written by the packs' Playwright tests as radical-metrics/1 and read by the json adapter.

**CI/CD pipeline pack** (SDLC Standard): pipeline as code, required checks and branch protection, build once and promote the artifact, OIDC instead of static secrets, the pipeline's time and reliability. Its numbers come from the github-actions adapter: `radical sense github-actions` reads, through `gh`, the workflow runs and the branch protection and gives metrics (ci.pr.duration.p90, ci.main.success.rate, ci.required-checks). Other platforms (GitLab) add adapters by pull request.

**Strict check.json.** New solutions get a strict profile: `radical setup` on a repository without code and Forge write check.json with every rule = error (also test-skipped/not-run, metric-stale/not-measured, concern-unaddressed), all goals 100%. Existing code (setup on a repository with code, Assay): the same rules as error, but with baselines from the first run, which --ratchet only lowers.

**Limits scaled to the machine.** `radical sense machine` measures Radical's fixed work (before and after the tests, the slower one wins) and writes the metric machine.speed; `radical sense machine --reference` on the author's machine saves the reference to .radical/radical.json. In the model the condition says outright that it scales: `test.duration.max{kind=unit} <= 100 ms scaled`. The engine multiplies the limit (never below ×1), and `radical check` and the Inspector show "100 ms × 2.4 = 240 ms". The measurements stay raw.

**Forge brings the practices at once.** A Forge run should have the good UX and SDLC practices in it at once, not leave them to concern-unaddressed errors after the run: the Requirements stage always proposes (checked, can be unchecked) the baseline packs of every system: CI/CD pipeline, Test strategy, Release and versioning, Code quality gate, and with an interface for people Usability, Accessibility and Mobile. In addition the Review stage lists the concerns the model triggers (concern-unaddressed) and asks their questions before it ends.

**For radical.tools itself**, the four concerns the new packs raise in its own model (Usability, Accessibility, Mobile and perceived performance, CI/CD pipeline) are settled with the packs imported with tests:

- One environment, built only from main; every pull-request step in CI is a package.json script, and `npm run verify` runs them all locally.
- The pipeline's nightly thresholds: pull-request p90 at most 15 min, main green at least 90%, reruns at most 5%.
- The same link may repeat at most 2 times in the content of one page (outside the navigation and the footer); the other usability, accessibility and mobile answers match the front ends as they are.
- The serious and critical axe violations (WCAG 2.2 AA) on Studio, the Hub and the site are fixed, the Hub's pack cards open from the keyboard, every target is at least 24×24 px (WCAG 2.5.8), Studio included, which gets a little less dense, and every page reflows at 320 px without scrolling sideways.
