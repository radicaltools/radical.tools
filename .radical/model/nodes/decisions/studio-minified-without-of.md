---
id: "4108076b-8bbe-4ee8-b3a6-3a28791fa774"
type: "fitness-fn"
label: "Studio minified without `of`"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "studio-minifier"
metrics: |
  studio-minifier.exit_code == 0
  studio.minify.builds == 2
  studio.minify.terser == 2
  studio.minify.of_reserved == 2
  studio.minify.of_names == 0
scope: "atomic"
trigger: "pull-request"
---

The sensor studio-minifier (.radical/sensors/studio-minifier.mjs, tested in .radical/sensors/studio-minifier.test.mjs) loads Studio's two build configurations as Vite does (apps/studio/vite.web.config.ts and the renderer of electron.vite.config.ts) on every pull request and measures studio.minify.builds (builds read), studio.minify.terser (builds minified with terser), studio.minify.of_reserved (builds whose terser options reserve `of`, apps/studio/rendererMinify.ts) and studio.minify.of_names (variables named `of` when Studio's terser minifies a chunk of 4000 names with each build's options; without the option it hands the name out). It exits 1 when a build is minified otherwise or the name is used.

Threshold: both builds minify with terser and reserve `of`, 0 variables named `of`, on every pull request. Drop it with the ADR, once Vite bundles a fixed es-module-lexer.
