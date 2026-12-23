---
id: "cda13e7f-1703-4d3a-82f6-17b80acc2762"
type: "requirement"
label: "CI/CD pack"
action: "offer a CI/CD pack that lets a change reach the main branch only through a pull request with every check green, names the checks the pipeline runs on every pull request (build, tests, linter, static code analysis, dependency check, secret scan and radical check, and a scan of container images and infrastructure code where there are any), has a second person approve the change when the team decides so, has a person confirm every 90 days that all of these checks run and can stop a merge, and holds the time to that answer, measured by the github-actions sensor where the repository is on GitHub"
ears_type: "ubiquitous"
rationale: "A gate people wait for is the one rule every other pack rests on, and a gate that does not say what it checks can be green while checking nothing. How strict each check is, its own practice decides. The sensor counts the required checks; it cannot see what a check runs, so a person confirms the rest, and the rule passes only with both. The 90 days are the model's decision: a pipeline changes a few times a year."
---
