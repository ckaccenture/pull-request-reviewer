import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  CodeQualityResultSchema,
  TestCoverageResultSchema,
  RefactoringSuggestionSchema
} from './analysis-results';

const scoreSchema = z.number().min(0).max(100).nullable();

const AnalysisStatusSchema = z.enum([
  'complete',
  'unavailable'
]);

const FileReviewSchema = z.object({
  file: z.string().min(1),
  analysisStatus: z.object({
    codeQuality: AnalysisStatusSchema,
    testCoverage: AnalysisStatusSchema,
    refactoring: AnalysisStatusSchema
  }),
  codeQuality: CodeQualityResultSchema.nullable(),
  testCoverage: TestCoverageResultSchema.nullable(),
  refactorings: RefactoringSuggestionSchema.nullable()
});

export const ReviewReportSchema = z.object({
  repository: z.object({
    owner: z.string().min(1),
    name: z.string().min(1)
  }),
  pullRequest: z.object({
    number: z.number().int().positive(),
    title: z.string(),
    url: z.string().url(),
    state: z.enum(['open', 'closed', 'merged']),
    author: z.string()
  }),
  summaryText: z.string(),
  fileReviews: z.array(FileReviewSchema),
  scores: z.object({
    overall: scoreSchema,
    codeQuality: scoreSchema,
    testCoverage: scoreSchema,
    maintainability: scoreSchema,
    partial: z.boolean()
  }),
  summary: z.object({
    totalFiles: z.number().int().nonnegative(),
    overallScore: z.number().min(0).max(100),
    criticalIssues: z.number().int().nonnegative(),
    highPriorityTests: z.number().int().nonnegative(),
    refactoringOpportunities: z.number().int().nonnegative()
  }),
  recommendations: z.array(z.object({
    priority: z.enum(['critical', 'high', 'medium', 'low']),
    category: z.string(),
    description: z.string(),
    files: z.array(z.string())
  })),
  limitations: z.array(z.string()),
  metadata: z.object({
    analyzedAt: z.string().datetime(),
    duration: z.number().nonnegative(),
    agentVersions: z.record(z.string(), z.string())
  })
});

export type ReviewReport = z.infer<typeof ReviewReportSchema>;

type JsonSchema = Record<string, unknown>;

const toJsonSchema = (schema: z.ZodTypeAny): JsonSchema =>
  (zodToJsonSchema as (value: unknown, options?: unknown) => unknown)(
    schema,
    { $refStrategy: 'root' }
  ) as JsonSchema;

export const ReviewReportJSONSchema: JsonSchema =
  toJsonSchema(ReviewReportSchema);
