import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

const scoreSchema = z.number().min(0).max(100);

export const CodeQualityResultSchema = z.object({
  file: z.string().min(1),
  issues: z.array(z.object({
    line: z.number().int().positive(),
    endLine: z.number().int().positive().optional(),
    severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
    category: z.enum([
      'security',
      'performance',
      'maintainability',
      'style',
      'bug-risk',
      'best-practice'
    ]),
    description: z.string(),
    suggestion: z.string(),
    evidence: z.string().optional()
  })),
  overallScore: scoreSchema,
  maintainabilityScore: scoreSchema,
  summary: z.string()
});

export const TestCoverageResultSchema = z.object({
  file: z.string().min(1),
  hasTests: z.boolean(),
  testFiles: z.array(z.string()),
  untestedPaths: z.array(z.object({
    type: z.enum(['function', 'class', 'branch', 'edge-case']),
    location: z.string(),
    priority: z.enum(['critical', 'high', 'medium', 'low']),
    reasoning: z.string(),
    suggestedTest: z.string(),
    suggestedAssertions: z.array(z.string())
  })),
  coverageEstimate: scoreSchema,
  summary: z.string()
});

export const RefactoringSuggestionSchema = z.object({
  file: z.string().min(1),
  suggestions: z.array(z.object({
    type: z.enum([
      'extract-function',
      'rename',
      'modernize',
      'simplify',
      'pattern-improvement'
    ]),
    location: z.string(),
    impact: z.enum(['low', 'medium', 'high']),
    effort: z.enum(['small', 'medium', 'large']),
    description: z.string(),
    before: z.string(),
    after: z.string(),
    benefits: z.string()
  })),
  summary: z.string()
});

export type CodeQualityResult = z.infer<typeof CodeQualityResultSchema>;
export type TestCoverageResult = z.infer<typeof TestCoverageResultSchema>;
export type RefactoringSuggestion = z.infer<typeof RefactoringSuggestionSchema>;

type JsonSchema = Record<string, unknown>;

const toJsonSchema = (schema: z.ZodTypeAny): JsonSchema =>
  (zodToJsonSchema as (value: unknown, options?: unknown) => unknown)(
    schema,
    { $refStrategy: 'root' }
  ) as JsonSchema;

export const CodeQualityResultJSONSchema =
  toJsonSchema(CodeQualityResultSchema);
export const TestCoverageResultJSONSchema =
  toJsonSchema(TestCoverageResultSchema);
export const RefactoringSuggestionJSONSchema =
  toJsonSchema(RefactoringSuggestionSchema);
