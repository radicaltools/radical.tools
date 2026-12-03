---
id: "86f0e8e4-4741-4fcb-8c4e-0e52ced37d48"
type: "scenario"
label: "Release tag publishes the VSIX"
given: "The workflow vscode-publish.yml and the scripts of apps/vscode/package.json."
then: "The publish job runs for the release tag and not for the pre-release tag. Its steps run in this order: npm run typecheck, npm test, npm run build:web, npm run bundle-webview, npm run compile, npx vsce package, the upload of apps/vscode/*.vsix as an artifact, and npx vsce publish --oidc of that VSIX. The workflow grants id-token write, names no secret and hands vsce no token; with dry_run the publish step is skipped."
when: "Its conditions are evaluated for the release tag refs/tags/v1.2.3, the pre-release tag refs/tags/v1.0.0-rc.1 and a manual run with dry_run."
---
