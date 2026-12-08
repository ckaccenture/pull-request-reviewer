# Multi-Agent Pull Request Reviewer

A TypeScript capstone project that reviews GitHub pull requests with the Claude Agent SDK. The orchestrator retrieves pull request data through GitHub MCP, delegates independent analyses to three specialized agents, validates the combined report with Zod, and writes JSON, Markdown, and HTML reports.

## Capstone requirements

The application must:

1. Accept a GitHub repository owner, repository name, and positive pull request number.
2. Retrieve pull request metadata, changed files, patches, and relevant source context through GitHub MCP.
3. Run three independent analyses:
   - **Code quality:** security, performance, correctness, maintainability, and best practices.
   - **Test coverage:** missing tests, weak assertions, untested paths, edge cases, and estimated coverage.
   - **Refactoring:** duplication, dead code, design improvements, extraction opportunities, and modernization.
4. Aggregate the results, validate the final `ReviewReport` with Zod, and record any limitations.
5. Generate JSON, Markdown, and HTML reports from the validated report data.
6. Review PRs #1, #2, and #3 and produce three report formats for each PR (nine files total).

## Architecture

```text
CLI input (owner, repository, PR number)
                 |
                 v
           Orchestrator
     validate input and retrieve PR
      /            |             \
     v             v              v
Code quality   Test coverage   Refactoring
     \             |              /
      \            |             /
       aggregate results and record failures
                 |
                 v
         Zod report validation
                 |
                 v
       JSON / Markdown / HTML
```

The orchestrator owns coordination, retries and timeouts, failure handling, deduplication, scoring, aggregation, and final validation. The three analyzers perform independent work and must not invoke one another.

## Suggested project structure

