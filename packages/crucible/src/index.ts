// Radical Crucible's engine: fuzz suites, their rules and known failures.
// ./vitest registers a suite as tests; ./findings reads and writes the
// findings folder (Node only).

export { default as fc } from 'fast-check'
export { RuleBroken, type Action, type Violation } from './violation'
export { differences, describeDifference, shortValue, type Difference, type DifferenceOptions } from './differences'
export { knownMatches, pathMatches, pathShape, signatureOf, type Known, type KnownContext } from './signature'
export { Fuzzer, fuzzOptionsFromEnv, showAction, type FuzzOptions, type FuzzSuite, type Plan, type Regression, type RunContext, type SurveyRecord, type WorldResult } from './engine'
export { manualTimers, mulberry32, sequentialIds } from './determinism'
export { CRUCIBLE_SETTINGS, findingFromMarkdown, findingsFolderOf, findingTestName, findingToMarkdown, loadFindings, nextFindingId, type Finding, type FindingStatus } from './findings'
export { CRUCIBLE_SUITES, parseSuiteSpec, ruleCaseIds, specBindings, specCaseId, specTitle, specWorldTitle, type ActionSpec, type RuleSpec, type SuiteSpec, type WorldSpec } from './suiteSpec'
export { specDifferences, suiteFromSpec, type SuiteImplementation } from './specSuite'
