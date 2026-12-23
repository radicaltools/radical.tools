// Radical Assay's deterministic part (ADR Radical Assay): a repository's
// facts with their evidence, links across repositories, sources of documents,
// the check of an agent's plan, and the pending tests of scenarios found in
// the code. The radical CLI (radical assay extract) and the MCP server
// (the assay_* tools) both use it.

export * from './facts'
export { citationProblem, cleanPath, inside, pathProblem, type Citation, type PlanPath } from './cite'
export { describeFacts, describeSources } from './describe'
export { extractRepository, urlPathOf, type ExtractOptions } from './extract'
export { linkRepositories, pathMatches } from './link'
export { isRepository, repositoriesIn, type Repositories } from './repositories'
export { checkPlan, parsePlan, stateName, tableName, type FactIndex, type PlanContext, type Plan, type PlanElement, type PlanDecision, type PlanEntity, type PlanMockup, type PlanNeed, type PlanProcess, type PlanRelation, type PlanRequirement, type PlanScenario, type PlanState, type PlanStateMachine, type PlanStep, type PlanTransition } from './plan'
export { formWireframe, readForm } from './forms'
export { accessReaderOf } from './domain'
export { testSkeleton, testUnitFor, type Skeleton, type SkeletonScenario } from './skeleton'
export { asText, documentFact, guardedLookup, headingsOf, htmlToMarkdown, ignored, privateAddress, readDocuments, readZip, safeName, SOURCES_DIR, sourceOrigin, takeSources, UNPACKED_DIR, unpackZip, within, type SourceOptions, type TakenSources } from './sources'
export { decodeText, GIT, readUpTo, SKIPPED } from './files'
export { prepareSyntax } from './syntax'
export { generatedId, holdsGeneratedId, mockupFor, pageOf, pathTest, pathTestFile, pathTestId, screenWireframe, stepLabel, type Control, type PathFact, type ScreenBox, type ScreenFact, type Step } from './explore'
