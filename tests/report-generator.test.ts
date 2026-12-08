import { describe, expect, it } from 'vitest';
import { ReportGenerator } from '../src/utils/report-generator.js';
import { ReviewReportSchema } from '../src/types/index.js';

const report = ReviewReportSchema.parse({
  repository: {
    owner: 'octocat',
    name: 'Hello-World'
  },
  pullRequest: {
    number: 1,
    title: 'Review escaping',
    url: 'https://github.com/octocat/Hello-World/pull/1',
    state: 'open',
    author: 'octocat'
  },
  summaryText: 'One issue needs attention.',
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
        issues: [
          {
            line: 4,
            severity: 'high',
            category: 'security',
            description: '<img src=x onerror=alert(1)>',
            suggestion: 'Validate the input.',
            evidence: 'value = "<script>"'
          }
        ],
        overallScore: 80,
        maintainabilityScore: 85,
        summary: 'One issue found.'
      },
      testCoverage: {
        file: 'src/example.ts',
        hasTests: true,
        testFiles: ['tests/example.test.ts'],
        untestedPaths: [
          {
            type: 'edge-case',
            location: 'parseInput()',
            priority: 'medium',
            reasoning: 'Empty input is not covered.',
            suggestedTest: 'Call parseInput with an empty string.',
            suggestedAssertions: ['Expect a validation error.']
          }
        ],
        coverageEstimate: 75,
        summary: 'An edge case is missing.'
      },
      refactorings: {
        file: 'src/example.ts',
        suggestions: [
          {
            type: 'simplify',
            location: 'parseInput()',
            impact: 'low',
            effort: 'small',
            description: 'Simplify the guard.',
            before: 'if (!value) return;',
            after: 'return ifEmpty(value);',
            benefits: 'Makes the intent clearer.'
          }
        ],
        summary: 'One improvement.'
      }
    }
  ],
  scores: {
    overall: 80,
    codeQuality: 80,
    testCoverage: 75,
    maintainability: 85,
    partial: false
  },
  summary: {
    totalFiles: 1,
    overallScore: 80,
    criticalIssues: 0,
    highPriorityTests: 0,
    refactoringOpportunities: 1
  },
  recommendations: [
    {
      priority: 'high',
      category: 'security',
      description: 'Validate user-controlled input.',
      files: ['src/example.ts']
    }
  ],
  limitations: [],
  metadata: {
    analyzedAt: '2026-12-08T10:00:00Z',
    duration: 1.2,
    agentVersions: { reviewer: 'test' }
  }
});

describe('ReportGenerator', () => {
  const generator = new ReportGenerator();

  it('includes detailed findings in Markdown and HTML', () => {
    const markdown = generator.generateMarkdownReport(report);
    const html = generator.generateHTMLReport(report);

    expect(markdown).toContain('Empty input is not covered.');
    expect(markdown).toContain('Expect a validation error.');
    expect(markdown).toContain('Simplify the guard.');
    expect(html).toContain('Empty input is not covered.');
    expect(html).toContain('Expect a validation error.');
    expect(html).toContain('Simplify the guard.');
  });

  it('escapes untrusted content in HTML output', () => {
    const html = generator.generateHTMLReport(report);

    expect(html).toContain(
      '&lt;img src=x onerror=alert(1)&gt;'
    );
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
  });

  it('serializes the complete report as JSON', () => {
    const json = generator.generateJSONReport(report);

    expect(JSON.parse(json)).toEqual(report);
  });
});
