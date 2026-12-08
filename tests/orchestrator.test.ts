import {
  describe,
  it,
  expect,
  vi,
  afterEach,
  beforeEach
} from 'vitest';
import { z } from 'zod';

import { query } from '@anthropic-ai/claude-agent-sdk';

import { Orchestrator } from '../src/orchestrator.js';
import { testCoverageAnalyzer } from '../src/agents/test-coverage-analyzer.js';

import {
  ReviewReportSchema
} from '../src/types/index.js';

import {
  withRetry,
  withTimeout,
  ReviewError,
  ErrorCodes
} from '../src/utils/error-handler.js';

import {
  RateLimiter,
  withRateLimit
} from '../src/utils/rate-limiter.js';

/**
 * Mock Claude Agent SDK.
 */
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: vi.fn()
}));

const mockedQuery = vi.mocked(query);

/**
 * Valid report fixture.
 */
const mockReport = {
  repository: {
    owner: 'octocat',
    name: 'Hello-World'
  },
  pullRequest: {
    number: 1,
    title: 'Example pull request',
    url: 'https://github.com/octocat/Hello-World/pull/1',
    state: 'open',
    author: 'octocat'
  },
  summaryText: 'Review completed with no blocking findings.',
  fileReviews: [
    {
      file: 'src/example.ts',
      analysisStatus: {
        codeQuality: 'complete',
        testCoverage: 'complete',
        refactoring: 'complete'
      },

      codeQuality: {
        file: 'src/example.ts',
        issues: [],
        overallScore: 90,
        maintainabilityScore: 88,
        summary: 'Good code quality'
      },

      testCoverage: {
        file: 'src/example.ts',
        hasTests: true,
        testFiles: ['tests/example.test.ts'],
        untestedPaths: [],
        coverageEstimate: 85,
        summary: 'Good test coverage'
      },

      refactorings: {
        file: 'src/example.ts',
        suggestions: [],
        summary: 'No refactoring required'
      }
    }
  ],

  scores: {
    overall: 88,
    codeQuality: 90,
    testCoverage: 85,
    maintainability: 88,
    partial: false
  },

  summary: {
    totalFiles: 1,
    overallScore: 88,
    criticalIssues: 0,
    highPriorityTests: 0,
    refactoringOpportunities: 0
  },

  recommendations: [],
  limitations: [],

  metadata: {
    analyzedAt: '2026-12-07T10:00:00Z',
    duration: 100,
    agentVersions: {
      orchestrator: '1.0'
    }
  }
};

/**
 * Create mocked SDK messages.
 *
 * These are test doubles, not real API responses.
 */
function mockSDKResponse(
  structuredOutput: unknown,
  options: {
    error?: boolean;
    invokeAgents?: boolean;
    invokedAgents?: string[];
  } = {}
) {
  const messages: unknown[] = [
    {
      type: 'system',
      subtype: 'init',
      model: 'haiku',
      mcp_servers: [
        {
          name: 'github',
          status: 'connected'
        },
        {
          name: 'eslint',
          status: 'connected'
        }
      ]
    }
  ];

  if (options.invokeAgents !== false) {
    for (const agent of options.invokedAgents ?? [
      'code-quality-analyzer',
      'test-coverage-analyzer',
      'refactoring-suggester'
    ]) {
      messages.push({
        type: 'assistant',
        message: {
          content: [
            {
              type: 'tool_use',
              name: 'Task',
              input: {
                subagent_type: agent,
                description: `Analyze with ${agent}`
              }
            }
          ]
        }
      });
    }
  }

  messages.push({
    type: 'result',
    subtype: 'success',
    is_error: options.error ?? false,
    structured_output: structuredOutput,
    result: options.error
      ? 'Mock SDK failure'
      : undefined
  });

  return {
    async *[Symbol.asyncIterator]() {
      for (const message of messages) {
        yield message;
      }
    }
  };
}

/**
 * Configure mocked query response.
 */
function setupMock(
  output: unknown = mockReport,
  options: {
    error?: boolean;
    invokeAgents?: boolean;
    invokedAgents?: string[];
  } = {}
): void {
  mockedQuery.mockImplementation(
    () =>
      mockSDKResponse(
        output,
        options
      ) as unknown as ReturnType<typeof query>
  );
}

