/**
 * Claude Multi-Agent Code Review Orchestrator
 *
 * Responsibilities:
 * 1. Fetch GitHub Pull Request data
 * 2. Invoke Code Quality Analyzer
 * 3. Invoke Test Coverage Analyzer
 * 4. Invoke Refactoring Suggester
 * 5. Aggregate analysis results
 * 6. Validate structured output
 * 7. Generate ReviewReport
 */

import {
  query,
  type Options,
  type McpServerConfig
} from '@anthropic-ai/claude-agent-sdk';

import { z } from 'zod';

import {
  ReviewReportSchema,
  ReviewReportJSONSchema,
  type ReviewReport
} from './types/index.js';

import {
  codeQualityAnalyzer,
  testCoverageAnalyzer,
  refactoringSuggester
} from './agents/index.js';

import {
  buildOrchestratorPrompt
} from './prompts/index.js';

import {
  mcpServersConfig
} from './config/mcp.config.js';

import { globalRateLimiter } from './utils/rate-limiter.js';
import { withTimeout } from './utils/error-handler.js';

/**
 * Orchestrator configuration
 */
export interface OrchestratorOptions {
  model?: string;
  maxTurns?: number;
  permissionMode?: Options['permissionMode'];
  mcpServers?: Record<string, McpServerConfig>;
  settingSources?: Options['settingSources'];
  timeoutMs?: number;
  debug?: boolean;
}

/**
 * Main Orchestrator Class
 */
export class Orchestrator {
  private readonly options: OrchestratorOptions;

  constructor(options: OrchestratorOptions = {}) {
    this.options = {
  model:
    options.model ??
    process.env.ANTHROPIC_MODEL ??
    'haiku',

  maxTurns: options.maxTurns ?? 100,

  permissionMode: options.permissionMode ?? 'dontAsk',

  mcpServers: options.mcpServers ?? mcpServersConfig,

  settingSources: options.settingSources ?? ['user', 'project'],

  timeoutMs: options.timeoutMs ?? 300000,

  debug: options.debug ?? false
};
  }

  /**
   * Debug logging
   */
  private log(
    message: string,
    data?: unknown
  ): void {
    if (!this.options.debug) {
      return;
    }

    if (data !== undefined) {
      console.log(
        `[Orchestrator] ${message}`,
        data
      );
    } else {
      console.log(
        `[Orchestrator] ${message}`
      );
    }
  }

  /**
   * Validate PR input
   */
  private validateInput(
    owner: string,
    repo: string,
    prNumber: number
  ): void {
    if (!owner.trim()) {
      throw new Error(
        'GitHub repository owner is required.'
      );
    }

    if (!repo.trim()) {
      throw new Error(
        'GitHub repository name is required.'
      );
    }

    if (
      !Number.isSafeInteger(prNumber) ||
      prNumber <= 0
    ) {
      throw new Error(
        'Pull request number must be a positive integer.'
      );
    }
  }

  /**
   * Generate a valid JSON Schema without
   * modifying src/types/report-types.ts.
   */
  private getReviewReportJSONSchema(): Record<string, unknown> {
    const existingSchema =
      ReviewReportJSONSchema as Record<string, unknown>;

    const requiredFields = [
      'repository',
      'pullRequest',
      'fileReviews',
      'summaryText',
      'scores',
      'summary',
      'recommendations',
      'limitations',
      'metadata'
    ];

    const isValidSchema = (
      schema: Record<string, unknown>
    ): boolean => {
      if (
        schema.type !== 'object' ||
        !schema.properties ||
        typeof schema.properties !== 'object'
      ) {
        return false;
      }

      const properties =
        schema.properties as Record<string, unknown>;

      const required = schema.required;

      return (
        Array.isArray(required) &&
        requiredFields.every(
          field =>
            field in properties &&
            required.includes(field)
        )
      );
    };

    /**
     * Use the existing schema if valid.
     */
    if (isValidSchema(existingSchema)) {
      this.log(
        'Using existing ReviewReportJSONSchema'
      );

      return existingSchema;
    }

    /**
     * Generate using Zod 4.
     */
    this.log(
      'Regenerating JSON Schema from Zod'
    );

    const generatedSchema = z.toJSONSchema(
      ReviewReportSchema,
      {
        target: 'draft-07',
        unrepresentable: 'throw'
      }
    ) as Record<string, unknown>;

    if (!isValidSchema(generatedSchema)) {
      throw new Error(
        'Unable to generate valid ReviewReport JSON Schema.'
      );
    }

    return generatedSchema;
  }

