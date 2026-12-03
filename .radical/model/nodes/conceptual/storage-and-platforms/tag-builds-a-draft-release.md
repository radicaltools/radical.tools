---
id: "a2d98f3d-a531-4422-9317-2b32914b760d"
type: "scenario"
label: "Tag builds a draft release"
given: "The workflow release.yml, the repository's package versions and apps/studio/electron-builder.yml."
then: "The step Tag matches the product version passes for the first and fails for v0.0.1, naming apps/studio/package.json. The build job needs verify, which runs npm run typecheck and npm test, and runs npm run dist without code signing on macos-latest, windows-latest and ubuntu-latest, where electron-builder targets dmg, nsis and AppImage and the installers are uploaded. The release job runs for a tag only and runs gh release create with --draft and the installers."
when: "A tag is pushed: once v followed by the version in apps/studio/package.json, once v0.0.1."
---