describe('CodeReviewOrchestrator', () => {

  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Configuration Tests
   */
  describe('Configuration', () => {

    it('should initialize with default options', () => {
      const orchestrator = new Orchestrator();

      expect(orchestrator).toBeInstanceOf(
        Orchestrator
      );
    });

    it('should accept custom configuration', () => {
      const orchestrator = new Orchestrator({
        model: 'haiku',
        maxTurns: 20,
        permissionMode: 'dontAsk',
        debug: false
      });

      expect(orchestrator).toBeInstanceOf(
        Orchestrator
      );
    });

    it('should allow the test analyzer to invoke Skills', () => {
      expect(testCoverageAnalyzer.tools).toContain('Skill');
      expect(testCoverageAnalyzer.model).toBe('inherit');
    });
  });

  /**
   * Pull Request Review Tests
   */
  describe('reviewPullRequest', () => {

    it('should configure GitHub MCP tools', async () => {
      setupMock();

      const orchestrator = new Orchestrator();

      await orchestrator.reviewPullRequest(
        'octocat',
        'Hello-World',
        1
      );

      expect(mockedQuery).toHaveBeenCalledOnce();

      const queryArguments =
        mockedQuery.mock.calls[0]?.[0];

      expect(
        queryArguments?.options?.allowedTools
      ).toContain(
        'mcp__github__get_pull_request'
      );

      expect(
        queryArguments?.options?.mcpServers
      ).toHaveProperty('github');

      expect(
        queryArguments?.options?.abortController
      ).toBeInstanceOf(AbortController);
    });

    it('should register all 3 subagents', async () => {
      setupMock();

      const orchestrator = new Orchestrator();

      await orchestrator.reviewPullRequest(
        'octocat',
        'Hello-World',
        1
      );

      const queryArguments =
        mockedQuery.mock.calls[0]?.[0];

      const agents =
        queryArguments?.options?.agents;

      expect(agents).toHaveProperty(
        'code-quality-analyzer'
      );

      expect(agents).toHaveProperty(
        'test-coverage-analyzer'
      );

      expect(agents).toHaveProperty(
        'refactoring-suggester'
      );

      expect(
        queryArguments?.options?.allowedTools
      ).toContain('Task');
    });

    it('should aggregate results into ReviewReport', async () => {
      setupMock();

      const orchestrator = new Orchestrator();

      const result =
        await orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        );

      expect(result.repository.owner).toBe('octocat');

      expect(result.fileReviews).toHaveLength(1);

      expect(result.summary.totalFiles).toBe(1);

      expect(result.summary.overallScore).toBe(88);
    });

    it('should keep successful analyses when one agent is unavailable', async () => {
      const partialReport = {
        ...mockReport,
        fileReviews: [
          {
            ...mockReport.fileReviews[0],
            analysisStatus: {
              codeQuality: 'complete',
              testCoverage: 'unavailable',
              refactoring: 'complete'
            },
            testCoverage: null
          }
        ],
        scores: {
          ...mockReport.scores,
          testCoverage: null,
          partial: true
        },
        limitations: [
          'Test coverage analysis failed for src/example.ts.'
        ]
      };

      setupMock(partialReport, {
        invokedAgents: [
          'code-quality-analyzer',
          'refactoring-suggester'
        ]
      });

      const orchestrator = new Orchestrator();
      const result = await orchestrator.reviewPullRequest(
        'octocat',
        'Hello-World',
        1
      );

      expect(result.fileReviews[0]?.codeQuality).not.toBeNull();
      expect(result.fileReviews[0]?.testCoverage).toBeNull();
      expect(result.scores.partial).toBe(true);
      expect(result.scores.testCoverage).toBeNull();
      expect(result.limitations).toContain(
        'Test coverage analysis failed for src/example.ts.'
      );
    });

    it('should deduplicate repeated findings before calculating totals', async () => {
      const issue = {
        line: 12,
        severity: 'high',
        category: 'bug-risk',
        description: 'Repeated issue',
        suggestion: 'Correct the issue.'
      };
      const recommendation = {
        priority: 'high',
        category: 'bug-risk',
        description: 'Correct the issue.',
        files: ['src/example.ts']
      };
      const duplicateReport = {
        ...mockReport,
        fileReviews: [
          {
            ...mockReport.fileReviews[0],
            codeQuality: {
              ...mockReport.fileReviews[0].codeQuality,
              issues: [issue, issue]
            }
          }
        ],
        recommendations: [recommendation, recommendation]
      };

      setupMock(duplicateReport);

      const orchestrator = new Orchestrator();
      const result = await orchestrator.reviewPullRequest(
        'octocat',
        'Hello-World',
        1
      );

      expect(result.fileReviews[0]?.codeQuality?.issues).toHaveLength(1);
      expect(result.recommendations).toHaveLength(1);
    });

    it('should validate output with Zod schema', async () => {
      setupMock();

      const orchestrator = new Orchestrator();

      const result =
        await orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        );

      expect(
        ReviewReportSchema.safeParse(result).success
      ).toBe(true);
    });

    it('should reject invalid structured output', async () => {
      setupMock({
        invalid: true
      });

      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        )
      ).rejects.toThrow(
        'ReviewReport schema validation failed'
      );
    });

    it('should reject non-HTTPS pull request URLs', async () => {
      setupMock({
        ...mockReport,
        pullRequest: {
          ...mockReport.pullRequest,
          url: 'http://github.com/octocat/Hello-World/pull/1'
        }
      });

      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        )
      ).rejects.toThrow(
        'Pull request URL must use HTTPS'
      );
    });

    it('should handle SDK failures', async () => {
      setupMock(undefined, {
        error: true
      });

      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        )
      ).rejects.toThrow(
        'Claude SDK error'
      );
    });

    it('should abort SDK work when the review timeout expires', async () => {
      mockedQuery.mockImplementation(
        () =>
          ({
            async *[Symbol.asyncIterator]() {
              await new Promise<never>(() => {});
            }
          }) as unknown as ReturnType<typeof query>
      );

      const orchestrator = new Orchestrator({
        timeoutMs: 20
      });

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          1
        )
      ).rejects.toThrow('Claude review exceeded its time limit');

      const queryOptions =
        mockedQuery.mock.calls[0]?.[0].options;

      expect(
        queryOptions?.abortController?.signal.aborted
      ).toBe(true);
    });

    it('should reject invalid PR numbers', async () => {
      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          'Hello-World',
          -1
        )
      ).rejects.toThrow();
    });

    it('should reject missing repository owner', async () => {
      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          '',
          'Hello-World',
          1
        )
      ).rejects.toThrow();
    });

    it('should reject missing repository name', async () => {
      const orchestrator = new Orchestrator();

      await expect(
        orchestrator.reviewPullRequest(
          'octocat',
          '',
          1
        )
      ).rejects.toThrow();
    });

    it('should configure ESLint MCP and Claude Skills', async () => {
  setupMock();

  const orchestrator = new Orchestrator();

  await orchestrator.reviewPullRequest(
    'octocat',
    'Hello-World',
    1
  );

  const queryArguments =
    mockedQuery.mock.calls[0]?.[0];

  expect(
    queryArguments?.options?.allowedTools
  ).toContain('mcp__eslint__lint-files');

  expect(
    queryArguments?.options?.settingSources
  ).toEqual(['user', 'project']);

  expect(
    queryArguments?.options?.allowedTools
  ).toContain('Skill');

  expect(
    queryArguments?.options?.mcpServers
  ).toHaveProperty('eslint');
});
  });

  /**
   * Integration Tests
   */
describe('Integration', () => {

  it.skipIf(process.env.RUN_LIVE_INTEGRATION_TESTS !== '1')(
    'should review a real pull request using the CLI',
    async () => {

      const { execFileSync } =
        await import('node:child_process');

      const output = execFileSync(
        'npm',
        [
          'run',
          'dev',
          '--',
          'udacity',
          'cd14715-simple-todo-app',
          '1'
        ],
        {
          encoding: 'utf8',
          timeout: 300000,
          env: {
            ...process.env
          }
        }
      );

      expect(output).toContain(
        'Pull request analysis completed'
      );

      expect(output).toContain(
        'Reports generated successfully'
      );

    },
    310000
  );

});
});