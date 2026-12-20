---
id: "ebb532fe-c592-4e90-bb05-2fb0e826d16e"
type: "requirement"
label: "Find a Go test by its package"
action: "`radical check` shall find a bound test of a `_test.go` file by the file's folder and the test's name, and count the test as not run where the folder does not fit the package"
ears_type: "event-driven"
rationale: "`go test` reports a package and never a file, so every bound Go test read as not run although it had passed. Within a package a test's name stands for one test. The folder fits when the package is a prefix all Go packages of the results share, followed by the folder: a package that only ends alike must not turn a test green that never ran. Evidence: packages/common/src/check/reports.ts"
trigger: "a test report names a test by its Go package and no file, as `go test` does"
---