```text
multi-agent-code-review/
├── .claude/
│   └── skills/
│       ├── javascript-best-practices/
│       ├── security-analysis/
│       ├── test-analysis/
│       └── refactoring-analysis/
├── src/
│   ├── agents/
│   │   ├── code-quality-analyzer.ts
│   │   ├── test-coverage-analyzer.ts
│   │   ├── refactoring-suggester.ts
│   │   └── index.ts
│   ├── config/mcp.config.ts
│   ├── prompts/
│   │   ├── orchestrator.prompt.ts
│   │   ├── code-quality-analyzer.prompt.ts
│   │   ├── test-coverage-analyzer.prompt.ts
│   │   └── refactoring-suggester.prompt.ts
│   ├── schemas/
│   │   ├── review-report.schema.ts
│   │   ├── agent-results.schema.ts
│   │   └── index.ts
│   ├── services/report-generator.ts
│   ├── utils/
│   │   ├── error-handler.ts
│   │   └── rate-limiter.ts
│   ├── orchestrator.ts
│   └── main.ts
├── tests/
│   ├── schemas.test.ts
│   ├── error-handler.test.ts
│   ├── rate-limiter.test.ts
│   └── integration.test.ts
├── reports/
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

This is the recommended organization; module names may differ as long as responsibilities and behavior remain clear.

## Agent and tool requirements

Each analyzer must use the Claude Agent SDK's `AgentDefinition` type, set `model: 'inherit'`, have a focused description and prompt, and receive only the tools it needs. Include `Skill` where the agent should be able to use Claude Skills. Register all three agents with the orchestrator.

Configure GitHub MCP for pull request data. ESLint MCP may be used for lint findings. MCP tool names depend on the configured servers and SDK version; inspect the tools exposed at runtime instead of assuming example names are universal.

The orchestrator should use the SDK `query` API, enable `Task` for delegation, and derive its structured-output JSON Schema from the Zod report schema.

## Review report

The final report must contain enough validated information to render all three output formats without running additional analysis. It should include:

- Repository owner and name.
- Pull request number, title, URL, state, and author.
- A review summary and scores for overall quality, code quality, test coverage, and maintainability.
- Code-quality findings with file paths, line numbers, severity, category, explanation, recommendation, and optional evidence.
- Estimated test coverage and untested paths with priority, rationale, suggested tests, and assertions.
- Actionable refactoring suggestions with rationale, optional code examples, effort, and impact.
- Recommendations, limitations, and a generation timestamp.

Use Zod to validate required fields, enumerated values, and numeric ranges such as scores from 0 to 100. Keep agent-result schemas separate from the final report schema where that makes the contracts easier to maintain.

Each file review records an `analysisStatus` for all three agents. A completed analysis must include its result; an unavailable analysis must use `null` and include an explanation in `limitations`. Scores are arithmetic means of completed file-level scores. The overall score is the mean of the available category scores; unavailable categories are `null`, and `scores.partial` is true if any file analysis failed. The application replaces model-provided aggregate scores and counts with values calculated from validated results.

## Partial failures

A failed or timed-out analyzer must not automatically discard successful analyses. Preserve successful results, record the unavailable analysis in `limitations`, and do not invent findings or substitute fabricated empty results. Mark scores as partial or unavailable when an input analysis is missing, and make that status clear in the final report.

Use retry and timeout helpers for transient failures. Retry only when appropriate, keep retry counts bounded, and ensure timeout errors are reported explicitly.

## Setup

### Prerequisites

- Node.js 18 or later
- npm
- Anthropic API access or AWS Bedrock credentials supported by the Claude Agent SDK
- A GitHub token with access to the repository being reviewed

Install dependencies from the project directory:

```bash
npm install
```

Copy `.env.example` to `.env`, then set `ANTHROPIC_MODEL`, one supported authentication method, and `GITHUB_TOKEN` (required for private repositories; recommended otherwise). The CLI accepts either `ANTHROPIC_API_KEY` or AWS Bedrock credentials with `AWS_REGION` and `CLAUDE_CODE_USE_BEDROCK=1`. Do not commit `.env` or paste credentials into source files.

## Running reviews

The CLI accepts one repository and pull request per run:

```bash
npm run dev -- <owner> <repo> <pr-number>
```

For example, to review PRs #1, #2, and #3:

```bash
npm run dev -- <owner> <repo> 1
npm run dev -- <owner> <repo> 2
npm run dev -- <owner> <repo> 3
```

Each run should write one JSON, one Markdown, and one HTML report under `reports/`. Use distinct filenames so that running a later review does not overwrite an earlier report:

```text
reports/
├── pr-1-report.json
├── pr-1-report.md
├── pr-1-report.html
├── pr-2-report.json
├── pr-2-report.md
├── pr-2-report.html
├── pr-3-report.json
├── pr-3-report.md
└── pr-3-report.html
```

## Development and validation

Recommended implementation order:

1. Define and test the Zod schemas.
2. Implement and test timeout and retry utilities.
3. Implement and test the rate limiter.
4. Configure GitHub and, if used, ESLint MCP.
5. Write the orchestrator and three analyzer prompts.
6. Define the three agents and register them with the SDK.
7. Implement orchestration, aggregation, partial-failure handling, and structured output.
8. Implement the report generator and CLI.
9. Run unit and integration tests.
10. Review PRs #1, #2, and #3; validate all nine reports and inspect the HTML output.

Available project scripts:

```bash
npm run build
npm test
npm run lint
```

Tests should cover valid and invalid schema data, severity and score boundaries, empty collections, JSON Schema serialization, retry behavior without long real-time waits, timeout behavior, rate limits using controlled time, and an integration run that returns a Zod-valid report.

The real GitHub/Claude CLI integration test is opt-in because it makes external API calls. Set `RUN_LIVE_INTEGRATION_TESTS=1` when running tests to enable it; ordinary test runs use mocked SDK responses.

## Completion checklist

- [ ] GitHub MCP retrieves real PR metadata, changed files, patches, and needed source context.
- [ ] All three agents have focused prompts and use `model: 'inherit'`.
- [ ] Agents are independent and are coordinated only by the orchestrator.
- [ ] The orchestrator uses SDK structured output based on the Zod schema.
- [ ] Partial agent failures are visible in the report and do not fabricate results.
- [ ] CLI validates its arguments and required environment configuration.
- [ ] Retry, timeout, and rate-limiter utilities are tested.
- [ ] JSON, Markdown, and HTML are generated from the same validated report.
- [ ] PRs #1, #2, and #3 each have all three report formats.
- [ ] Findings cite real file paths and line numbers where available.
- [ ] Scores reflect completed analyses and clearly indicate partial results.
- [ ] Each JSON report passes `ReviewReportSchema.parse()`.
- [ ] Each HTML report opens and renders correctly.

## Technologies

- TypeScript and Node.js
- Claude Agent SDK
- Model Context Protocol (MCP)
- Zod
- Vitest

## References

- [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk)
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Anthropic API documentation](https://docs.anthropic.com/)
- [Zod documentation](https://zod.dev/)
