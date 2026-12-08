import {
  vi,
  afterEach,
  describe,
  it,
  expect
} from 'vitest';

import { z, ZodError } from 'zod';

import {
  CodeQualityResultSchema,
  TestCoverageResultSchema,
  RefactoringSuggestionSchema,
  ReviewReportSchema,
  ReviewReportJSONSchema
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
 * Test fixtures
 */

const validCodeQuality = {
  file: 'src/example.ts',
  issues: [
    {
      line: 10,
      severity: 'high',
      category: 'security',
      description: 'Unsafe input handling',
      suggestion: 'Validate user input'
    }
  ],
  overallScore: 90,
  maintainabilityScore: 88,
  summary: 'One security issue identified'
};

const validTestCoverage = {
  file: 'src/example.ts',
  hasTests: true,
  testFiles: ['tests/example.test.ts'],
  untestedPaths: [
    {
      type: 'edge-case',
      location: 'validateInput()',
      priority: 'high',
      reasoning: 'Invalid input is not tested',
      suggestedTest:
        'Test validateInput with an empty string',
      suggestedAssertions: [
        'Expect an empty input to be rejected.'
      ]
    }
  ],
  coverageEstimate: 75,
  summary: 'Some edge cases are missing'
};

const validRefactoring = {
  file: 'src/example.ts',
  suggestions: [
    {
      type: 'simplify',
      location: 'validateInput()',
      impact: 'medium',
      effort: 'small',
      description: 'Simplify conditional logic',
      before: 'if (value === null) return false;',
      after: 'return value !== null;',
      benefits: 'Improves readability'
    }
  ],
  summary: 'One refactoring opportunity identified'
};

const validReport = {
  repository: {
    owner: 'octocat',
    name: 'Hello-World'
  },
  pullRequest: {
    number: 1,
    title: 'Improve input validation',
    url: 'https://github.com/octocat/Hello-World/pull/1',
    state: 'open',
    author: 'octocat'
  },
  summaryText: 'One validation issue and a missing edge-case test.',
  fileReviews: [
    {
      file: 'src/example.ts',
      analysisStatus: {
        codeQuality: 'complete',
        testCoverage: 'complete',
        refactoring: 'complete'
      },
      codeQuality: validCodeQuality,
      testCoverage: validTestCoverage,
      refactorings: validRefactoring
    }
  ],
  scores: {
    overall: 82,
    codeQuality: 90,
    testCoverage: 75,
    maintainability: 88,
    partial: false
  },
  summary: {
    totalFiles: 1,
    overallScore: 90,
    criticalIssues: 0,
    highPriorityTests: 1,
    refactoringOpportunities: 1
  },
  recommendations: [
    {
      priority: 'high',
      category: 'security',
      description: 'Validate user input',
      files: ['src/example.ts']
    }
  ],
  limitations: [],
  metadata: {
    analyzedAt: '2026-12-07T10:00:00Z',
    duration: 1500,
    agentVersions: {
      codeQuality: '1.0',
      testCoverage: '1.0',
      refactoring: '1.0'
    }
  }
};

/**
 * Code Quality Schema Tests
 */
describe('CodeQualityResultSchema', () => {

  it('should accept valid code quality data', () => {
    expect(() =>
      CodeQualityResultSchema.parse(validCodeQuality)
    ).not.toThrow();
  });

  it('should reject missing required fields', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        file: 'src/example.ts'
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid severity', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        issues: [
          {
            ...validCodeQuality.issues[0],
            severity: 'extreme'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid category', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        issues: [
          {
            ...validCodeQuality.issues[0],
            category: 'unknown'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should accept score of 0', () => {
    expect(
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        overallScore: 0
      }).overallScore
    ).toBe(0);
  });

  it('should accept score of 100', () => {
    expect(
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        overallScore: 100
      }).overallScore
    ).toBe(100);
  });

  it('should reject scores outside 0-100', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        overallScore: 101
      })
    ).toThrow(ZodError);

    expect(() =>
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        overallScore: -1
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid maintainability scores', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        maintainabilityScore: 101
      })
    ).toThrow(ZodError);
  });

  it('should accept empty issues array', () => {
    expect(
      CodeQualityResultSchema.parse({
        ...validCodeQuality,
        issues: []
      }).issues
    ).toEqual([]);
  });
});