  /**
   * Calculate summary values from actual
   * validated file reviews.
   */
  private calculateSummary(
    report: ReviewReport
  ): ReviewReport['summary'] {
    const fileReviews = report.fileReviews.filter(
      review =>
        review.codeQuality !== null ||
        review.testCoverage !== null ||
        review.refactorings !== null
    );

    const totalFiles = fileReviews.length;

    const criticalIssues = fileReviews.reduce(
      (total, review) =>
        total +
        (review.codeQuality?.issues ?? []).filter(
          issue => issue.severity === 'critical'
        ).length,
      0
    );

    const highPriorityTests = fileReviews.reduce(
      (total, review) =>
        total +
        (review.testCoverage?.untestedPaths ?? []).filter(
          path =>
            path.priority === 'critical' ||
            path.priority === 'high'
        ).length,
      0
    );

    const refactoringOpportunities =
      fileReviews.reduce(
        (total, review) =>
          total +
          (review.refactorings?.suggestions.length ?? 0),
        0
      );

    return {
      totalFiles,
      overallScore: report.scores.overall ?? 0,
      criticalIssues,
      highPriorityTests,
      refactoringOpportunities
    };
  }

  private calculateScores(
    report: ReviewReport
  ): ReviewReport['scores'] {
    const qualityScores: number[] = [];
    const coverageScores: number[] = [];
    const maintainabilityScores: number[] = [];

    for (const review of report.fileReviews) {
      if (review.codeQuality) {
        qualityScores.push(review.codeQuality.overallScore);
        maintainabilityScores.push(
          review.codeQuality.maintainabilityScore
        );
      }

      if (review.testCoverage) {
        coverageScores.push(
          review.testCoverage.coverageEstimate
        );
      }
    }

    const average = (values: number[]): number | null =>
      values.length === 0
        ? null
        : Math.round(
            values.reduce((total, value) => total + value, 0) /
              values.length
          );

    const codeQuality = average(qualityScores);
    const testCoverage = average(coverageScores);
    const maintainability = average(maintainabilityScores);
    const availableScores = [
      codeQuality,
      testCoverage,
      maintainability
    ].filter((score): score is number => score !== null);

    const partial = report.fileReviews.some(review =>
      Object.values(review.analysisStatus).includes('unavailable')
    );

    return {
      overall: average(availableScores),
      codeQuality,
      testCoverage,
      maintainability,
      partial
    };
  }

  private deduplicateFindings(report: ReviewReport): void {
    const uniqueBy = <T>(
      values: T[],
      keyFor: (value: T) => string
    ): T[] => {
      const seen = new Set<string>();

      return values.filter(value => {
        const key = keyFor(value).trim().toLowerCase();

        if (seen.has(key)) {
          return false;
        }

        seen.add(key);
        return true;
      });
    };

    for (const review of report.fileReviews) {
      if (review.codeQuality) {
        review.codeQuality.issues = uniqueBy(
          review.codeQuality.issues,
          issue =>
            `${issue.line}|${issue.category}|${issue.description}`
        );
      }

      if (review.testCoverage) {
        review.testCoverage.untestedPaths = uniqueBy(
          review.testCoverage.untestedPaths,
          path => `${path.type}|${path.location}|${path.reasoning}`
        );
      }

      if (review.refactorings) {
        review.refactorings.suggestions = uniqueBy(
          review.refactorings.suggestions,
          suggestion =>
            `${suggestion.type}|${suggestion.location}|${suggestion.description}`
        );
      }
    }

    report.recommendations = uniqueBy(
      report.recommendations,
      recommendation =>
        `${recommendation.priority}|${recommendation.category}|${recommendation.description}|${recommendation.files.join(',')}`
    );
  }

