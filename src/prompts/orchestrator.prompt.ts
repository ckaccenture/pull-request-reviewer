export const buildOrchestratorPrompt = (
  owner: string,
  repo: string,
  prNumber: number
): string => `
Review GitHub pull request #${prNumber} in ${owner}/${repo}.

Use the configured GitHub MCP tools to retrieve the real pull request
metadata, changed files, patches, and source context needed for review.
Do not invent repository or pull request data. Review changed JavaScript
and TypeScript source files; exclude generated files and dependencies.

For each eligible source file, delegate three independent analyses using
the Task tool:

1. code-quality-analyzer: security, correctness, performance, and quality.
2. test-coverage-analyzer: missing scenarios, weak assertions, edge cases,
   and static coverage estimates. Do not claim tests were executed.
3. refactoring-suggester: duplication, dead code, design, extraction, and
   modernization opportunities.

Wait for each result. Do not make the agents invoke one another. Do not
modify repository files. Preserve successful results if another analysis
fails. For each file, use analysisStatus "complete" only when that agent
returned a valid result; otherwise use "unavailable", set that result to
null, and explain the failure in limitations. Never create empty findings
or invented scores to conceal a failure. Deduplicate equivalent findings.
If an agent fails transiently, retry that agent once only; do not rerun
analyses that already succeeded.

Return one object matching the configured ReviewReportSchema:

{
  "repository": { "owner": "${owner}", "name": "${repo}" },
  "pullRequest": {
    "number": ${prNumber},
    "title": "actual title",
    "url": "actual HTML URL",
    "state": "open",
    "author": "actual author login"
  },
  "summaryText": "Concise review summary, including partial status if applicable.",
  "fileReviews": [{
    "file": "actual/path.ts",
    "analysisStatus": {
      "codeQuality": "complete",
      "testCoverage": "complete",
      "refactoring": "complete"
    },
    "codeQuality": {
      "file": "actual/path.ts",
      "issues": [],
      "overallScore": 90,
      "maintainabilityScore": 90,
      "summary": "Analysis summary."
    },
    "testCoverage": {
      "file": "actual/path.ts",
      "hasTests": true,
      "testFiles": [],
      "untestedPaths": [],
      "coverageEstimate": 80,
      "summary": "Static coverage estimate."
    },
    "refactorings": {
      "file": "actual/path.ts",
      "suggestions": [],
      "summary": "Refactoring summary."
    }
  }],
  "scores": {
    "overall": 0,
    "codeQuality": 0,
    "testCoverage": 0,
    "maintainability": 0,
    "partial": false
  },
  "summary": {
    "totalFiles": 0,
    "overallScore": 0,
    "criticalIssues": 0,
    "highPriorityTests": 0,
    "refactoringOpportunities": 0
  },
  "recommendations": [],
  "limitations": [],
  "metadata": {
    "analyzedAt": "current ISO-8601 timestamp",
    "duration": 0,
    "agentVersions": {}
  }
}

The object above is illustrative. Populate every field with verified
retrieved data and actual analysis results. For an analysis failure, the
corresponding result must be null and its status unavailable. The
orchestrator will calculate scores and summary counts from validated
results, so use 0 for numeric summary placeholders and let the application
replace them.

For pull requests with no eligible source files, return fileReviews as an
empty array, scores as null (partial false), zero summary counts, and a
limitation explaining that no source files were eligible. Do not invoke
agents unnecessarily or manufacture findings.

Recommendations must be actionable, deduplicated, and based on findings.
Use actual paths. Include the real PR title, URL, state, and author. Map a
closed but merged pull request to state "merged"; otherwise use "open" or
"closed" as returned by GitHub.
`;
