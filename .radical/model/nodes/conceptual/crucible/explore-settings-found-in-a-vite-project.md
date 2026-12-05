---
id: "1833e916-92df-4712-b1c4-e38e0d60beea"
type: "scenario"
label: "Explore settings found in a Vite project"
given: "a repository with a package.json whose scripts build and whose dependencies hold Vite and Playwright (a playwright.config with testDir and webServer), a README.md and a .radical/model folder"
then: "the first run writes explore settings that build with the build script, copy the Vite outDir, serve it with vite preview on the run's port, name README.md as the brief and the model folder, and a Playwright runner for testDir with a repeat command; the second keeps them as they are; on settings without \"explore\" it adds them and keeps the fuzz files; in a repository without a build script it says to check that, not that it is missing"
when: "radical crucible init --explore runs, then again"
---