  /**
   * Review a GitHub Pull Request
   */
  async reviewPullRequest(
    owner: string,
    repo: string,
    prNumber: number
  ): Promise<ReviewReport> {
    this.validateInput(owner, repo, prNumber);

    const startTime = Date.now();

    const prompt = buildOrchestratorPrompt(
      owner,
      repo,
      prNumber
    );

    const reportJSONSchema =
      this.getReviewReportJSONSchema();

    /**
     * SDK result tracking
     */
    let structuredOutput: unknown;

    let resultCount = 0;

    let structuredResultCount = 0;

    let lastResultText = '';

    /**
     * Track agent invocations.
     */
    const invokedAgents = new Set<string>();

    /**
     * Track MCP connections.
     */
    const connectedServers = new Set<string>();

    /**
     * Track GitHub tool usage.
     */
    const githubToolsUsed = new Set<string>();

    let rateLimitAcquired = false;

    try {
      await globalRateLimiter.acquire(1000);
      rateLimitAcquired = true;

      this.log('Starting PR review', {
        owner,
        repo,
        prNumber,
        model: this.options.model
      });

      /**
       * Run the SDK query with a bounded lifetime.
       */
      const abortController = new AbortController();
      const processResponse = async (): Promise<void> => {
        const response = query({
  prompt,

  options: {
    abortController,

    model: this.options.model,

    maxTurns: this.options.maxTurns,

    permissionMode: this.options.permissionMode,

    settingSources: ['user', 'project'],

    allowedTools: [
      'Task',
      'Read',
      'Grep',
      'Glob',
      'Skill',
      'StructuredOutput',

      'mcp__github__get_pull_request',
      'mcp__github__get_pull_request_files',
      'mcp__github__get_file_contents',

      'mcp__eslint__lint-files'
    ],

    disallowedTools: [
      'Write',
      'Edit',
      'NotebookEdit',
      'Bash'
    ],

    agents: {
      'code-quality-analyzer': codeQualityAnalyzer,
      'test-coverage-analyzer': testCoverageAnalyzer,
      'refactoring-suggester': refactoringSuggester
    },

    mcpServers: this.options.mcpServers,

    outputFormat: {
      type: 'json_schema',
      schema: reportJSONSchema
    }
  }
});

      /**
       * Process asynchronous SDK messages.
       */
      for await (const message of response) {

        /**
         * SDK initialization
         */
        if (
          message.type === 'system' &&
          message.subtype === 'init'
        ) {
          this.log(
            'Claude SDK initialized',
            {
              model: message.model,
              mcpServers: message.mcp_servers
            }
          );

          for (const server of message.mcp_servers) {
            if (server.status === 'connected') {
              connectedServers.add(server.name);

              this.log(
                `MCP connected: ${server.name}`
              );
            } else {
              this.log(
                `MCP unavailable: ${server.name}`,
                server.status
              );
            }
          }

          continue;
        }

        /**
         * Assistant messages
         */
        if (message.type === 'assistant') {

          if (message.error) {
            this.log(
              'Assistant error',
              message.error
            );
          }

          for (const block of message.message.content) {

            /**
             * Assistant text
             */
            if (block.type === 'text') {
              this.log(
                'Assistant response',
                block.text
              );
            }

            /**
             * Tool invocations
             */
            if (block.type === 'tool_use') {

              this.log(
                'Tool invoked',
                block.name
              );

              /**
               * Track GitHub tool calls.
               */
              if (
                block.name.startsWith('mcp__github__')
              ) {
                githubToolsUsed.add(block.name);
              }

              /**
               * Track subagent delegation.
               */
              if (
                block.name === 'Task' ||
                block.name === 'Agent'
              ) {
                const input = block.input as {
                  subagent_type?: string;
                };

                if (input.subagent_type) {
                  invokedAgents.add(
                    input.subagent_type
                  );

                  this.log(
                    'Subagent invoked',
                    input.subagent_type
                  );
                }
              }

              /**
               * Track structured output submission.
               */
              if (
                block.name === 'StructuredOutput'
              ) {
                this.log(
                  'StructuredOutput tool invoked'
                );
              }
            }
          }

          continue;
        }

        /**
         * Final SDK result
         */
        if (message.type === 'result') {

          resultCount++;

          this.log(
            'SDK final result',
            {
              resultCount,
              subtype: message.subtype,
              is_error: message.is_error
            }
          );

          /**
           * Handle SDK errors.
           */
          if (message.is_error) {

            const details =
              'result' in message
                ? String(message.result)
                : message.subtype;

            throw new Error(
              `Claude SDK error: ${details}`
            );
          }

          /**
           * Handle unsuccessful execution.
           */
          if (message.subtype !== 'success') {
            throw new Error(
              `Claude execution failed: ${message.subtype}`
            );
          }

          /**
           * Preserve the final result text
           * for diagnostics.
           */
          lastResultText =
            'result' in message &&
            typeof message.result === 'string'
              ? message.result
              : '';

          /**
           * Extract structured output.
           *
           * Do not overwrite valid output
           * with undefined.
           */
          if (
            message.structured_output !== undefined
          ) {
            structuredOutput =
              message.structured_output;

            structuredResultCount++;

            this.log(
              'Structured output received',
              {
                structuredResultCount,
                hasFileReviews:
                  typeof structuredOutput === 'object' &&
                  structuredOutput !== null &&
                  'fileReviews' in structuredOutput
              }
            );

          } else {

            this.log(
              'SDK result contained no structured output',
              {
                resultCount,
                resultTextLength:
                  lastResultText.length
              }
            );
          }
        }
      }
      };

      await withTimeout(
        processResponse,
        this.options.timeoutMs ?? 300000,
        'Claude review exceeded its time limit.',
        abortController
      );

      /**
       * Log SDK execution summary.
       */
      this.log(
        'SDK Result Tracking',
        {
          resultCount,
          structuredResultCount,
          hasStructuredOutput:
            structuredOutput !== undefined,
          invokedAgents: [...invokedAgents],
          githubToolsUsed: [...githubToolsUsed],
          connectedServers: [...connectedServers]
        }
      );

      /**
       * Ensure GitHub MCP connected.
       */
      if (!connectedServers.has('github')) {
        throw new Error(
          'GitHub MCP server was not connected.'
        );
      }

      /**
       * Ensure structured output exists.
       */
      if (structuredOutput === undefined) {

        /**
         * Do not silently create a fake report.
         *
         * Return a useful diagnostic instead.
         */
        throw new Error(
          'Claude completed without structured output. ' +
          `SDK results: ${resultCount}, ` +
          `structured results: ${structuredResultCount}, ` +
          `subagents invoked: ${invokedAgents.size}, ` +
          `GitHub tools used: ${githubToolsUsed.size}. ` +
          'Check assistant messages and tool execution logs.'
        );
      }

      /**
       * Validate the structured output
       * against ReviewReportSchema.
       */
      const validation =
        ReviewReportSchema.safeParse(
          structuredOutput
        );

      if (!validation.success) {

        this.log(
          'ReviewReport validation errors',
          validation.error.issues
        );

        throw new Error(
          'ReviewReport schema validation failed: ' +
          JSON.stringify(
            validation.error.issues
          )
        );
      }

      const report: ReviewReport =
        validation.data;

      if (
        new URL(report.pullRequest.url).protocol !== 'https:'
      ) {
        throw new Error(
          'Pull request URL must use HTTPS.'
        );
      }

      /**
       * Verify PR identity.
       */
      if (
        report.repository.owner !== owner ||
        report.repository.name !== repo ||
        report.pullRequest.number !== prNumber
      ) {
        throw new Error(
          'Generated report does not match the requested pull request.'
        );
      }

      /**
       * Verify all three agents were invoked
       * whenever their results are marked complete.
       */
      const agentByAnalysis = {
        codeQuality: 'code-quality-analyzer',
        testCoverage: 'test-coverage-analyzer',
        refactoring: 'refactoring-suggester'
      } as const;

      for (const review of report.fileReviews) {
        const analysisResults = {
          codeQuality: review.codeQuality,
          testCoverage: review.testCoverage,
          refactoring: review.refactorings
        } as const;

        for (const analysis of Object.keys(
          agentByAnalysis
        ) as Array<keyof typeof agentByAnalysis>) {
          const status = review.analysisStatus[analysis];
          const result = analysisResults[analysis];

          if ((status === 'complete') !== (result !== null)) {
            throw new Error(
              `Inconsistent ${analysis} status for ${review.file}.`
            );
          }

          if (
            status === 'complete' &&
            !invokedAgents.has(agentByAnalysis[analysis])
          ) {
            throw new Error(
              `A ${analysis} result was supplied without invoking its subagent for ${review.file}.`
            );
          }

          if (result && result.file !== review.file) {
            throw new Error(
              `Agent result file mismatch: ${review.file}`
            );
          }
        }
      }

      const hasUnavailableAnalysis =
        report.fileReviews.some(review =>
          Object.values(review.analysisStatus).includes(
            'unavailable'
          )
        );

      if (
        (hasUnavailableAnalysis ||
          report.fileReviews.length === 0) &&
        report.limitations.every(
          limitation => limitation.trim().length === 0
        )
      ) {
        throw new Error(
          'A partial or empty review must explain its limitations.'
        );
      }

      this.deduplicateFindings(report);

      /**
       * Calculate scores and counts from successful analyses.
       */
      report.scores = this.calculateScores(report);

      /**
       * Calculate accurate summary.
       */
      report.summary =
        this.calculateSummary(report);

      /**
       * Record actual execution duration
       * in seconds.
       */
      report.metadata.duration =
        (Date.now() - startTime) / 1000;
      report.metadata.analyzedAt =
        new Date().toISOString();
      report.metadata.agentVersions = {
        model: this.options.model ?? 'haiku'
      };

      /**
       * Log final review summary.
       */
      this.log(
        'Review completed successfully',
        {
          summary: report.summary,
          duration: report.metadata.duration,
          invokedAgents: [...invokedAgents]
        }
      );

      return report;

    } catch (error) {

      const errorMessage =
        error instanceof Error
          ? error.message
          : String(error);

      console.error(
        '[Orchestrator] Review failed:',
        errorMessage
      );

      throw new Error(
        `Code review orchestration failed: ${errorMessage}`
      );
    } finally {
      if (rateLimitAcquired) {
        globalRateLimiter.release();
      }
    }
  }
}

/**
 * Compatibility export
 */
export {
  Orchestrator as CodeReviewOrchestrator
};