/**
 * Test Coverage Schema Tests
 */
describe('TestCoverageResultSchema', () => {

  it('should accept valid test coverage data', () => {
    expect(() =>
      TestCoverageResultSchema.parse(validTestCoverage)
    ).not.toThrow();
  });

  it('should reject invalid coverage estimate', () => {
    expect(() =>
      TestCoverageResultSchema.parse({
        ...validTestCoverage,
        coverageEstimate: 150
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid priority', () => {
    expect(() =>
      TestCoverageResultSchema.parse({
        ...validTestCoverage,
        untestedPaths: [
          {
            ...validTestCoverage.untestedPaths[0],
            priority: 'urgent'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should accept no existing tests', () => {
    const result = TestCoverageResultSchema.parse({
      ...validTestCoverage,
      hasTests: false,
      testFiles: [],
      untestedPaths: [],
      coverageEstimate: 0
    });

    expect(result.hasTests).toBe(false);
    expect(result.testFiles).toEqual([]);
  });

  it('should accept coverage boundaries', () => {
    for (const coverageEstimate of [0, 100]) {
      expect(
        TestCoverageResultSchema.parse({
          ...validTestCoverage,
          coverageEstimate
        }).coverageEstimate
      ).toBe(coverageEstimate);
    }
  });

  it('requires concrete assertions for each suggested test', () => {
    expect(() =>
      TestCoverageResultSchema.parse({
        ...validTestCoverage,
        untestedPaths: [
          {
            ...validTestCoverage.untestedPaths[0],
            suggestedAssertions: undefined
          }
        ]
      })
    ).toThrow(ZodError);
  });
});

/**
 * Refactoring Schema Tests
 */
describe('RefactoringSuggestionSchema', () => {

  it('should accept valid refactoring data', () => {
    expect(() =>
      RefactoringSuggestionSchema.parse(validRefactoring)
    ).not.toThrow();
  });

  it('should reject invalid refactoring type', () => {
    expect(() =>
      RefactoringSuggestionSchema.parse({
        ...validRefactoring,
        suggestions: [
          {
            ...validRefactoring.suggestions[0],
            type: 'rewrite-everything'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid impact', () => {
    expect(() =>
      RefactoringSuggestionSchema.parse({
        ...validRefactoring,
        suggestions: [
          {
            ...validRefactoring.suggestions[0],
            impact: 'critical'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid effort estimates', () => {
    expect(() =>
      RefactoringSuggestionSchema.parse({
        ...validRefactoring,
        suggestions: [
          {
            ...validRefactoring.suggestions[0],
            effort: 'trivial'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should accept empty suggestions', () => {
    const result = RefactoringSuggestionSchema.parse({
      ...validRefactoring,
      suggestions: []
    });

    expect(result.suggestions).toEqual([]);
  });
});

/**
 * Complete Review Report Tests
 */
describe('ReviewReportSchema', () => {

  it('should accept valid review report', () => {
    expect(() =>
      ReviewReportSchema.parse(validReport)
    ).not.toThrow();
  });

  it('should reject missing pull request', () => {
    const { pullRequest, ...invalidReport } =
      validReport;

    expect(() =>
      ReviewReportSchema.parse(invalidReport)
    ).toThrow(ZodError);
  });

  it('should reject invalid PR number type', () => {
    expect(() =>
      ReviewReportSchema.parse({
        ...validReport,
        pullRequest: {
          ...validReport.pullRequest,
          number: 'one'
        }
      })
    ).toThrow(ZodError);
  });

  it('should reject invalid recommendation priority', () => {
    expect(() =>
      ReviewReportSchema.parse({
        ...validReport,
        recommendations: [
          {
            ...validReport.recommendations[0],
            priority: 'urgent'
          }
        ]
      })
    ).toThrow(ZodError);
  });

  it('should accept empty file reviews', () => {
    const result = ReviewReportSchema.parse({
      ...validReport,
      fileReviews: [],
      recommendations: [],
      summary: {
        totalFiles: 0,
        overallScore: 0,
        criticalIssues: 0,
        highPriorityTests: 0,
        refactoringOpportunities: 0
      }
    });

    expect(result.fileReviews).toEqual([]);
  });

  it('should represent unavailable analysis without fabricated findings', () => {
    const partialReport = {
      ...validReport,
      fileReviews: [
        {
          ...validReport.fileReviews[0],
          analysisStatus: {
            codeQuality: 'complete',
            testCoverage: 'unavailable',
            refactoring: 'complete'
          },
          testCoverage: null
        }
      ],
      scores: {
        ...validReport.scores,
        testCoverage: null,
        partial: true
      },
      limitations: ['Test analysis timed out.']
    };

    expect(
      ReviewReportSchema.parse(partialReport).fileReviews[0]
        ?.testCoverage
    ).toBeNull();
  });

  it('should reject malformed pull request URLs', () => {
    expect(() =>
      ReviewReportSchema.parse({
        ...validReport,
        pullRequest: {
          ...validReport.pullRequest,
          url: 'not-a-url'
        }
      })
    ).toThrow(ZodError);
  });

  it('should reject missing metadata', () => {
    const { metadata, ...invalidReport } =
      validReport;

    expect(() =>
      ReviewReportSchema.parse(invalidReport)
    ).toThrow(ZodError);
  });

  it('should reject invalid agentVersions', () => {
    expect(() =>
      ReviewReportSchema.parse({
        ...validReport,
        metadata: {
          ...validReport.metadata,
          agentVersions: {
            codeQuality: 123
          }
        }
      })
    ).toThrow(ZodError);
  });
});

/**
 * JSON Schema Export Tests
 */
/**
 * JSON Schema Export Tests
 *
 * Generate JSON Schema directly from the Zod schema.
 * No changes required in src/types/report-types.ts.
 */
describe('ReviewReportJSONSchema', () => {

  const generatedSchema = z.toJSONSchema(
    ReviewReportSchema,
    {
      target: 'draft-07'
    }
  );

  it('should export a JSON Schema object', () => {
    expect(ReviewReportJSONSchema).toBeDefined();

    expect(typeof ReviewReportJSONSchema).toBe('object');
  });

  it('should generate JSON Schema with object type', () => {
    expect(generatedSchema).toHaveProperty(
      'type',
      'object'
    );
  });

  it('should contain required properties', () => {
    const schema = generatedSchema as {
      properties?: Record<string, unknown>;
      required?: string[];
    };

    const requiredFields = [
      'pullRequest',
      'fileReviews',
      'summary',
      'recommendations',
      'metadata'
    ];

    expect(schema.properties).toBeDefined();

    for (const field of requiredFields) {
      expect(schema.properties).toHaveProperty(field);

      expect(schema.required).toContain(field);
    }
  });

  it('should generate a JSON-serializable schema', () => {
    expect(() =>
      JSON.stringify(generatedSchema)
    ).not.toThrow();
  });

});
/**
 * Task 5.1: Error Handler Tests
 */
describe('Error Handler', () => {

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('withRetry', () => {

    it('should return result on first attempt', async () => {
      const fn = vi.fn().mockResolvedValue('success');

      const result = await withRetry(fn, 3, 1);

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('should retry temporary failures', async () => {
      const fn = vi.fn()
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockResolvedValue('success');

      const result = await withRetry(fn, 3, 1);

      expect(result).toBe('success');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('should throw RETRY_EXHAUSTED after all retries', async () => {
      const fn = vi.fn()
        .mockRejectedValue(new Error('API failed'));

      await expect(
        withRetry(fn, 2, 1)
      ).rejects.toMatchObject({
        code: ErrorCodes.RETRY_EXHAUSTED
      });

      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('should reject invalid retry configuration', async () => {
      await expect(
        withRetry(async () => 'success', -1)
      ).rejects.toMatchObject({
        code: ErrorCodes.INVALID_CONFIG
      });
    });
  });

  describe('withTimeout', () => {

    it('should return result before timeout', async () => {
      const result = await withTimeout(
        async () => 'completed',
        1000
      );

      expect(result).toBe('completed');
    });

    it('should throw AGENT_TIMEOUT when timeout occurs', async () => {
      const operation = () =>
        new Promise<string>(() => {});

      await expect(
        withTimeout(operation, 10)
      ).rejects.toMatchObject({
        code: ErrorCodes.AGENT_TIMEOUT,
        metadata: {
          timeoutMs: 10
        }
      });
    });

    it('should abort the operation when its timeout expires', async () => {
      const controller = new AbortController();
      const operation = () =>
        new Promise<string>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(new Error('aborted')),
            { once: true }
          );
        });

      await expect(
        withTimeout(
          operation,
          10,
          'Review timed out',
          controller
        )
      ).rejects.toMatchObject({
        code: ErrorCodes.AGENT_TIMEOUT
      });

      expect(controller.signal.aborted).toBe(true);
    });

    it('should propagate original function errors', async () => {
      await expect(
        withTimeout(
          async () => {
            throw new Error('Operation failed');
          },
          1000
        )
      ).rejects.toThrow('Operation failed');
    });

    it('should reject invalid timeout values', async () => {
      await expect(
        withTimeout(async () => 'success', 0)
      ).rejects.toMatchObject({
        code: ErrorCodes.INVALID_CONFIG
      });
    });
  });
});

/**
 * Task 5.1: Rate Limiter Tests
 */
describe('RateLimiter', () => {

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should initialize with default configuration', () => {
    const limiter = new RateLimiter();

    expect(limiter.canProceed()).toBe(true);
    expect(limiter.getStatus().activeRequests).toBe(0);
  });

  it('should accept custom rate limits', () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 2000,
      maxConcurrent: 1
    });

    expect(limiter.canProceed(1000)).toBe(true);
  });

  it('should record acquired requests', async () => {
    const limiter = new RateLimiter();

    await limiter.acquire(500);

    const status = limiter.getStatus();

    expect(status.activeRequests).toBe(1);
    expect(status.requestsInWindow).toBe(1);
    expect(status.tokensInWindow).toBe(500);

    limiter.release();
  });

  it('should enforce concurrent request limits', async () => {
    const limiter = new RateLimiter({
      maxConcurrent: 1
    });

    await limiter.acquire(100);

    expect(limiter.canProceed(100)).toBe(false);

    limiter.release();

    expect(limiter.canProceed(100)).toBe(true);
  });

  it('should enforce token limits', async () => {
    const limiter = new RateLimiter({
      maxTokensPerMinute: 1000
    });

    await limiter.acquire(800);

    expect(limiter.canProceed(300)).toBe(false);
    expect(limiter.canProceed(200)).toBe(true);

    limiter.release();
  });

  it('should enforce requests-per-minute limits', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 1
    });

    await limiter.acquire(100);
    limiter.release();

    expect(limiter.canProceed(100)).toBe(false);
  });

  it('should remove expired requests after 60 seconds', async () => {
    vi.useFakeTimers();

    const limiter = new RateLimiter({
      maxRequestsPerMinute: 1
    });

    await limiter.acquire(100);
    limiter.release();

    expect(limiter.canProceed(100)).toBe(false);

    await vi.advanceTimersByTimeAsync(60001);

    expect(limiter.canProceed(100)).toBe(true);
  });

  it('should release slot after successful execution', async () => {
    const limiter = new RateLimiter();

    const result = await withRateLimit(
      limiter,
      async () => 'success',
      100
    );

    expect(result).toBe('success');
    expect(limiter.getStatus().activeRequests).toBe(0);
  });

  it('should release slot when execution fails', async () => {
    const limiter = new RateLimiter();

    await expect(
      withRateLimit(
        limiter,
        async () => {
          throw new Error('API failed');
        },
        100
      )
    ).rejects.toThrow('API failed');

    expect(limiter.getStatus().activeRequests).toBe(0);
  });

  it('should reject requests exceeding token limits', async () => {
    const limiter = new RateLimiter({
      maxTokensPerMinute: 100
    });

    await expect(
      limiter.acquire(200)
    ).rejects.toThrow();
  });
});